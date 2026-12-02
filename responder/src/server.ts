import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { Business } from "./business.js";
import type { Config } from "./config.js";
import type { Engine } from "./engine/engine.js";
import type { Reply } from "./engine/types.js";
import type { Store } from "./store.js";
import { parseWebhook, verifySignature, type WhatsAppClient } from "./channels/whatsapp.js";

type Deps = { config: Config; businesses: Map<string, Business>; store: Store; engine: Engine; whatsapp: WhatsAppClient | null };

/** Serialises work per conversation so two fast messages never race each other. */
class KeyedQueue {
  private tails = new Map<string, Promise<void>>();
  run(key: string, task: () => Promise<void>): Promise<void> {
    const next = (this.tails.get(key) ?? Promise.resolve()).then(task, task);
    const tail = next.catch(() => {});
    this.tails.set(key, tail);
    void tail.then(() => { if (this.tails.get(key) === tail) this.tails.delete(key); });
    return next;
  }
}

export function buildServer({ config, businesses, store, engine, whatsapp }: Deps): FastifyInstance {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" } });
  const queue = new KeyedQueue();
  const byPhoneNumberId = new Map([...businesses.values()].filter((b) => b.whatsapp_phone_number_id).map((b) => [b.whatsapp_phone_number_id, b]));

  // Keep the raw body: the webhook signature is computed over the exact bytes Meta sent.
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (req, body, done) => {
    (req as FastifyRequest & { rawBody?: Buffer }).rawBody = body as Buffer;
    try { done(null, body.length ? JSON.parse(body.toString("utf8")) : {}); } catch (e) { done(e as Error, undefined); }
  });

  const requireAdmin = async (req: FastifyRequest) => {
    const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || String(req.headers["x-admin-token"] ?? "");
    if (token !== config.ADMIN_TOKEN) throw Object.assign(new Error("unauthorized"), { statusCode: 401 });
  };

  // ---------------- WhatsApp webhook ----------------
  app.get("/webhook", async (req, reply) => {
    const q = req.query as Record<string, string>;
    if (q["hub.mode"] === "subscribe" && q["hub.verify_token"] === config.WHATSAPP_VERIFY_TOKEN) return reply.type("text/plain").send(q["hub.challenge"]);
    return reply.code(403).send("forbidden");
  });

  app.post("/webhook", async (req, reply) => {
    const raw = (req as FastifyRequest & { rawBody?: Buffer }).rawBody ?? Buffer.alloc(0);
    if (config.WHATSAPP_APP_SECRET) {
      if (!verifySignature(raw, req.headers["x-hub-signature-256"] as string | undefined, config.WHATSAPP_APP_SECRET)) {
        req.log.warn("rejected webhook with bad signature");
        return reply.code(401).send();
      }
    } else {
      req.log.warn("WHATSAPP_APP_SECRET not set: webhook signatures are NOT verified (dev only)");
    }

    // Acknowledge immediately; Meta retries slow or failed deliveries.
    void reply.code(200).send();

    for (const ev of parseWebhook(req.body as Record<string, unknown>)) {
      const business = byPhoneNumberId.get(ev.phoneNumberId);
      if (!business) { req.log.warn({ phoneNumberId: ev.phoneNumberId }, "no business for phone number id"); continue; }
      if (!store.markProcessed(ev.id)) continue; // duplicate delivery

      const customer = ev.kind === "echo" ? ev.to : ev.from;
      void queue.run(`${business.id}:${customer}`, async () => {
        if (ev.kind === "echo") return engine.staffReplied(business, ev.to, ev.text);
        const result = await engine.handle({ business, from: ev.from, name: ev.name, text: ev.text, buttonId: ev.buttonId });
        await deliver(business, ev.from, result.replies, result.staffAlert);
      }).catch((err) => req.log.error({ err }, "failed to handle message"));
    }
  });

  async function deliver(b: Business, to: string, replies: Reply[], staffAlert?: string) {
    if (!whatsapp) return;
    for (const r of replies) await whatsapp.send(b.whatsapp_phone_number_id, to, r);
    // Note: free-form messages only reach staff who messaged the business number in the last 24h.
    // Production will use an approved "staff_alert" template instead (see docs/06).
    if (staffAlert) for (const s of b.staff_numbers) await whatsapp.send(b.whatsapp_phone_number_id, s, { text: staffAlert }).catch(() => {});
  }

  // ---------------- Local simulator (no Meta account needed) ----------------
  const here = dirname(fileURLToPath(import.meta.url));
  app.register(fastifyStatic, { root: join(here, "..", "public"), prefix: "/" });

  app.get("/api/businesses", { preHandler: requireAdmin }, async () =>
    [...businesses.values()].map((b) => ({ id: b.id, name: b.name, type: b.type, staff: b.staff_numbers })),
  );

  const SimMessage = z.object({ businessId: z.string(), customer: z.string().min(1).max(40), name: z.string().optional(), text: z.string().max(4000), buttonId: z.string().optional() });
  app.post("/api/sim/message", { preHandler: requireAdmin }, async (req, reply) => {
    const body = SimMessage.parse(req.body);
    const business = businesses.get(body.businessId);
    if (!business) return reply.code(404).send({ error: "unknown business" });
    let out: Awaited<ReturnType<Engine["handle"]>> = { replies: [] };
    await queue.run(`${business.id}:${body.customer}`, async () => {
      out = await engine.handle({ business, from: body.customer, name: body.name, text: body.text, buttonId: body.buttonId });
    });
    return { ...out, paused: store.isPaused(store.conversation(business.id, body.customer)) };
  });

  const SimStaff = z.object({ businessId: z.string(), customer: z.string(), text: z.string().min(1) });
  app.post("/api/sim/staff-reply", { preHandler: requireAdmin }, async (req, reply) => {
    const body = SimStaff.parse(req.body);
    const business = businesses.get(body.businessId);
    if (!business) return reply.code(404).send({ error: "unknown business" });
    engine.staffReplied(business, body.customer, body.text);
    return { ok: true };
  });

  app.post("/api/sim/resume", { preHandler: requireAdmin }, async (req) => {
    const body = z.object({ businessId: z.string(), customer: z.string() }).parse(req.body);
    store.pauseConversation(store.conversation(body.businessId, body.customer), null);
    return { ok: true };
  });

  // ---------------- Admin (read-only) ----------------
  app.get("/admin/conversations", { preHandler: requireAdmin }, async (req) => store.listConversations((req.query as { business?: string }).business));
  app.get("/admin/requests", { preHandler: requireAdmin }, async (req) => store.listRequests((req.query as { business?: string }).business));
  app.get("/admin/events", { preHandler: requireAdmin }, async (req) => store.listEvents((req.query as { business?: string }).business));

  app.get("/healthz", async () => ({ ok: true, businesses: businesses.size, ai: !!config.ANTHROPIC_API_KEY, whatsapp: !!whatsapp }));
  return app;
}
