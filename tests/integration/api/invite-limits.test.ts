import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { invites } from "@/db/schema";
import { isMailConfigured, sendMail } from "@/lib/mail";
import { inviteLimiterKey } from "@/lib/invitations";
import { inviteAddressLimiter, inviteRecipientLimiter, inviteSenderLimiter } from "@/lib/rate-limit";
import { POST as addAgencyMember } from "@/app/api/[agencySlug]/members/route";
import { POST as addProjectMember } from "@/app/api/[agencySlug]/[projectSlug]/members/route";
import { createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const refused = { success: false, limit: 1, remaining: 0, reset: 0, pending: Promise.resolve() };

const inviteToAgency = async (ws: Workspace, email: string) =>
  addAgencyMember(
    jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email, role: "member" } }),
    { params: Promise.resolve({ agencySlug: ws.agency.slug }) },
  );

beforeEach(() => {
  vi.mocked(isMailConfigured).mockReturnValue(true);
});

describe("invite rate limits", () => {
  it("counts each invite against its sender and against the invited address", async () => {
    const ws = await createWorkspace();
    expect((await inviteToAgency(ws, "carol@x.test")).status).toBe(202);
    expect(vi.mocked(inviteSenderLimiter.limit)).toHaveBeenCalledWith(ws.owner.id);
    expect(vi.mocked(inviteRecipientLimiter.limit)).toHaveBeenCalledWith(`${ws.owner.id}:carol@x.test`);
    expect(vi.mocked(inviteAddressLimiter.limit)).toHaveBeenCalledWith("carol@x.test");
  });

  it("counts every spelling of one mailbox as the same address", () => {
    expect(inviteLimiterKey("carol+one@x.test")).toBe("carol@x.test");
    expect(inviteLimiterKey("carol+two+three@x.test")).toBe("carol@x.test");
    expect(inviteLimiterKey("c.a.rol+tag@gmail.com")).toBe("carol@gmail.com");
    expect(inviteLimiterKey("c.arol@googlemail.com")).toBe("carol@gmail.com");
    expect(inviteLimiterKey("c.arol@x.test")).toBe("c.arol@x.test");
  });

  it("limits a sender by mailbox across all of their agencies, so a tagged spelling or another agency gets no fresh allowance", async () => {
    const ws = await createWorkspace();
    expect((await inviteToAgency(ws, "carol+again@x.test")).status).toBe(202);
    expect(vi.mocked(inviteRecipientLimiter.limit)).toHaveBeenCalledWith(`${ws.owner.id}:carol@x.test`);
    expect(vi.mocked(sendMail)).toHaveBeenCalledWith(expect.objectContaining({ to: "carol+again@x.test" }));
  });

  it("answers the same 429 whether this sender or everybody together invited the address too often, without naming anyone", async () => {
    const ws = await createWorkspace();
    vi.mocked(inviteRecipientLimiter.limit).mockResolvedValueOnce(refused);
    const own = await inviteToAgency(ws, "carol@x.test");
    vi.mocked(inviteAddressLimiter.limit).mockResolvedValueOnce(refused);
    const global = await inviteToAgency(ws, "carol@x.test");
    expect([own.status, global.status]).toEqual([429, 429]);
    expect((await own.json()).error).toBe((await global.json()).error);
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
    expect(await db.select().from(invites)).toEqual([]);
  });

  it("answers 429 and sends nothing once the sender has invited too many people", async () => {
    const ws = await createWorkspace();
    vi.mocked(inviteSenderLimiter.limit).mockResolvedValueOnce(refused);
    const response = await inviteToAgency(ws, "carol@x.test");
    expect(response.status).toBe(429);
    expect((await response.json()).error).toContain("too many invites");
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
    expect(vi.mocked(inviteRecipientLimiter.limit)).not.toHaveBeenCalled();
    expect(await db.select().from(invites)).toEqual([]);
  });

  it("answers 429 and sends nothing once one address has been invited too often, for a project invite too", async () => {
    const ws = await createWorkspace();
    vi.mocked(inviteRecipientLimiter.limit).mockResolvedValueOnce(refused);
    const response = await addProjectMember(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email: "carol@x.test", role: "client" } }),
      { params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug }) },
    );
    expect(response.status).toBe(429);
    expect((await response.json()).error).toContain("this address");
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
    expect(await db.select().from(invites)).toEqual([]);
  });

  it("answers 503 and sends nothing when the rate-limit store cannot be reached or times out", async () => {
    const ws = await createWorkspace();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(inviteSenderLimiter.limit).mockRejectedValueOnce(new Error("store down"));
    expect((await inviteToAgency(ws, "carol@x.test")).status).toBe(503);
    vi.mocked(inviteRecipientLimiter.limit).mockResolvedValueOnce({ ...refused, success: true, reason: "timeout" });
    expect((await inviteToAgency(ws, "carol@x.test")).status).toBe(503);
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
    expect(await db.select().from(invites)).toEqual([]);
    logged.mockRestore();
  });

  const givenBack = (limiter: { limit: unknown }) =>
    vi.mocked(limiter.limit as (key: string, options?: { rate?: number }) => unknown).mock.calls
      .filter(([, options]) => options?.rate === -1)
      .map(([key]) => key);

  it("gives the allowance back when a later limit refuses, so a refused invite costs nothing", async () => {
    const ws = await createWorkspace();
    vi.mocked(inviteRecipientLimiter.limit).mockResolvedValueOnce(refused);
    await inviteToAgency(ws, "carol@x.test");
    expect(givenBack(inviteSenderLimiter)).toEqual([ws.owner.id]);
    expect(givenBack(inviteRecipientLimiter)).toEqual([]);

    vi.clearAllMocks();
    vi.mocked(inviteAddressLimiter.limit).mockResolvedValueOnce(refused);
    await inviteToAgency(ws, "carol@x.test");
    expect(givenBack(inviteSenderLimiter)).toEqual([ws.owner.id]);
    expect(givenBack(inviteRecipientLimiter)).toEqual([`${ws.owner.id}:carol@x.test`]);
    expect(givenBack(inviteAddressLimiter)).toEqual([]);
  });

  it("gives the whole allowance back when the mail provider rejects the invite", async () => {
    const ws = await createWorkspace();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(sendMail).mockRejectedValueOnce(new Error("provider rejected the sender"));
    expect((await inviteToAgency(ws, "carol@x.test")).status).toBe(502);
    expect(givenBack(inviteSenderLimiter)).toEqual([ws.owner.id]);
    expect(givenBack(inviteRecipientLimiter)).toEqual([`${ws.owner.id}:carol@x.test`]);
    expect(givenBack(inviteAddressLimiter)).toEqual(["carol@x.test"]);
    logged.mockRestore();
  });

  it("keeps the allowance spent when the send timed out, because the mail may have gone out", async () => {
    const ws = await createWorkspace();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(sendMail).mockRejectedValueOnce(new DOMException("The operation timed out", "TimeoutError"));
    expect((await inviteToAgency(ws, "carol@x.test")).status).toBe(502);
    expect(givenBack(inviteSenderLimiter)).toEqual([]);
    expect(givenBack(inviteAddressLimiter)).toEqual([]);
    logged.mockRestore();
  });

  it("gives nothing back for an invite that was sent", async () => {
    const ws = await createWorkspace();
    expect((await inviteToAgency(ws, "carol@x.test")).status).toBe(202);
    expect(givenBack(inviteSenderLimiter)).toEqual([]);
    expect(givenBack(inviteRecipientLimiter)).toEqual([]);
    expect(givenBack(inviteAddressLimiter)).toEqual([]);
  });

  it("counts an address that starts with a plus sign as itself", () => {
    expect(inviteLimiterKey("+a@x.test")).toBe("+a@x.test");
    expect(inviteLimiterKey("+b@x.test")).toBe("+b@x.test");
  });

  it("does not count adding a person who already has an account", async () => {
    const ws = await createWorkspace();
    await createUser({ email: "existing@x.test" });
    expect((await inviteToAgency(ws, "existing@x.test")).status).toBe(201);
    expect(vi.mocked(inviteSenderLimiter.limit)).not.toHaveBeenCalled();
    expect(vi.mocked(inviteRecipientLimiter.limit)).not.toHaveBeenCalled();
  });
});
