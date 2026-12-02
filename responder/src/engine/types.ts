import type { Business } from "../business.js";
import type { Conversation } from "../store.js";

export type Button = { id: string; title: string }; // WhatsApp reply buttons: max 3, title ≤ 20 chars
export type Reply = { text: string; buttons?: Button[] };

/** What the AI decided for one inbound message. */
export type AiDecision = {
  reply: string;
  action: "none" | "handoff" | "booking_request" | "order_request";
  handoff_reason: string;
  request: { customer_name: string; item: string; preferred_time: string; address: string; notes: string };
  usage?: Record<string, number>;
};

export interface AiResponder {
  decide(business: Business, conv: Conversation, now: Date): Promise<AiDecision>;
}

export type EngineResult = {
  replies: Reply[];
  /** Message for the business's staff numbers (handoff / new request). */
  staffAlert?: string;
};
