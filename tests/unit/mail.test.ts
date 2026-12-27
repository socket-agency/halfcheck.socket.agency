import { afterEach, describe, expect, it, vi } from "vitest";

const mail = await vi.importActual<typeof import("@/lib/mail")>("@/lib/mail");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readMailConfig", () => {
  const all = { RESEND_API_KEY: "re_x", MAIL_FROM: "Plan <plan@x.test>", NEXT_PUBLIC_APP_URL: "https://plan.x.test/" };

  it("is configured only when the key, the sender address and the app address are all set", () => {
    expect(mail.readMailConfig({})).toBeNull();
    expect(mail.readMailConfig({ ...all, RESEND_API_KEY: undefined })).toBeNull();
    expect(mail.readMailConfig({ ...all, MAIL_FROM: undefined })).toBeNull();
    expect(mail.readMailConfig({ ...all, RESEND_API_KEY: "" })).toBeNull();
    expect(mail.readMailConfig({ ...all, NEXT_PUBLIC_APP_URL: undefined })).toBeNull();
    expect(mail.readMailConfig(all)).toEqual({
      apiKey: "re_x",
      from: "Plan <plan@x.test>",
      appOrigin: "https://plan.x.test",
    });
  });
});

describe("sendMail", () => {
  const message = { to: "carol@x.test", subject: "Hello", text: "Body" };
  const config = { apiKey: "re_x", from: "Plan <plan@x.test>", appOrigin: "https://plan.x.test" };

  it("refuses to send while outbound email is not configured", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expect(mail.sendMail(message, null)).rejects.toThrow(/not configured/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("posts the message to the provider with the key as a bearer token", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    await mail.sendMail(message, config);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer re_x");
    expect(JSON.parse(String(init.body))).toEqual({
      from: config.from,
      to: ["carol@x.test"],
      subject: "Hello",
      text: "Body",
    });
  });

  it("fails when the provider rejects the message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 422 })),
    );
    await expect(mail.sendMail(message, config)).rejects.toThrow(/422/);
  });
});
