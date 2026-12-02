import { createHmac, timingSafeEqual } from "node:crypto";
import type { Reply } from "../engine/types.js";

/** Meta signs every webhook with the app secret: X-Hub-Signature-256: sha256=<hex>. */
export function verifySignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  const got = Buffer.from(header.slice("sha256=".length), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export type InboundMessage = {
  kind: "message";
  phoneNumberId: string;
  id: string;
  from: string;
  name?: string;
  text: string;
  buttonId?: string;
};
/** A message the business sent from the WhatsApp Business app (coexistence echo). */
export type EchoMessage = { kind: "echo"; phoneNumberId: string; id: string; to: string; text: string };
export type WebhookEvent = InboundMessage | EchoMessage;

const MEDIA_LABEL: Record<string, string> = {
  image: "[الزبون أرسل صورة]",
  audio: "[الزبون أرسل رسالة صوتية]",
  video: "[الزبون أرسل فيديو]",
  document: "[الزبون أرسل ملف]",
  location: "[الزبون أرسل موقعه]",
  sticker: "[ملصق]",
};

type Json = Record<string, any>; // Meta payloads are loosely typed; every access below is guarded.

/** Extracts the events we care about from a WhatsApp Cloud API webhook payload. */
export function parseWebhook(body: Json): WebhookEvent[] {
  const events: WebhookEvent[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const v = change?.value ?? {};
      const phoneNumberId: string = v?.metadata?.phone_number_id ?? "";
      const names = new Map<string, string>((v.contacts ?? []).map((c: Json) => [c?.wa_id, c?.profile?.name]));

      for (const m of v.messages ?? []) {
        const base = { kind: "message" as const, phoneNumberId, id: String(m.id), from: String(m.from), name: names.get(m.from) };
        if (m.type === "text") events.push({ ...base, text: String(m.text?.body ?? "") });
        else if (m.type === "interactive" && m.interactive?.type === "button_reply")
          events.push({ ...base, text: String(m.interactive.button_reply.title ?? ""), buttonId: String(m.interactive.button_reply.id ?? "") });
        else if (m.type === "button") events.push({ ...base, text: String(m.button?.text ?? ""), buttonId: String(m.button?.payload ?? "") });
        else events.push({ ...base, text: (MEDIA_LABEL[m.type] ?? "[رسالة غير مدعومة]") + (m[m.type]?.caption ? ` ${m[m.type].caption}` : "") });
      }
      for (const e of v.message_echoes ?? []) {
        if (e.type === "text") events.push({ kind: "echo", phoneNumberId, id: String(e.id), to: String(e.to), text: String(e.text?.body ?? "") });
      }
    }
  }
  return events;
}

/** Builds the Graph API payload for one reply (plain text, or text + up to 3 reply buttons). */
export function toGraphPayload(to: string, reply: Reply): Json {
  if (reply.buttons?.length) {
    return {
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: reply.text.slice(0, 1024) },
        action: { buttons: reply.buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) },
      },
    };
  }
  return { messaging_product: "whatsapp", to, type: "text", text: { body: reply.text.slice(0, 4096), preview_url: true } };
}

export class WhatsAppClient {
  constructor(private readonly token: string, private readonly graphVersion: string) {}

  async send(phoneNumberId: string, to: string, reply: Reply): Promise<void> {
    const res = await fetch(`https://graph.facebook.com/${this.graphVersion}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(toGraphPayload(to, reply)),
    });
    if (!res.ok) throw new Error(`WhatsApp send failed ${res.status}: ${await res.text()}`);
  }
}
