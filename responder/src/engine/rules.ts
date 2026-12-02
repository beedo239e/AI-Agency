import { type Business, hoursText, isOpen } from "../business.js";
import type { Conversation } from "../store.js";
import { copy, GREETINGS, HUMAN_KEYWORDS } from "./copy.js";
import type { Reply } from "./types.js";

export const MENU_BUTTONS = [
  { id: "menu_book", title: copy.buttons.book },
  { id: "menu_info", title: copy.buttons.info },
  { id: "menu_human", title: copy.buttons.human },
];

const normalize = (s: string) =>
  s.trim().toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ");

export const wantsHuman = (text: string) => HUMAN_KEYWORDS.some((k) => normalize(text).includes(normalize(k)));
export const isGreetingOnly = (text: string) => GREETINGS.some((g) => normalize(text) === normalize(g) || (normalize(text).startsWith(normalize(g) + " ") && normalize(text).split(" ").length <= 4));

export function servicesText(b: Business): string {
  const lines = [...b.services, ...b.products].map((s) => `• ${s.name}${s.price ? `: ${s.price}` : ""}${s.notes ? ` (${s.notes})` : ""}`);
  return `*${b.name}*\n${lines.join("\n")}\n\n🕒 *الدوام*\n${hoursText(b)}\n\n📍 ${b.location.address}${b.location.maps_url ? `\n${b.location.maps_url}` : ""}`;
}

export type RuleOutcome =
  | { kind: "reply"; replies: Reply[] }
  | { kind: "handoff"; reason: string; replies: Reply[] }
  | { kind: "pass" }; // let the AI handle it

/**
 * Deterministic layer, evaluated before the AI. Cheap, instant and predictable.
 * `buttonId` is set when the customer tapped one of our reply buttons.
 */
export function applyRules(b: Business, conv: Conversation, text: string, buttonId: string | undefined, now: Date): RuleOutcome {
  const handoffText = isOpen(b, now) ? copy.handoff : copy.handoffClosed;

  if (buttonId === "menu_human" || wantsHuman(text)) {
    return { kind: "handoff", reason: "طلب الزبون التحدث مع موظف", replies: [{ text: handoffText }] };
  }
  if (buttonId === "menu_info") return { kind: "reply", replies: [{ text: servicesText(b) }] };
  if (buttonId === "menu_book") return { kind: "reply", replies: [{ text: copy.bookPrompt }] };

  const isFirstContact = conv.messages.filter((m) => m.from === "customer").length <= 1;
  if (isFirstContact && isGreetingOnly(text)) {
    return { kind: "reply", replies: [{ text: copy.welcome(b.name), buttons: MENU_BUTTONS }] };
  }
  return { kind: "pass" };
}
