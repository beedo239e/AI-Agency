import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { Engine } from "../src/engine/engine.js";
import { buildServer } from "../src/server.js";
import { businesses, FakeAi, freshStore } from "./helpers.js";

const config = loadConfig({ ADMIN_TOKEN: "t0ken", WHATSAPP_APP_SECRET: "sec", WHATSAPP_VERIFY_TOKEN: "vt" });
const app = () => {
  const store = freshStore();
  return buildServer({ config, businesses, store, engine: new Engine(store, new FakeAi({ reply: "أهلاً" }), { takeoverHours: 12 }), whatsapp: null });
};

describe("server", () => {
  it("completes Meta's webhook verification handshake", async () => {
    const res = await app().inject({ url: "/webhook?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=42" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe("42");
    expect((await app().inject({ url: "/webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42" })).statusCode).toBe(403);
  });

  it("rejects webhooks with a bad signature and accepts signed ones", async () => {
    const payload = JSON.stringify({ entry: [] });
    const bad = await app().inject({ method: "POST", url: "/webhook", payload, headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=00" } });
    expect(bad.statusCode).toBe(401);
    const sig = "sha256=" + createHmac("sha256", "sec").update(payload).digest("hex");
    const ok = await app().inject({ method: "POST", url: "/webhook", payload, headers: { "content-type": "application/json", "x-hub-signature-256": sig } });
    expect(ok.statusCode).toBe(200);
  });

  it("protects simulator and admin APIs with the admin token", async () => {
    const a = app();
    expect((await a.inject({ url: "/api/businesses" })).statusCode).toBe(401);
    const res = await a.inject({ url: "/api/businesses", headers: { "x-admin-token": "t0ken" } });
    expect(res.json()).toHaveLength(2);
  });

  it("runs a full simulated conversation", async () => {
    const a = app();
    const res = await a.inject({ method: "POST", url: "/api/sim/message", headers: { "x-admin-token": "t0ken" }, payload: { businessId: "dr-sara-dental", customer: "u1", text: "شكد سعر الكشف؟" } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ replies: [{ text: "أهلاً" }], paused: false });
  });
});
