import { describe, expect, it } from "vitest";
import { Engine } from "../src/engine/engine.js";
import { copy } from "../src/engine/copy.js";
import { systemPrompt } from "../src/engine/prompt.js";
import { clinic, CLOSED, emptyRequest, FakeAi, freshStore, OPEN } from "./helpers.js";

const STAFF = "9647800000000";
const setup = (ai: FakeAi | null) => {
  const store = freshStore();
  const engine = new Engine(store, ai, { takeoverHours: 12 });
  const b = clinic({ staff_numbers: [STAFF] });
  const say = (text: string, extra: { buttonId?: string; now?: Date; from?: string } = {}) =>
    engine.handle({ business: b, from: extra.from ?? "9647701111111", name: "علي", text, buttonId: extra.buttonId, now: extra.now ?? OPEN });
  return { store, engine, b, say };
};

describe("Engine", () => {
  it("greets a first-time customer with menu buttons, without calling the AI", async () => {
    const ai = new FakeAi({});
    const { say } = setup(ai);
    const out = await say("السلام عليكم");
    expect(out.replies[0]!.text).toContain("عيادة د. سارة");
    expect(out.replies[0]!.buttons).toHaveLength(3);
    expect(ai.calls).toBe(0);
  });

  it("answers the services button from the profile (no AI)", async () => {
    const ai = new FakeAi({});
    const { say } = setup(ai);
    const out = await say("الأسعار والخدمات", { buttonId: "menu_info" });
    expect(out.replies[0]!.text).toContain("35,000");
    expect(ai.calls).toBe(0);
  });

  it("hands off when the customer asks for a person, alerts staff and goes quiet", async () => {
    const ai = new FakeAi({});
    const { say, store, b } = setup(ai);
    const out = await say("أريد أكلم موظف");
    expect(out.replies[0]!.text).toBe(copy.handoff);
    expect(out.staffAlert).toContain("محادثة تحتاج موظف");
    expect(store.isPaused(store.conversation(b.id, "9647701111111"), OPEN)).toBe(true);
    const next = await say("وينكم؟");
    expect(next.replies).toEqual([]);
    expect(ai.calls).toBe(0);
  });

  it("uses the after-hours handoff text when closed", async () => {
    const { say } = setup(new FakeAi({}));
    expect((await say("موظف", { now: CLOSED })).replies[0]!.text).toBe(copy.handoffClosed);
  });

  it("passes free questions to the AI and sends its reply", async () => {
    const ai = new FakeAi({ reply: "التنظيف بـ 35 ألف 🌷" });
    const { say } = setup(ai);
    await say("هلا");
    const out = await say("شكد سعر التنظيف؟");
    expect(out.replies).toEqual([{ text: "التنظيف بـ 35 ألف 🌷" }]);
    expect(ai.calls).toBe(1);
  });

  it("records booking requests and alerts staff", async () => {
    const ai = new FakeAi({ reply: "سجلت طلبك", action: "booking_request", request: { ...emptyRequest, customer_name: "علي", item: "تنظيف", preferred_time: "السبت 6 مساءً" } });
    const { say, store, b } = setup(ai);
    const out = await say("أريد أحجز تنظيف السبت 6 مساءً");
    expect(out.staffAlert).toContain("طلب حجز جديد");
    expect(store.listRequests(b.id)).toMatchObject([{ kind: "booking", details: { item: "تنظيف" }, status: "new" }]);
  });

  it("hands off when the AI asks to", async () => {
    const { say } = setup(new FakeAi({ reply: "راح يرد عليك الطبيب", action: "handoff", handoff_reason: "سؤال طبي" }));
    const out = await say("عندي ألم شديد بالضرس شنو آخذ؟");
    expect(out.replies[0]!.text).toBe("راح يرد عليك الطبيب");
    expect(out.staffAlert).toContain("سؤال طبي");
  });

  it("falls back to staff when the AI fails", async () => {
    const { say, store, b } = setup(new FakeAi(() => { throw new Error("timeout"); }));
    const out = await say("شكد السعر؟");
    expect(out.replies[0]!.text).toBe(copy.aiUnavailable);
    expect(store.listEvents(b.id).some((e) => e.type === "ai_error")).toBe(true);
  });

  it("works without AI configured (rules only)", async () => {
    const { say } = setup(null);
    expect((await say("شكد السعر؟")).replies[0]!.text).toBe(copy.aiUnavailable);
  });

  it("goes quiet after staff reply from the app, until resumed", async () => {
    const ai = new FakeAi({});
    const { say, engine, store, b } = setup(ai);
    engine.staffReplied(b, "9647701111111", "أهلاً، الدكتورة تشوفك باچر", OPEN);
    expect((await say("شكراً")).replies).toEqual([]);
    store.pauseConversation(store.conversation(b.id, "9647701111111"), null);
    expect((await say("سؤال ثاني")).replies).toHaveLength(1);
  });

  it("lets staff pause and resume the assistant by WhatsApp command", async () => {
    const { say } = setup(new FakeAi({}));
    expect((await say("#pause", { from: STAFF })).replies[0]!.text).toContain("تم إيقاف");
    expect((await say("سؤال")).replies).toEqual([]);
    await say("#resume", { from: STAFF });
    expect((await say("سؤال")).replies).toHaveLength(1);
  });

  it("does not accept commands from customers", async () => {
    const ai = new FakeAi({});
    const { say } = setup(ai);
    await say("#pause");
    expect(ai.calls).toBe(1); // treated as a normal message
  });
});

describe("system prompt", () => {
  it("is stable (cacheable) and grounded in the profile", () => {
    const b = clinic();
    expect(systemPrompt(b)).toBe(systemPrompt(b));
    expect(systemPrompt(b)).toContain("35,000 دينار");
    expect(systemPrompt(b)).toContain("Never give medical");
  });
});
