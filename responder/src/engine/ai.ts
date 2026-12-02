import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Business } from "../business.js";
import type { Conversation } from "../store.js";
import { decisionSchema, nowContext, systemPrompt } from "./prompt.js";
import type { AiDecision, AiResponder } from "./types.js";

const Decision = z.object({
  reply: z.string().min(1),
  action: z.enum(["none", "handoff", "booking_request", "order_request"]),
  handoff_reason: z.string(),
  request: z.object({ customer_name: z.string(), item: z.string(), preferred_time: z.string(), address: z.string(), notes: z.string() }),
});

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). */
const SUPPORTS_FALLBACK = /^claude-(opus-5|opus-5-5|sonnet-5-5|fable-5)/;

export class ClaudeResponder implements AiResponder {
  private readonly client: Anthropic;
  constructor(apiKey: string, private readonly model: string, private readonly historyLimit = 20) {
    this.client = new Anthropic({ apiKey, timeout: 45_000, maxRetries: 2 });
  }

  /** Map our transcript to Claude messages: customer → user, assistant/staff → assistant. */
  private messages(conv: Conversation, b: Business, now: Date): Anthropic.Beta.BetaMessageParam[] {
    const recent = conv.messages.slice(-this.historyLimit);
    const firstCustomer = recent.findIndex((m) => m.from === "customer");
    const msgs: Anthropic.Beta.BetaMessageParam[] = recent.slice(Math.max(firstCustomer, 0)).map((m) => ({
      role: m.from === "customer" ? "user" : "assistant",
      content: m.from === "staff" ? `[staff] ${m.text}` : m.text,
    }));
    // Operator context goes in a trailing system message so the cached prefix stays intact.
    msgs.push({ role: "system", content: nowContext(b, now) });
    return msgs;
  }

  async decide(b: Business, conv: Conversation, now: Date): Promise<AiDecision> {
    const response = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: 4000,
      ...(SUPPORTS_FALLBACK.test(this.model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      system: [{ type: "text", text: systemPrompt(b), cache_control: { type: "ephemeral" } }],
      messages: this.messages(conv, b, now),
      output_config: { effort: "low", format: { type: "json_schema", schema: decisionSchema as unknown as Record<string, unknown> } },
    });

    const usage = {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      cache_read_input_tokens: response.usage.cache_read_input_tokens ?? 0,
      cache_creation_input_tokens: response.usage.cache_creation_input_tokens ?? 0,
    };

    if (response.stop_reason === "refusal") {
      return { ...handoffDecision("رفض النموذج الرد على الرسالة"), usage };
    }
    const text = response.content.flatMap((blk) => (blk.type === "text" ? [blk.text] : [])).join("");
    const parsed = Decision.safeParse(safeJson(text));
    if (!parsed.success) return { ...handoffDecision("رد غير صالح من النموذج"), usage };
    return { ...parsed.data, usage };
  }
}

function safeJson(s: string): unknown {
  try { return JSON.parse(s); } catch { return null; }
}

export function handoffDecision(reason: string): AiDecision {
  return {
    reply: "",
    action: "handoff",
    handoff_reason: reason,
    request: { customer_name: "", item: "", preferred_time: "", address: "", notes: "" },
  };
}
