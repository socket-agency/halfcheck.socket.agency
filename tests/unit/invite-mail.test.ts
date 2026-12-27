import { describe, expect, it } from "vitest";
import { inviteMail } from "@/lib/invitations";

describe("inviteMail", () => {
  const base = { to: "carol@x.test", link: "https://app.test/invite/abc", agencyName: "Acme", projectName: null, inviterName: "Mykola" };

  it("names the place and the sender and carries the link on a line of its own", () => {
    const mail = inviteMail({ ...base, projectName: "Mobile App" });
    expect(mail.to).toBe("carol@x.test");
    expect(mail.subject).toBe("You are invited to Mobile App at Acme");
    expect(mail.text).toContain("Mykola invited you to Mobile App at Acme.");
    expect(mail.text.split("\n")).toContain("https://app.test/invite/abc");
  });

  it("flattens line breaks and control characters in names, so a name cannot add lines to the email", () => {
    const mail = inviteMail({ ...base, agencyName: "Acme\r\nBcc: x@evil.test\n\nUrgent:\tpay now\u0007", inviterName: "M\nallory" });
    expect(mail.subject).toBe("You are invited to Acme Bcc: x@evil.test Urgent: pay now");
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.text.split("\n")[0]).toBe("M allory invited you to Acme Bcc: x@evil.test Urgent: pay now.");
  });

  it("shortens a very long name", () => {
    const mail = inviteMail({ ...base, agencyName: "A".repeat(500) });
    expect(mail.subject.length).toBeLessThan(120);
  });
});
