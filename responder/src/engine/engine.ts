import { type Business, isOpen } from "../business.js";
import type { Conversation, Store } from "../store.js";
import { handoffDecision } from "./ai.js";
import { copy } from "./copy.js";
import { applyRules } from "./rules.js";
import type { AiDecision, AiResponder, EngineResult, Reply } from "./types.js";

export type Inbound = {
  business: Business;
  from: string;          // customer phone (digits) or simulator id
  name?: string;         // WhatsApp profile name
  text: string;
  buttonId?: string;     // set when a reply button was tapped
  now?: Date;
};

export type EngineOptions = { takeoverHours: number };

/**
 * Decides what to send for one inbound message. Pure orchestration: no network I/O
 * except through the injected AiResponder, so it is fully unit-testable.
 */
export class Engine {
  constructor(private readonly store: Store, private readonly ai: AiResponder | null, private readonly opts: EngineOptions) {}

  async handle(msg: Inbound): Promise<EngineResult> {
    const now = msg.now ?? new Date();
    const b = msg.business;

    if (b.staff_numbers.includes(msg.from) && msg.text.trim().startsWith("#")) {
      return this.staffCommand(b, msg.text.trim(), now);
    }

    const conv = this.store.conversation(b.id, msg.from);
    this.store.setCustomerName(conv, msg.name);
    this.store.append(conv, "customer", msg.text, now);

    if (this.store.isPaused(conv, now)) return { replies: [] }; // a human owns this chat

    const rule = applyRules(b, conv, msg.text, msg.buttonId, now);
    if (rule.kind === "reply") {
      this.store.log({ businessId: b.id, customer: conv.customer, type: "rule_reply" });
      return this.send(conv, rule.replies);
    }
    if (rule.kind === "handoff") return this.handoff(conv, b, rule.reason, rule.replies, now);

    const decision = await this.decide(b, conv, now);
    if (decision.action === "handoff") {
      const text = decision.reply || (this.ai ? (isOpen(b, now) ? copy.handoff : copy.handoffClosed) : copy.aiUnavailable);
      return this.handoff(conv, b, decision.handoff_reason, [{ text }], now);
    }

    const result = this.send(conv, [{ text: decision.reply }]);
    if (decision.action === "booking_request" || decision.action === "order_request") {
      const kind = decision.action === "booking_request" ? "booking" : "order";
      const details = Object.fromEntries(Object.entries(decision.request).filter(([, v]) => v));
      const req = this.store.addRequest({ businessId: b.id, customer: conv.customer, kind, details });
      this.store.log({ businessId: b.id, customer: conv.customer, type: "request", data: { id: req.id, kind } });
      result.staffAlert = staffAlert(conv, kind === "booking" ? "📅 طلب حجز جديد" : "🛒 طلب جديد", Object.entries(details).map(([k, v]) => `${k}: ${v}`).join("\n"));
    }
    return result;
  }

  /** Staff replied from their own WhatsApp (coexistence echo): record it and step back. */
  staffReplied(b: Business, customer: string, text: string, now = new Date()) {
    const conv = this.store.conversation(b.id, customer);
    this.store.append(conv, "staff", text, now);
    this.store.pauseConversation(conv, new Date(now.getTime() + this.opts.takeoverHours * 3600_000));
    this.store.log({ businessId: b.id, customer, type: "paused", data: { by: "staff_reply" } });
  }

  private async decide(b: Business, conv: Conversation, now: Date): Promise<AiDecision> {
    if (!this.ai) return handoffDecision("المساعد الذكي غير مفعّل");
    try {
      const d = await this.ai.decide(b, conv, now);
      this.store.log({ businessId: b.id, customer: conv.customer, type: "ai_reply", data: { action: d.action, usage: d.usage } });
      return d;
    } catch (err) {
      this.store.log({ businessId: b.id, customer: conv.customer, type: "ai_error", data: { error: String(err) } });
      return { ...handoffDecision("تعذر الوصول للمساعد الذكي"), reply: copy.aiUnavailable };
    }
  }

  private handoff(conv: Conversation, b: Business, reason: string, replies: Reply[], now: Date): EngineResult {
    this.store.pauseConversation(conv, new Date(now.getTime() + this.opts.takeoverHours * 3600_000));
    this.store.log({ businessId: b.id, customer: conv.customer, type: "handoff", data: { reason } });
    const last = [...conv.messages].reverse().find((m) => m.from === "customer")?.text ?? "";
    return { ...this.send(conv, replies), staffAlert: staffAlert(conv, "🔔 محادثة تحتاج موظف", `السبب: ${reason}\nآخر رسالة: ${last}`) };
  }

  private send(conv: Conversation, replies: Reply[]): EngineResult {
    for (const r of replies) this.store.append(conv, "assistant", r.text);
    return { replies };
  }

  private staffCommand(b: Business, cmd: string, now: Date): EngineResult {
    // "#pause", "#pause 24", "#pause 9647701234567", "#pause 9647701234567 2"
    const [name, ...args] = cmd.split(/\s+/);
    const phone = args.find((a) => /^\d{8,15}$/.test(a));
    const hoursArg = args.find((a) => /^\d{1,4}$/.test(a));
    const hours = hoursArg ? Number(hoursArg) : this.opts.takeoverHours;
    const until = new Date(now.getTime() + hours * 3600_000);
    this.store.log({ businessId: b.id, type: "staff_command", data: { cmd } });

    switch (name) {
      case "#pause":
        if (phone) this.store.pauseConversation(this.store.conversation(b.id, phone), until);
        else this.store.pauseBusiness(b.id, until);
        return { replies: [{ text: `⏸️ تم إيقاف المساعد ${phone ? `للزبون ${phone}` : "لكل المحادثات"} لمدة ${hours} ساعة.` }] };
      case "#resume":
        if (phone) this.store.pauseConversation(this.store.conversation(b.id, phone), null);
        else this.store.pauseBusiness(b.id, null);
        return { replies: [{ text: `▶️ رجع المساعد يشتغل ${phone ? `للزبون ${phone}` : "لكل المحادثات"}.` }] };
      case "#status": {
        const reqs = this.store.listRequests(b.id).filter((r) => r.status === "new").length;
        return { replies: [{ text: `📊 ${b.name}\nطلبات جديدة: ${reqs}\nالدوام الآن: ${isOpen(b, now) ? "مفتوح" : "مغلق"}` }] };
      }
      default:
        return { replies: [{ text: "الأوامر: #pause [رقم] [ساعات]، #resume [رقم]، #status" }] };
    }
  }
}

function staffAlert(conv: Conversation, title: string, body: string): string {
  const who = conv.customerName ? `${conv.customerName} (${conv.customer})` : conv.customer;
  const link = /^\d{8,15}$/.test(conv.customer) ? `\nhttps://wa.me/${conv.customer}` : "";
  return `${title}\nالزبون: ${who}\n${body}${link}`;
}
