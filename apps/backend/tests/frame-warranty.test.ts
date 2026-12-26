import {
  DEFAULT_FRAME_WARRANTY,
  discountBase,
  expiresOn,
  fillWarrantyText,
  formatWarrantyDate,
  normalizeWarrantySetting,
  storedWarranty,
  storedWarrantyOf,
  taxableNetCents,
  warrantyFor,
  warrantySettingDenied,
  warrantyText,
  WARRANTY_TEXT_MAX,
} from "../src/lib/frame-warranty";

/**
 * F24 · the paid frame warranty — the pure rules (lib/frame-warranty.ts). The quote and the books are in
 * frame-warranty-quote.test.ts and frame-warranty-books.test.ts.
 */

describe("the setting", () => {
  it("null / garbage = the defaults: on, $30, 12 months, no tax, both texts", () => {
    for (const raw of [null, undefined, "x", 7, [], {}]) {
      expect(normalizeWarrantySetting(raw)).toEqual(DEFAULT_FRAME_WARRANTY);
    }
    expect(DEFAULT_FRAME_WARRANTY).toMatchObject({ enabled: true, price_cents: 3000, months: 12, taxable: false });
    expect(DEFAULT_FRAME_WARRANTY.text.es).toContain("{months}");
    expect(DEFAULT_FRAME_WARRANTY.text.en).toContain("{expires}");
  });

  it("keeps what is valid and falls back field by field on what is not", () => {
    const s = normalizeWarrantySetting({ enabled: false, price_cents: 4500, months: 24, taxable: true, text: { es: "Hola {months}", en: "" } });
    expect(s).toMatchObject({ enabled: false, price_cents: 4500, months: 24, taxable: true });
    expect(s.text.es).toBe("Hola {months}");
    expect(s.text.en).toBe(DEFAULT_FRAME_WARRANTY.text.en);
  });

  it("price 0 is valid (a free warranty); a price or months out of range is not", () => {
    expect(normalizeWarrantySetting({ price_cents: 0 }).price_cents).toBe(0);
    expect(normalizeWarrantySetting({ price_cents: 100000 }).price_cents).toBe(100000);
    expect(normalizeWarrantySetting({ price_cents: 100001 }).price_cents).toBe(3000);
    expect(normalizeWarrantySetting({ price_cents: -1 }).price_cents).toBe(3000);
    expect(normalizeWarrantySetting({ price_cents: 30.5 }).price_cents).toBe(3000);
    expect(normalizeWarrantySetting({ months: 0 }).months).toBe(12);
    expect(normalizeWarrantySetting({ months: 61 }).months).toBe(12);
    expect(normalizeWarrantySetting({ months: 60 }).months).toBe(60);
    expect(normalizeWarrantySetting({ months: 1 }).months).toBe(1);
  });

  it("a text over the limit is not stored", () => {
    expect(normalizeWarrantySetting({ text: { es: "x".repeat(WARRANTY_TEXT_MAX + 1) } }).text.es).toBe(DEFAULT_FRAME_WARRANTY.text.es);
    expect(normalizeWarrantySetting({ text: { es: "x".repeat(WARRANTY_TEXT_MAX) } }).text.es).toHaveLength(WARRANTY_TEXT_MAX);
  });

  it("the owner's edit is refused with bad_frame_warranty, and only what is sent is checked", () => {
    expect(warrantySettingDenied({})).toBeNull();
    expect(warrantySettingDenied({ enabled: false })).toBeNull();
    expect(warrantySettingDenied({ price_cents: 0, months: 1, taxable: true, text: { es: "a", en: "b" } })).toBeNull();
    for (const bad of [null, "x", [], { enabled: "yes" }, { taxable: 1 }, { price_cents: 100001 }, { price_cents: -5 }, { price_cents: 1.5 }, { months: 0 }, { months: 61 }, { months: 1.5 }, { text: "x" }, { text: { es: "" } }, { text: { en: "x".repeat(WARRANTY_TEXT_MAX + 1) } }]) {
      expect(warrantySettingDenied(bad)).toBe("bad_frame_warranty");
    }
  });
});

describe("warrantyFor: who may carry one and what it costs", () => {
  const on = DEFAULT_FRAME_WARRANTY;
  it("not asked for → none, whatever the line", () => {
    expect(warrantyFor({ kind: "own_frame", wants: false }, on, 0.0825)).toEqual({ ok: true, warranty: null });
    expect(warrantyFor({ kind: "frame", wants: false }, { ...on, enabled: false }, 0)).toEqual({ ok: true, warranty: null });
  });

  it("a catalog frame and a store frame get it: $30 for 12 months, no tax by default", () => {
    for (const kind of ["frame", "store_frame"] as const) {
      expect(warrantyFor({ kind, wants: true }, on, 0.0825)).toEqual({ ok: true, warranty: { months: 12, price_cents: 3000, tax_cents: 0 } });
    }
  });

  it("the customer's own frame and a case cannot carry one: warranty_not_allowed (before the switch)", () => {
    expect(warrantyFor({ kind: "own_frame", wants: true }, on, 0)).toEqual({ ok: false, reason: "warranty_not_allowed" });
    expect(warrantyFor({ kind: "frame", wants: true, isCase: true }, on, 0)).toEqual({ ok: false, reason: "warranty_not_allowed" });
    expect(warrantyFor({ kind: "own_frame", wants: true }, { ...on, enabled: false }, 0)).toEqual({ ok: false, reason: "warranty_not_allowed" });
  });

  it("the switch off: warranty_disabled", () => {
    expect(warrantyFor({ kind: "frame", wants: true }, { ...on, enabled: false }, 0)).toEqual({ ok: false, reason: "warranty_disabled" });
  });

  it("tax only when the setting says taxable AND the store has a rate; rounded once, to the cent", () => {
    const taxable = { ...on, taxable: true };
    expect(warrantyFor({ kind: "frame", wants: true }, taxable, 0.0825)).toEqual({ ok: true, warranty: { months: 12, price_cents: 3000, tax_cents: 248 } });
    expect(warrantyFor({ kind: "frame", wants: true }, taxable, 0)).toEqual({ ok: true, warranty: { months: 12, price_cents: 3000, tax_cents: 0 } });
    expect(warrantyFor({ kind: "frame", wants: true }, taxable, Number.NaN)).toMatchObject({ ok: true, warranty: { tax_cents: 0 } });
    expect(warrantyFor({ kind: "frame", wants: true }, on, 0.0825)).toMatchObject({ warranty: { tax_cents: 0 } });
  });

  it("price 0: the warranty exists, at no charge and no tax", () => {
    expect(warrantyFor({ kind: "frame", wants: true }, { ...on, price_cents: 0, taxable: true }, 0.0825)).toEqual({ ok: true, warranty: { months: 12, price_cents: 0, tax_cents: 0 } });
  });
});

describe("expiresOn: the same day N months later, the end of the month when that day does not exist", () => {
  it.each([
    ["2026-12-20", 12, "2027-12-20"],
    ["2026-01-31", 1, "2026-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2028-02-29", 12, "2029-02-28"],
    ["2028-02-29", 48, "2032-02-29"],
    ["2026-03-31", 1, "2026-04-30"],
    ["2026-08-31", 6, "2027-02-28"],
    ["2026-12-31", 2, "2027-02-28"],
    ["2026-11-30", 3, "2027-02-28"],
    ["2026-05-15", 0, "2026-05-15"],
    ["2026-05-15", 60, "2031-05-15"],
    ["2026-01-01", 13, "2027-02-01"],
  ])("%s + %i months = %s", (start, months, want) => {
    expect(expiresOn(start, months)).toBe(want);
  });

  it("an invalid start or months gives null, never a throw", () => {
    for (const [s, m] of [["2026-02-30", 1], ["2026-13-01", 1], ["26-01-01", 1], ["", 1], [null, 1], [undefined, 1], ["2026-01-31", -1], ["2026-01-31", 1.5], ["2026-01-31", "1"]] as const) {
      expect(expiresOn(s, m)).toBeNull();
    }
  });

  it("storedWarranty keeps the quote and adds the two days; null when the day is not a date", () => {
    expect(storedWarranty({ months: 12, price_cents: 3000, tax_cents: 0 }, "2026-12-20")).toEqual({ months: 12, price_cents: 3000, tax_cents: 0, starts_on: "2026-12-20", expires_on: "2027-12-20" });
    expect(storedWarranty(null, "2026-12-20")).toBeNull();
    expect(storedWarranty({ months: 12, price_cents: 3000, tax_cents: 0 }, "nope")).toBeNull();
  });

  it("storedWarrantyOf reads back only a whole warranty", () => {
    const w = { months: 12, price_cents: 3000, tax_cents: 0, starts_on: "2026-12-20", expires_on: "2027-12-20" };
    expect(storedWarrantyOf(w)).toEqual(w);
    expect(storedWarrantyOf({ ...w, tax_cents: undefined })).toEqual(w);
    for (const bad of [null, undefined, "x", {}, { ...w, months: 0 }, { ...w, price_cents: -1 }, { ...w, price_cents: 30.5 }, { ...w, expires_on: "27-12-20" }, { ...w, starts_on: undefined }]) {
      expect(storedWarrantyOf(bad)).toBeNull();
    }
  });
});

describe("the small print", () => {
  const v = { months: 12, price_cents: 3000, expires_on: "2027-12-20" };

  it("fills {months}, {price} and {expires} in each language", () => {
    expect(fillWarrantyText(DEFAULT_FRAME_WARRANTY.text.es, v, "es")).toBe(
      "Garantía de 12 meses sobre la montura, pagada ($30.00). Vigente hasta el 20 dic 2027. Incluye mantenimiento y cambio según las condiciones de la tienda; no cubre pérdida ni daño intencional."
    );
    expect(fillWarrantyText(DEFAULT_FRAME_WARRANTY.text.en, v, "en")).toBe(
      "12-month frame warranty, paid ($30.00). Valid until Dec 20, 2027. Includes maintenance and replacement under the store's terms; loss and intentional damage are not covered."
    );
  });

  it("unknown markers are left as written, a repeated one is filled each time, and it never throws", () => {
    expect(fillWarrantyText("{foo} {months} {months} {Price} {} {", v, "es")).toBe("{foo} 12 12 {Price} {} {");
    expect(fillWarrantyText("", v, "en")).toBe("");
    expect(() => fillWarrantyText(undefined as never, v, "en")).not.toThrow();
    expect(fillWarrantyText("{price}", { ...v, price_cents: 0 }, "en")).toBe("$0.00");
    expect(fillWarrantyText("{price}", { ...v, price_cents: 123456 }, "en")).toBe("$1234.56");
  });

  it("an odd date comes back as it was", () => {
    expect(formatWarrantyDate("soon", "es")).toBe("soon");
    expect(formatWarrantyDate("2027-13-01", "en")).toBe("2027-13-01");
  });

  it("warrantyText: none = null; several lines add the price and print the date once", () => {
    expect(warrantyText(DEFAULT_FRAME_WARRANTY, [])).toBeNull();
    const one = warrantyText(DEFAULT_FRAME_WARRANTY, [v])!;
    expect(one.es).toContain("($30.00)");
    const two = warrantyText(DEFAULT_FRAME_WARRANTY, [v, v])!;
    expect(two.es).toContain("($60.00)");
    expect(two.en).toContain("Dec 20, 2027");
    // if the days ever differ the latest is printed: the text never promises less than was sold
    const mixed = warrantyText(DEFAULT_FRAME_WARRANTY, [v, { ...v, expires_on: "2028-01-05" }])!;
    expect(mixed.en).toContain("Jan 5, 2028");
  });
});

describe("what the discount is measured on", () => {
  it("the quote without the warranty: list and total (its own tax out too)", () => {
    const quote = { list_cents: 25000 + 3000, total_cents: 22500 + 3000 + 248, lines: [{ warranty: { months: 12, price_cents: 3000, tax_cents: 248 } }] };
    expect(discountBase(quote)).toEqual({ list_cents: 25000, total_cents: 22500 });
    expect(discountBase({ list_cents: 100, total_cents: 90, lines: [{ warranty: null }, {}] })).toEqual({ list_cents: 100, total_cents: 90 });
    expect(discountBase({ list_cents: 100, total_cents: 90, lines: undefined as never })).toEqual({ list_cents: 100, total_cents: 90 });
  });
});

describe("taxableNetCents: the sales-tax return", () => {
  it("is what it was without a warranty: net when the line has tax, nothing when it has none", () => {
    expect(taxableNetCents({ total_cents: 10825, tax_cents: 825 })).toBe(10000);
    expect(taxableNetCents({ total_cents: 6000, tax_cents: 0 })).toBe(0);
  });
  it("an untaxed warranty beside a taxed frame is NOT a taxable sale", () => {
    expect(taxableNetCents({ total_cents: 10825 + 3000, tax_cents: 825, warranty_cents: 3000, warranty_tax_cents: 0 })).toBe(10000);
  });
  it("a taxed warranty on lenses (no tax on them) is taxable by itself", () => {
    expect(taxableNetCents({ total_cents: 6000 + 3000 + 248, tax_cents: 248, warranty_cents: 3000, warranty_tax_cents: 248 })).toBe(3000);
  });
  it("a taxed warranty beside a taxed frame: all of it", () => {
    expect(taxableNetCents({ total_cents: 10825 + 3248, tax_cents: 825 + 248, warranty_cents: 3000, warranty_tax_cents: 248 })).toBe(13000);
  });
  it("an untaxed warranty on lenses: nothing taxable", () => {
    expect(taxableNetCents({ total_cents: 9000, tax_cents: 0, warranty_cents: 3000, warranty_tax_cents: 0 })).toBe(0);
  });
});
