import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export type Speaker = "customer" | "assistant" | "staff";
export type ChatMessage = { from: Speaker; text: string; at: string };

export type Conversation = {
  businessId: string;
  customer: string; // phone (digits) or simulator id
  customerName?: string;
  messages: ChatMessage[];
  /** While set and in the future, the assistant does not reply (a human owns the chat). */
  pausedUntil?: string;
};

export type RequestKind = "booking" | "order" | "callback";
export type CustomerRequest = {
  id: string;
  businessId: string;
  customer: string;
  kind: RequestKind;
  details: Record<string, string>;
  status: "new" | "confirmed" | "cancelled";
  at: string;
};

export type EventType = "handoff" | "ai_reply" | "ai_error" | "rule_reply" | "request" | "staff_command" | "paused" | "resumed";
export type LogEvent = { at: string; businessId: string; customer?: string; type: EventType; data?: Record<string, unknown> };

type State = {
  conversations: Record<string, Conversation>;
  requests: CustomerRequest[];
  events: LogEvent[];
  processedIds: string[];
  businessPausedUntil: Record<string, string>;
};

/**
 * Prototype persistence: one JSON file, written atomically after each change.
 * Same surface will be implemented on Postgres for production (see docs/06).
 */
export class Store {
  private state: State;
  private readonly file: string;

  constructor(dir: string) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    this.file = join(dir, "state.json");
    this.state = existsSync(this.file)
      ? (JSON.parse(readFileSync(this.file, "utf8")) as State)
      : { conversations: {}, requests: [], events: [], processedIds: [], businessPausedUntil: {} };
  }

  private save() {
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.state, null, 2));
    renameSync(tmp, this.file);
  }

  /** Returns false if this inbound message id was already handled (Meta retries webhooks). */
  markProcessed(messageId: string): boolean {
    if (this.state.processedIds.includes(messageId)) return false;
    this.state.processedIds.push(messageId);
    if (this.state.processedIds.length > 5000) this.state.processedIds.splice(0, 1000);
    this.save();
    return true;
  }

  conversation(businessId: string, customer: string): Conversation {
    const key = `${businessId}:${customer}`;
    return (this.state.conversations[key] ??= { businessId, customer, messages: [] });
  }

  append(conv: Conversation, from: Speaker, text: string, at = new Date()) {
    conv.messages.push({ from, text, at: at.toISOString() });
    this.save();
  }

  setCustomerName(conv: Conversation, name?: string) {
    if (name && conv.customerName !== name) { conv.customerName = name; this.save(); }
  }

  pauseConversation(conv: Conversation, until: Date | null) {
    if (until) conv.pausedUntil = until.toISOString(); else delete conv.pausedUntil;
    this.save();
  }

  pauseBusiness(businessId: string, until: Date | null) {
    if (until) this.state.businessPausedUntil[businessId] = until.toISOString();
    else delete this.state.businessPausedUntil[businessId];
    this.save();
  }

  isPaused(conv: Conversation, now = new Date()): boolean {
    const b = this.state.businessPausedUntil[conv.businessId];
    return (!!conv.pausedUntil && new Date(conv.pausedUntil) > now) || (!!b && new Date(b) > now);
  }

  addRequest(r: Omit<CustomerRequest, "id" | "status" | "at">): CustomerRequest {
    const req: CustomerRequest = { ...r, id: randomUUID().slice(0, 8), status: "new", at: new Date().toISOString() };
    this.state.requests.push(req);
    this.save();
    return req;
  }

  log(e: Omit<LogEvent, "at">) {
    this.state.events.push({ ...e, at: new Date().toISOString() });
    if (this.state.events.length > 20000) this.state.events.splice(0, 5000);
    this.save();
  }

  // ---- read models for the admin API ----
  listConversations(businessId?: string) {
    return Object.values(this.state.conversations).filter((c) => !businessId || c.businessId === businessId);
  }
  listRequests(businessId?: string) {
    return this.state.requests.filter((r) => !businessId || r.businessId === businessId);
  }
  listEvents(businessId?: string, limit = 200) {
    return this.state.events.filter((e) => !businessId || e.businessId === businessId).slice(-limit);
  }
}
