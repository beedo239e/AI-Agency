import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBusinesses, type Business } from "../src/business.js";
import { Store } from "../src/store.js";
import type { AiDecision, AiResponder } from "../src/engine/types.js";

export const businesses = loadBusinesses(join(import.meta.dirname, "..", "businesses"));
export const clinic = (overrides: Partial<Business> = {}): Business => ({ ...businesses.get("dr-sara-dental")!, ...overrides });
export const pharmacy = () => businesses.get("al-shifa-pharmacy")!;
export const freshStore = () => new Store(mkdtempSync(join(tmpdir(), "zr-")));

/** Saturday 2026-12-05 18:00 in Baghdad (UTC+3): the clinic is open. */
export const OPEN = new Date("2026-12-05T15:00:00Z");
/** Friday 2026-12-04 18:00 in Baghdad: the clinic is closed. */
export const CLOSED = new Date("2026-12-04T15:00:00Z");

export const emptyRequest = { customer_name: "", item: "", preferred_time: "", address: "", notes: "" };

export class FakeAi implements AiResponder {
  calls = 0;
  constructor(private readonly next: Partial<AiDecision> | (() => never)) {}
  async decide(): Promise<AiDecision> {
    this.calls++;
    if (typeof this.next === "function") return this.next();
    return { reply: "تمام", action: "none", handoff_reason: "", request: emptyRequest, ...this.next };
  }
}
