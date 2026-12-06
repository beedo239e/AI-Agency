// Single WhatsApp test bot: WhatsApp Cloud API webhook → Grok → reply.
// Run: node --env-file=.env bot.mjs
import { createServer } from "node:http";
import { askGrok, env, parseMessages, sendWhatsApp, verifySignature } from "./lib.mjs";

const PORT = Number(env("PORT", "3000"));
const HISTORY = 12;                 // messages of context kept per customer
const histories = new Map();        // customer phone -> [{role, content}] (in memory; lost on restart)
const seen = new Set();             // message ids already handled (Meta may resend)
const queues = new Map();           // customer phone -> promise chain, so replies stay in order

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function handle({ id, from, text }) {
  if (seen.has(id)) return;
  seen.add(id);
  log(`← ${from}: ${text}`);
  const history = histories.get(from) ?? [];
  history.push({ role: "user", content: text });
  let reply;
  try {
    const out = await askGrok(history.slice(-HISTORY));
    reply = out.text;
    log(`→ ${from}: ${reply}`, out.usage ? `(tokens in ${out.usage.prompt_tokens} / out ${out.usage.completion_tokens})` : "");
  } catch (err) {
    log("Grok error:", err.message);
    reply = "وصلت رسالتك 👍 راح يرد عليك موظف بأقرب وقت.";
  }
  history.push({ role: "assistant", content: reply });
  histories.set(from, history.slice(-HISTORY));
  await sendWhatsApp(from, reply).catch((e) => log("WhatsApp error:", e.message));
}

createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "GET" && url.pathname === "/webhook") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === env("WHATSAPP_VERIFY_TOKEN");
    log(ok ? "Webhook verified by Meta ✅" : "Webhook verification failed ❌ (verify token mismatch)");
    res.writeHead(ok ? 200 : 403).end(ok ? url.searchParams.get("hub.challenge") : "forbidden");
    return;
  }
  if (req.method === "POST" && url.pathname === "/webhook") {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks);
      const secret = process.env.WHATSAPP_APP_SECRET;
      if (secret && !verifySignature(raw, req.headers["x-hub-signature-256"], secret)) {
        log("Rejected webhook: bad signature");
        return res.writeHead(401).end();
      }
      res.writeHead(200).end(); // answer Meta fast, then work
      let body;
      try { body = JSON.parse(raw.toString("utf8")); } catch { return; }
      for (const msg of parseMessages(body)) {
        const next = (queues.get(msg.from) ?? Promise.resolve()).then(() => handle(msg)).catch((e) => log("Error:", e.message));
        queues.set(msg.from, next);
      }
    });
    return;
  }
  if (url.pathname === "/") return res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }).end("Test bot is running ✅");
  res.writeHead(404).end();
}).listen(PORT, () => {
  log(`Test bot on http://localhost:${PORT}  | model: ${process.env.XAI_MODEL || "(XAI_MODEL not set!)"}`);
  if (!process.env.WHATSAPP_APP_SECRET) log("⚠️  WHATSAPP_APP_SECRET not set: webhook signatures are not checked");
});
