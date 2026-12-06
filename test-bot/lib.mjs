// Shared helpers for the single test bot. No dependencies: Node 22+ only.
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";

export const env = (name, fallback) => {
  const v = process.env[name];
  if (v === undefined || v === "") {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing ${name} in .env`);
  }
  return v;
};

/** The business info + rules the bot follows. Edit prompt.md freely; it is re-read on every message. */
export const loadPrompt = () => readFileSync(new URL("./prompt.md", import.meta.url), "utf8");

// ---------------- AI provider (any OpenAI-compatible API: Groq, xAI Grok, ...) ----------------
// AI_* names are preferred; the older XAI_* names still work.
const ai = (name, fallback) => process.env[`AI_${name}`] || process.env[`XAI_${name}`] || fallback;
const AI_BASE = () => {
  const base = ai("BASE_URL", "https://api.groq.com/openai/v1");
  return base.replace(/\/$/, "");
};
const AI_KEY = () => {
  const key = ai("API_KEY");
  if (!key) throw new Error("Missing AI_API_KEY in .env");
  return key;
};
const AI_MODEL = () => {
  const model = ai("MODEL");
  if (!model) throw new Error("Missing AI_MODEL in .env (list options: node --env-file=.env chat.mjs --models)");
  return model;
};
export const modelName = () => ai("MODEL", "(AI_MODEL not set!)");

export async function askAI(history) {
  const res = await fetch(`${AI_BASE()}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${AI_KEY()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: AI_MODEL(),
      messages: [{ role: "system", content: loadPrompt() }, ...history],
      temperature: 0.3,
      max_tokens: 600,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`AI API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error(`AI returned no text: ${JSON.stringify(data).slice(0, 300)}`);
  return { text, usage: data.usage };
}

export async function listModels() {
  const res = await fetch(`${AI_BASE()}/models`, { headers: { Authorization: `Bearer ${AI_KEY()}` } });
  if (!res.ok) throw new Error(`AI API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return ((await res.json()).data ?? []).map((m) => m.id);
}

// ---------------- WhatsApp Cloud API ----------------
export function verifySignature(raw, header, secret) {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Incoming customer text messages from a webhook payload. Other types become a short label. */
export function parseMessages(body) {
  const out = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      for (const m of change?.value?.messages ?? []) {
        const text = m.type === "text" ? m.text?.body
          : m.type === "interactive" ? (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title)
          : `[sent a ${m.type}]`;
        out.push({ id: m.id, from: m.from, text: String(text ?? "") });
      }
    }
  }
  return out;
}

export async function sendWhatsApp(to, text) {
  const base = env("WHATSAPP_API_BASE", "https://graph.facebook.com").replace(/\/$/, "");
  const res = await fetch(`${base}/${env("WHATSAPP_GRAPH_VERSION", "v23.0")}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WHATSAPP_ACCESS_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text.slice(0, 4096) } }),
  });
  if (!res.ok) throw new Error(`WhatsApp send ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
