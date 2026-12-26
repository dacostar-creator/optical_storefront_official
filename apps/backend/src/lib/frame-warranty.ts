/**
 * F24 · «Garantía de montura» — the extra the patient may pay (default $30) for 12 months of warranty on the frame. Pure; no I/O.
 *
 * The store's setting is `pos_setting.frame_warranty` (null = the defaults below). A sale line may carry `warranty: true`
 * (only a catalog frame or a store frame off the catalog; never the customer's own frame, never a case). The server prices it:
 *
 *   - The warranty is NOT discounted (neither the seller's % nor a promotion), does not count for the minimum price and does
 *     not change the line's `frame` or `lenses`. The line's `list` = frame + lenses + warranty and its `unit_price` = frame and
 *     lenses after the discount + warranty + tax, so `discount = list − (total − tax)` still holds (lib/pos-data.ts quoteSale).
 *   - Tax only when the setting says `taxable` (same rate as a frame sold alone, `frame_tax_rate`); default 0.
 *   - It is stored on the line (`metadata.warranty`) with the day it starts (the sale's day in the store's zone, a backdated sale
 *     included) and the day it ends (`expiresOn`).
 *
 * Reasons (422): `warranty_not_allowed` (own frame, case), `warranty_disabled` (the store switched it off).
 */

export const WARRANTY_PRICE_MAX_CENTS = 100000;
export const WARRANTY_MONTHS_MIN = 1;
export const WARRANTY_MONTHS_MAX = 60;
export const WARRANTY_TEXT_MAX = 400;
/** The only markers the text may use; anything else between braces is left as written (never an error). */
export const WARRANTY_MARKERS = ["{months}", "{price}", "{expires}"] as const;

export interface FrameWarrantySetting {
  enabled: boolean;
  price_cents: number;
  months: number;
  taxable: boolean;
  text: { es: string; en: string };
}

export const DEFAULT_WARRANTY_TEXT = {
  es: "Garantía de {months} meses sobre la montura, pagada ({price}). Vigente hasta el {expires}. Incluye mantenimiento y cambio según las condiciones de la tienda; no cubre pérdida ni daño intencional.",
  en: "{months}-month frame warranty, paid ({price}). Valid until {expires}. Includes maintenance and replacement under the store's terms; loss and intentional damage are not covered.",
} as const;

export const DEFAULT_FRAME_WARRANTY: FrameWarrantySetting = {
  enabled: true,
  price_cents: 3000,
  months: 12,
  taxable: false,
  text: { es: DEFAULT_WARRANTY_TEXT.es, en: DEFAULT_WARRANTY_TEXT.en },
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const intIn = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const textOf = (v: unknown, fallback: string): string => (typeof v === "string" && v.trim() && v.length <= WARRANTY_TEXT_MAX ? v : fallback);

/** The setting as stored (or absent) → a clean one. Every field that is missing or out of range falls back to its default. */
export function normalizeWarrantySetting(raw: unknown): FrameWarrantySetting {
  const r = obj(raw);
  const t = obj(r.text);
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : DEFAULT_FRAME_WARRANTY.enabled,
    price_cents: intIn(r.price_cents, 0, WARRANTY_PRICE_MAX_CENTS) ?? DEFAULT_FRAME_WARRANTY.price_cents,
    months: intIn(r.months, WARRANTY_MONTHS_MIN, WARRANTY_MONTHS_MAX) ?? DEFAULT_FRAME_WARRANTY.months,
    taxable: typeof r.taxable === "boolean" ? r.taxable : DEFAULT_FRAME_WARRANTY.taxable,
    text: { es: textOf(t.es, DEFAULT_FRAME_WARRANTY.text.es), en: textOf(t.en, DEFAULT_FRAME_WARRANTY.text.en) },
  };
}

/** The owner's edit of the setting: the reason it is refused (`bad_frame_warranty`), or null. Only what is sent is checked. */
export function warrantySettingDenied(raw: unknown): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "bad_frame_warranty";
  const r = raw as Record<string, unknown>;
  if (r.enabled !== undefined && typeof r.enabled !== "boolean") return "bad_frame_warranty";
  if (r.taxable !== undefined && typeof r.taxable !== "boolean") return "bad_frame_warranty";
  if (r.price_cents !== undefined && intIn(r.price_cents, 0, WARRANTY_PRICE_MAX_CENTS) === null) return "bad_frame_warranty";
  if (r.months !== undefined && intIn(r.months, WARRANTY_MONTHS_MIN, WARRANTY_MONTHS_MAX) === null) return "bad_frame_warranty";
  if (r.text !== undefined) {
    if (!r.text || typeof r.text !== "object" || Array.isArray(r.text)) return "bad_frame_warranty";
    for (const k of ["es", "en"] as const) {
      const v = (r.text as Record<string, unknown>)[k];
      if (v !== undefined && (typeof v !== "string" || !v.trim() || v.length > WARRANTY_TEXT_MAX)) return "bad_frame_warranty";
    }
  }
  return null;
}

/** What a priced warranty is on a quoted line (cents). */
export interface QuotedWarranty {
  months: number;
  price_cents: number;
  tax_cents: number;
}

/** What is stored on the order line (`metadata.warranty`). */
export interface StoredWarranty extends QuotedWarranty {
  starts_on: string;
  expires_on: string;
}

export type WarrantyVerdict = { ok: true; warranty: QuotedWarranty | null } | { ok: false; reason: "warranty_not_allowed" | "warranty_disabled" };

/**
 * The warranty of one line. `line.wants` = the till asked for it; `kind` and `isCase` say whether the line can carry one.
 * Not asked → `null`. Asked on a line that cannot (own frame, case) → `warranty_not_allowed`; asked with the switch off →
 * `warranty_disabled`. `taxRate` is the store's `frame_tax_rate` (a fraction, 0.0825); the tax is rounded to the cent like the
 * frame's (price × rate, once), and is 0 unless the setting says `taxable`.
 */
export function warrantyFor(line: { kind: "frame" | "own_frame" | "store_frame"; wants: boolean; isCase?: boolean }, setting: FrameWarrantySetting, taxRate: number): WarrantyVerdict {
  if (!line.wants) return { ok: true, warranty: null };
  if (line.kind === "own_frame" || line.isCase) return { ok: false, reason: "warranty_not_allowed" };
  if (!setting.enabled) return { ok: false, reason: "warranty_disabled" };
  const rate = Number.isFinite(taxRate) && taxRate > 0 ? taxRate : 0;
  const tax = setting.taxable && rate > 0 ? Math.round((setting.price_cents / 100) * rate * 100) : 0;
  return { ok: true, warranty: { months: setting.months, price_cents: setting.price_cents, tax_cents: tax } };
}

/**
 * The day `months` calendar months after `startYmd` (`YYYY-MM-DD`); the last day of the month when that day does not exist
 * (31 Jan + 1 month = 28 Feb, or 29 Feb in a leap year; 29 Feb + 12 months = 28 Feb). Null for a start that is not a real
 * date or for months that are not a whole number ≥ 0.
 */
export function expiresOn(startYmd: unknown, months: unknown): string | null {
  if (typeof startYmd !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startYmd.trim());
  if (!m || typeof months !== "number" || !Number.isInteger(months) || months < 0) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  const total = y * 12 + (mo - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  const pad = (n: number, w: number) => String(n).padStart(w, "0");
  return `${pad(ty, 4)}-${pad(tm, 2)}-${pad(Math.min(d, last), 2)}`;
}

/** The warranty as stored on the line, from the quote and the sale's day. Null when the dates cannot be worked out. */
export function storedWarranty(w: QuotedWarranty | null, startsOn: string): StoredWarranty | null {
  if (!w) return null;
  const end = expiresOn(startsOn, w.months);
  return end ? { ...w, starts_on: startsOn, expires_on: end } : null;
}

const MONTHS = {
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
} as const;

/** `2027-12-20` → «20 dic 2027» / “Dec 20, 2027”; anything else comes back as it was. */
export function formatWarrantyDate(ymd: string, lang: "es" | "en"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return ymd;
  const name = MONTHS[lang][Number(m[2]) - 1];
  return lang === "es" ? `${Number(m[3])} ${name} ${m[1]}` : `${name} ${Number(m[3])}, ${m[1]}`;
}

export const formatWarrantyPrice = (cents: number): string => `$${(Math.round(cents) / 100).toFixed(2)}`;

/** Fills `{months}`, `{price}` and `{expires}`; any other `{…}` stays as written, and nothing here can throw. */
export function fillWarrantyText(template: string, v: { months: number; price_cents: number; expires_on: string }, lang: "es" | "en"): string {
  const values: Record<string, string> = { months: String(v.months), price: formatWarrantyPrice(v.price_cents), expires: formatWarrantyDate(v.expires_on, lang) };
  return String(template ?? "").replace(/\{(months|price|expires)\}/g, (_all, key: string) => values[key]);
}

/**
 * The small print of the ticket, both languages, or null when no line has a warranty. With several lines `{price}` is the sum
 * and `{expires}` the date (all of one sale end the same day: they start the same day and last the same months; if they ever
 * differ the latest one is printed, so the text never promises less than was sold).
 */
export function warrantyText(setting: FrameWarrantySetting, lines: ReadonlyArray<{ months: number; price_cents: number; expires_on: string }>): { es: string; en: string } | null {
  if (!lines.length) return null;
  const v = {
    months: Math.max(...lines.map((l) => l.months)),
    price_cents: lines.reduce((s, l) => s + l.price_cents, 0),
    expires_on: lines.map((l) => l.expires_on).sort().at(-1) as string,
  };
  return { es: fillWarrantyText(setting.text.es, v, "es"), en: fillWarrantyText(setting.text.en, v, "en") };
}

/**
 * The warranty money of a line in the books. `total` and `tax` are the line's (cents); `warranty` and `warrantyTax` are its
 * warranty part. A line is «taxable» (sales-tax return) for the goods when it carries tax that is not the warranty's, and for
 * the warranty when that carries tax of its own. Returns the net (total − tax) of the line that was taxed.
 */
export function taxableNetCents(l: { total_cents: number; tax_cents: number; warranty_cents?: number; warranty_tax_cents?: number }): number {
  const w = Math.max(0, l.warranty_cents ?? 0);
  const wTax = Math.max(0, l.warranty_tax_cents ?? 0);
  const goodsNet = l.total_cents - l.tax_cents - w;
  const goodsTax = l.tax_cents - wTax;
  return (goodsTax > 0 ? goodsNet : 0) + (wTax > 0 ? w : 0);
}

/**
 * What a discount (and its approval, and a promotion's minimum) is measured on: the quote WITHOUT the frame warranty — the list
 * and the total (the warranty's own tax out too) of frame + lenses. A 10 % discount stays 10 % of this. Pure.
 */
export function discountBase(quote: { list_cents: number; total_cents: number; lines: ReadonlyArray<{ warranty?: QuotedWarranty | null }> }): { list_cents: number; total_cents: number } {
  const price = (quote.lines ?? []).reduce((s, l) => s + (l.warranty?.price_cents ?? 0), 0);
  const tax = (quote.lines ?? []).reduce((s, l) => s + (l.warranty?.tax_cents ?? 0), 0);
  return { list_cents: quote.list_cents - price, total_cents: quote.total_cents - price - tax };
}

/** `metadata.warranty` of an order line as stored (C2), or null when it is absent or not a whole warranty. Pure. */
export function storedWarrantyOf(raw: unknown): StoredWarranty | null {
  if (!raw || typeof raw !== "object") return null;
  const w = raw as Record<string, unknown>;
  const months = Number(w.months);
  const price = Number(w.price_cents);
  const tax = w.tax_cents === undefined || w.tax_cents === null ? 0 : Number(w.tax_cents);
  const ymd = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const starts = ymd(w.starts_on);
  const ends = ymd(w.expires_on);
  if (!Number.isInteger(months) || months < 1 || !Number.isInteger(price) || price < 0 || !Number.isInteger(tax) || tax < 0 || !starts || !ends) return null;
  return { months, price_cents: price, tax_cents: tax, starts_on: starts, expires_on: ends };
}
