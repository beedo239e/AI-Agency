import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseWebhook, toGraphPayload, verifySignature } from "../src/channels/whatsapp.js";

const secret = "s3cret";
const sign = (b: Buffer) => "sha256=" + createHmac("sha256", secret).update(b).digest("hex");

const envelope = (value: object) => ({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value: { metadata: { phone_number_id: "PNID" }, ...value } }] }] });

describe("webhook signature", () => {
  const body = Buffer.from('{"a":1}');
  it("accepts a valid signature", () => expect(verifySignature(body, sign(body), secret)).toBe(true));
  it("rejects a tampered body", () => expect(verifySignature(Buffer.from('{"a":2}'), sign(body), secret)).toBe(false));
  it("rejects a missing or malformed header", () => {
    expect(verifySignature(body, undefined, secret)).toBe(false);
    expect(verifySignature(body, "sha256=zz", secret)).toBe(false);
  });
});

describe("parseWebhook", () => {
  it("parses text with the profile name", () => {
    const ev = parseWebhook(envelope({ contacts: [{ wa_id: "964770", profile: { name: "Ali" } }], messages: [{ id: "m1", from: "964770", type: "text", text: { body: "هلا" } }] }));
    expect(ev).toEqual([{ kind: "message", phoneNumberId: "PNID", id: "m1", from: "964770", name: "Ali", text: "هلا" }]);
  });
  it("parses reply-button taps", () => {
    const [ev] = parseWebhook(envelope({ messages: [{ id: "m2", from: "1", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "menu_book", title: "حجز" } } }] }));
    expect(ev).toMatchObject({ kind: "message", buttonId: "menu_book", text: "حجز" });
  });
  it("labels media so it can be handed off", () => {
    const [ev] = parseWebhook(envelope({ messages: [{ id: "m3", from: "1", type: "image", image: { caption: "وصفة" } }] }));
    expect(ev).toMatchObject({ text: "[الزبون أرسل صورة] وصفة" });
  });
  it("parses coexistence echoes (staff replied from the app)", () => {
    const [ev] = parseWebhook(envelope({ message_echoes: [{ id: "e1", from: "biz", to: "964770", type: "text", text: { body: "أهلاً" } }] }));
    expect(ev).toEqual({ kind: "echo", phoneNumberId: "PNID", id: "e1", to: "964770", text: "أهلاً" });
  });
  it("ignores status updates and junk", () => {
    expect(parseWebhook(envelope({ statuses: [{ id: "x", status: "read" }] }))).toEqual([]);
    expect(parseWebhook({})).toEqual([]);
  });
});

describe("toGraphPayload", () => {
  it("sends interactive buttons, max 3, titles ≤ 20 chars", () => {
    const p = toGraphPayload("1", { text: "x", buttons: [1, 2, 3, 4].map((i) => ({ id: `b${i}`, title: "عنوان طويل جداً جداً جداً" })) });
    expect(p.interactive.action.buttons).toHaveLength(3);
    expect(p.interactive.action.buttons[0].reply.title.length).toBeLessThanOrEqual(20);
  });
  it("sends plain text otherwise", () => expect(toGraphPayload("1", { text: "hi" })).toMatchObject({ type: "text", text: { body: "hi" } }));
});
