import { describe, expect, it } from "vitest";
import {
  appendMessage,
  deleteConversation,
  ensureConversation,
  getConversation,
  listConversations,
  listMessages,
  setConversationTitle,
} from "@/lib/data/conversations";
import { createAgency, createWorkspace } from "../../helpers/factories";

describe("conversations", () => {
  it("creates a conversation on first use and returns the same row afterwards", async () => {
    const { agency, owner } = await createWorkspace();
    const first = await ensureConversation("conv-1", agency.id, owner.id);
    const again = await ensureConversation("conv-1", agency.id, owner.id);
    expect(again.id).toBe(first.id);
    expect(first).toMatchObject({ agencyId: agency.id, userId: owner.id, title: null });
  });

  it("refuses to attach to another user's or agency's conversation id", async () => {
    const { agency, owner, member } = await createWorkspace();
    const other = await createAgency();
    await ensureConversation("conv-1", agency.id, owner.id);
    await expect(ensureConversation("conv-1", agency.id, member.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(ensureConversation("conv-1", other.id, owner.id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("stores messages in order, ignoring a replayed id, and bumps updatedAt", async () => {
    const { agency, owner } = await createWorkspace();
    const conversation = await ensureConversation("conv-1", agency.id, owner.id);
    await appendMessage(conversation.id, { id: "m1", role: "user", parts: [{ type: "text", text: "hi" }] });
    await appendMessage(conversation.id, { id: "m2", role: "assistant", parts: [{ type: "text", text: "hello" }] });
    await appendMessage(conversation.id, { id: "m1", role: "user", parts: [{ type: "text", text: "replayed" }] });

    expect(await listMessages(conversation.id)).toEqual([
      { id: "m1", role: "user", parts: [{ type: "text", text: "hi" }] },
      { id: "m2", role: "assistant", parts: [{ type: "text", text: "hello" }] },
    ]);
    const refreshed = await getConversation(agency.id, owner.id, conversation.id);
    expect(refreshed!.updatedAt.getTime()).toBeGreaterThanOrEqual(conversation.updatedAt.getTime());
  });

  it("lists the caller's conversations in the agency, newest first, and titles them", async () => {
    const { agency, owner, member } = await createWorkspace();
    const other = await createAgency();
    await ensureConversation("a", agency.id, owner.id);
    await ensureConversation("b", agency.id, owner.id);
    await ensureConversation("c", agency.id, member.id);
    await ensureConversation("d", other.id, owner.id);
    await setConversationTitle("a", "Launch blockers");

    const list = await listConversations(agency.id, owner.id);
    expect(list.map((c) => c.id)).toEqual(["b", "a"]);
    expect(list[1].title).toBe("Launch blockers");
    expect(list[1].updatedAt).toEqual(list[1].createdAt);
    expect(list[0]).not.toHaveProperty("userId");
  });

  it("deletes only the caller's conversation", async () => {
    const { agency, owner, member } = await createWorkspace();
    await ensureConversation("a", agency.id, owner.id);
    expect(await deleteConversation(agency.id, member.id, "a")).toBe(false);
    expect(await deleteConversation(agency.id, owner.id, "a")).toBe(true);
    expect(await getConversation(agency.id, owner.id, "a")).toBeNull();
  });
});
