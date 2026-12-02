import { describe, expect, it } from "vitest";
import { isOpen } from "../src/business.js";
import { businesses, clinic, CLOSED, OPEN, pharmacy } from "./helpers.js";

describe("business profiles", () => {
  it("loads and validates every sample profile", () => {
    expect([...businesses.keys()].sort()).toEqual(["al-shifa-pharmacy", "dr-sara-dental"]);
  });

  it("computes opening hours in the business timezone", () => {
    expect(isOpen(clinic(), OPEN)).toBe(true);
    expect(isOpen(clinic(), CLOSED)).toBe(false); // Friday = closed
    expect(isOpen(clinic(), new Date("2026-12-05T07:00:00Z"))).toBe(false); // Saturday 10:00, before opening
  });

  it("treats 24:00 as midnight close", () => {
    expect(isOpen(pharmacy(), new Date("2026-12-05T20:30:00Z"))).toBe(true); // 23:30 local
  });

  it("supports overnight ranges", () => {
    const night = clinic({ hours: { ...clinic().hours, sat: "20:00-02:00" } });
    expect(isOpen(night, new Date("2026-12-05T20:00:00Z"))).toBe(true); // Sat 23:00 local
    expect(isOpen(night, new Date("2026-12-05T22:00:00Z"))).toBe(true); // Sun 01:00 local, tail of Saturday's range
    expect(isOpen(night, new Date("2026-12-06T00:00:00Z"))).toBe(false); // Sun 03:00 local
  });
});
