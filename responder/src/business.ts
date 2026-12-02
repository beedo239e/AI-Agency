import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const Day = z.union([z.literal("closed"), z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/, "use HH:MM-HH:MM")]);
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
type DayKey = (typeof DAYS)[number];

const Item = z.object({
  name: z.string(),
  price: z.string().optional(),
  duration_min: z.number().int().positive().optional(),
  notes: z.string().optional(),
});

export const BusinessSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  type: z.enum(["clinic", "pharmacy", "restaurant", "shop", "realestate", "education", "beauty", "other"]),
  whatsapp_phone_number_id: z.string().default(""),
  staff_numbers: z.array(z.string().regex(/^\d{8,15}$/)).default([]),
  timezone: z.string().default("Asia/Baghdad"),
  hours: z.object(Object.fromEntries(DAYS.map((d) => [d, Day])) as Record<DayKey, typeof Day>),
  location: z.object({ address: z.string(), maps_url: z.string().url().optional() }),
  services: z.array(Item).default([]),
  products: z.array(Item).default([]),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
  policies: z.array(z.string()).default([]),
  handoff_topics: z.array(z.string()).default([]),
  tone: z.string().default("ودود ومحترم، لهجة عراقية بسيطة، جمل قصيرة."),
});

export type Business = z.infer<typeof BusinessSchema>;

export function loadBusinesses(dir: string): Map<string, Business> {
  const out = new Map<string, Business>();
  for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
    const parsed = BusinessSchema.safeParse(parse(readFileSync(join(dir, file), "utf8")));
    if (!parsed.success) throw new Error(`Invalid business profile ${file}: ${parsed.error.message}`);
    if (out.has(parsed.data.id)) throw new Error(`Duplicate business id ${parsed.data.id}`);
    out.set(parsed.data.id, parsed.data);
  }
  return out;
}

/** Local weekday + minutes-since-midnight in the business timezone. */
export function localTime(tz: string, now: Date = new Date()): { day: DayKey; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = get("weekday").toLowerCase().slice(0, 3) as DayKey;
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMinutes = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** [open, close] in minutes, or null when closed. "24:00" closes at midnight. */
function rangeOf(b: Business, day: DayKey): [number, number] | null {
  const r = b.hours[day];
  if (!r || r === "closed") return null;
  const [open = "", close = ""] = r.split("-");
  return [toMinutes(open), toMinutes(close)];
}

export function isOpen(b: Business, now: Date = new Date()): boolean {
  const { day, minutes } = localTime(b.timezone, now);
  const today = rangeOf(b, day);
  if (today) {
    const [open, close] = today;
    if (close > open ? minutes >= open && minutes < close : minutes >= open) return true;
  }
  // An overnight range from yesterday (e.g. "20:00-02:00") still covers the early hours of today.
  const yesterday = rangeOf(b, DAYS[(DAYS.indexOf(day) + 6) % 7]!);
  return !!yesterday && yesterday[1] <= yesterday[0] && minutes < yesterday[1];
}

const DAY_AR: Record<DayKey, string> = { sat: "السبت", sun: "الأحد", mon: "الاثنين", tue: "الثلاثاء", wed: "الأربعاء", thu: "الخميس", fri: "الجمعة" };
const ORDER: DayKey[] = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"];

export function hoursText(b: Business): string {
  // "من 09:00 إلى 22:00" reads correctly in right-to-left text, unlike "09:00-22:00".
  const ltr = (t: string) => `\u2066${t}\u2069`; // isolate digits so RTL never reorders them
  return ORDER.map((d) => {
    const r = b.hours[d];
    if (r === "closed") return `${DAY_AR[d]}: عطلة`;
    const [open = "", close = ""] = r.split("-");
    return `${DAY_AR[d]}: من ${ltr(open)} إلى ${ltr(close === "24:00" ? "12:00 منتصف الليل" : close)}`;
  }).join("\n");
}
