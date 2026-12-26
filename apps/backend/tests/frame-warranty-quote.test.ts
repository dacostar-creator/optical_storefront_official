/**
 * F24 · the paid frame warranty at the till (contract C2): cleanLines, the quote and what a discount / an approval / a promotion
 * are measured on. The data layer is stubbed like pos-lens-rules.test.ts.
 */
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { computeLensBreakdown } from "../src/lib/lens-quote";
import { cleanLines, type PosLine } from "../src/lib/pos";
import { PosError, quoteSale } from "../src/lib/pos-data";
import { DEFAULT_FRAME_WARRANTY, discountBase } from "../src/lib/frame-warranty";
import { getPosSettings } from "../src/lib/pos-settings";
import { resolveStoreSettings } from "../src/lib/store-settings";
import { loadProductMetadata } from "../src/lib/frame-specs";
import { openRules, productPrices } from "../src/lib/store-pricing-data";

jest.mock("../src/lib/lens-quote", () => {
  const actual = jest.requireActual("../src/lib/lens-quote");
  return { ...actual, computeLensBreakdown: jest.fn() };
});
jest.mock("../src/lib/store-pricing-data", () => ({ openRules: jest.fn(async () => []), productPrices: jest.fn(async () => []) }));
jest.mock("../src/lib/store-settings", () => ({ resolveStoreSettings: jest.fn(async () => ({ frame_tax_rate: 0 })) }));
jest.mock("../src/lib/pos-settings", () => ({ getPosSettings: jest.fn() }));
jest.mock("../src/lib/frame-specs", () => ({
  loadProductMetadata: jest.fn(async () => new Map()),
  frameBrand: jest.fn(() => null),
  posFrameSpecs: jest.fn(() => ({})),
}));
jest.mock("../src/lib/store-assortment-data", () => ({ listAssortmentRules: jest.fn(async () => []), effectiveAssortmentRules: jest.fn(async () => []) }));

const breakdown = computeLensBreakdown as jest.MockedFunction<typeof computeLensBreakdown>;
const settingsOf = (over: Record<string, unknown> = {}) => ({ frame_warranty: { ...DEFAULT_FRAME_WARRANTY, ...over } });

function container(variants: unknown[] = []) {
  const registry: Record<string, unknown> = {
    [ContainerRegistrationKeys.PG_CONNECTION]: {},
    [ContainerRegistrationKeys.QUERY]: { graph: jest.fn(async () => ({ data: variants })) },
    [ContainerRegistrationKeys.LOGGER]: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  };
  return { resolve: (key: string) => registry[key] } as never;
}

const lens = (cents: number) => ({ lens_base_cents: cents, photo_cents: 0, ar_cents: 0, total_cents: cents, category: cents ? "sv" : null, requires_add: false, finish: "stock" as const, cost_cents: null });

/** A store frame off the catalog: $80 frame, SV lenses $60 (or frame only). */
const storeLine = (over: Partial<PosLine> = {}, design = "sv"): PosLine => ({
  kind: "store_frame",
  variant_id: null,
  selection: { design_code: design, material_code: design === "frame-only" ? null : "cr39", photo_code: null, ar_code: null, finish: null },
  description: "Ray-Ban",
  photo: null,
  own_frame: null,
  frame_price_cents: 8000,
  frame_cost_cents: null,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  breakdown.mockResolvedValue(lens(6000) as never);
  (getPosSettings as jest.Mock).mockResolvedValue(settingsOf());
  (resolveStoreSettings as jest.Mock).mockResolvedValue({ frame_tax_rate: 0 });
  (openRules as jest.Mock).mockResolvedValue([]);
});

describe("cleanLines: the flag", () => {
  const raw = (over: Record<string, unknown>) => [{ kind: "store_frame", selection: { design_code: "sv", material_code: "cr39" }, store_frame: { brand: "Ray-Ban", price: 80 }, ...over }];

  it("a store frame or a catalog frame keeps warranty: true; absent or false adds nothing", () => {
    expect((cleanLines(raw({ warranty: true })) as { lines: PosLine[] }).lines[0].warranty).toBe(true);
    expect((cleanLines(raw({ warranty: false })) as { lines: PosLine[] }).lines[0].warranty).toBeUndefined();
    expect((cleanLines(raw({})) as { lines: PosLine[] }).lines[0].warranty).toBeUndefined();
    const cat = cleanLines([{ kind: "frame", variant_id: "var_1", selection: { design_code: "sv", material_code: "cr39" }, warranty: true }]) as { lines: PosLine[] };
    expect(cat.lines[0].warranty).toBe(true);
  });

  it("the customer's own frame: warranty_not_allowed", () => {
    expect(cleanLines(raw({ kind: "own_frame", warranty: true }))).toEqual({ reason: "warranty_not_allowed" });
    expect(cleanLines(raw({ kind: "own_frame", warranty: false }))).not.toEqual({ reason: "warranty_not_allowed" });
  });

  it("anything but a boolean is a bad line", () => {
    for (const v of ["true", 1, {}, []]) expect(cleanLines(raw({ warranty: v }))).toEqual({ reason: "bad_line" });
  });
});

describe("quoteSale: the warranty is a flat extra on top of frame + lenses", () => {
  it("list = frame + lenses + warranty; unit_price = discounted frame + lenses + warranty; frame and lenses untouched", async () => {
    const q = await quoteSale(container(), "est_1", [storeLine({ warranty: true })], 10);
    const l = q.lines[0];
    expect(l.warranty).toEqual({ months: 12, price_cents: 3000, tax_cents: 0 });
    expect(l.list).toBe(170); // 80 + 60 + 30
    expect(l.frame).toBe(72); // 80 − 10 %
    expect(l.lenses).toBe(54); // 60 − 10 %
    expect(l.unit_price).toBe(156); // 72 + 54 + 30
    expect(l.tax_amount).toBe(0);
    expect(q.warranty_cents).toBe(3000);
    expect(q.list_cents).toBe(17000);
    expect(q.total_cents).toBe(15600);
    expect(q.total).toBe(156);
  });

  it("discount_cents = list − (total − tax) still holds, and is the same discount as without the warranty", async () => {
    const without = await quoteSale(container(), "est_1", [storeLine()], 10);
    const withW = await quoteSale(container(), "est_1", [storeLine({ warranty: true })], 10);
    expect(withW.discount_cents).toBe(withW.list_cents - (withW.total_cents - withW.tax_cents));
    expect(withW.discount_cents).toBe(1400);
    expect(withW.discount_cents).toBe(without.discount_cents); // 10 % of 140, not of 170
    expect(withW.lines[0].frame).toBe(without.lines[0].frame);
    expect(withW.lines[0].lenses).toBe(without.lines[0].lenses);
    expect(withW.total_cents - without.total_cents).toBe(3000);
    expect(withW.list_cents - without.list_cents).toBe(3000);
    // the base a discount is measured on is the quote without the warranty: the 10 % is still 10 %
    const base = discountBase(withW);
    expect(base).toEqual({ list_cents: without.list_cents, total_cents: without.total_cents });
    expect(Math.round((withW.discount_cents / base.list_cents) * 100)).toBe(10);
  });

  it("not asked for: no warranty, nothing changes, and the setting is not even read", async () => {
    const q = await quoteSale(container(), "est_1", [storeLine()], 0);
    expect(q.lines[0].warranty).toBeNull();
    expect(q.warranty_cents).toBe(0);
    expect(q.total_cents).toBe(14000);
    expect(getPosSettings).not.toHaveBeenCalled();
  });

  it("the setting's price and months are what is quoted; price 0 is a warranty at no charge", async () => {
    (getPosSettings as jest.Mock).mockResolvedValue(settingsOf({ price_cents: 4500, months: 24 }));
    const q = await quoteSale(container(), "est_1", [storeLine({ warranty: true })]);
    expect(q.lines[0].warranty).toEqual({ months: 24, price_cents: 4500, tax_cents: 0 });
    expect(q.total_cents).toBe(14000 + 4500);
    (getPosSettings as jest.Mock).mockResolvedValue(settingsOf({ price_cents: 0 }));
    const free = await quoteSale(container(), "est_1", [storeLine({ warranty: true })]);
    expect(free.lines[0].warranty).toEqual({ months: 12, price_cents: 0, tax_cents: 0 });
    expect(free.warranty_cents).toBe(0);
    expect(free.total_cents).toBe(14000);
  });

  it("with the switch off: 422 warranty_disabled", async () => {
    (getPosSettings as jest.Mock).mockResolvedValue(settingsOf({ enabled: false }));
    const attempt = quoteSale(container(), "est_1", [storeLine({ warranty: true })]);
    await expect(attempt).rejects.toBeInstanceOf(PosError);
    await expect(attempt).rejects.toMatchObject({ reason: "warranty_disabled", status: 422 });
  });

  it("the customer's own frame (even if cleanLines was skipped): 422 warranty_not_allowed", async () => {
    const own: PosLine = { ...storeLine({ warranty: true }), kind: "own_frame", frame_price_cents: null };
    await expect(quoteSale(container(), "est_1", [own])).rejects.toMatchObject({ reason: "warranty_not_allowed", status: 422 });
  });

  it("a case: 422 warranty_not_allowed; a catalog frame: priced like a store frame", async () => {
    const variant = (product: string) => [{ id: "var_1", title: "Negro", sku: "SKU1", product: { id: product, title: "Modelo", status: "published" } }];
    (productPrices as jest.Mock).mockResolvedValue([{ product_id: "prod_1", price: 100 }]);
    (loadProductMetadata as jest.Mock).mockResolvedValue(new Map([["prod_1", { kind: "case" }]]));
    const catalog: PosLine = { kind: "frame", variant_id: "var_1", selection: { design_code: "frame-only", material_code: null, photo_code: null, ar_code: null, finish: null }, description: null, photo: null, own_frame: null, warranty: true };
    breakdown.mockResolvedValue(lens(0) as never);
    await expect(quoteSale(container(variant("prod_1")), "est_1", [catalog])).rejects.toMatchObject({ reason: "warranty_not_allowed" });
    (loadProductMetadata as jest.Mock).mockResolvedValue(new Map([["prod_1", {}]]));
    const q = await quoteSale(container(variant("prod_1")), "est_1", [catalog], 10);
    expect(q.lines[0]).toMatchObject({ list: 130, frame: 90, lenses: 0, unit_price: 120, warranty: { price_cents: 3000 } });
    expect(q.discount_cents).toBe(1000);
  });
});

describe("quoteSale: tax on the warranty only when the store says so", () => {
  beforeEach(() => (resolveStoreSettings as jest.Mock).mockResolvedValue({ frame_tax_rate: 0.0825 }));

  it("default: untaxed. A frame sold alone still pays its own tax, the warranty none", async () => {
    breakdown.mockResolvedValue(lens(0) as never);
    const q = await quoteSale(container(), "est_1", [storeLine({ warranty: true }, "frame-only")]);
    const l = q.lines[0];
    expect(l.tax_amount).toBe(6.6); // 8.25 % of the $80 frame, not of the warranty
    expect(l.warranty).toEqual({ months: 12, price_cents: 3000, tax_cents: 0 });
    expect(l.unit_price).toBe(116.6);
    expect(q.tax_cents).toBe(660);
    expect(q.discount_cents).toBe(0);
  });

  it("taxable: the warranty's tax (same rate, rounded once) is in warranty.tax_cents and in the line's tax_amount", async () => {
    (getPosSettings as jest.Mock).mockResolvedValue(settingsOf({ taxable: true }));
    breakdown.mockResolvedValue(lens(0) as never);
    const q = await quoteSale(container(), "est_1", [storeLine({ warranty: true }, "frame-only")], 10);
    const l = q.lines[0];
    expect(l.warranty).toEqual({ months: 12, price_cents: 3000, tax_cents: 248 });
    expect(l.tax_amount).toBe(8.42); // 8.25 % of the discounted $72 frame (5.94) + the warranty's 2.48
    expect(Math.round(l.unit_price * 100)).toBe(7200 + 842 + 3000);
    expect(q.tax_cents).toBe(Math.round(l.tax_amount * 100));
    expect(q.discount_cents).toBe(q.list_cents - (q.total_cents - q.tax_cents));
    expect(q.discount_cents).toBe(800); // 10 % of the $80 frame only
    expect(q.warranty_cents).toBe(3000); // without tax
  });

  it("lenses (no tax on them) with a taxable warranty: the tax is the warranty's alone", async () => {
    (getPosSettings as jest.Mock).mockResolvedValue(settingsOf({ taxable: true }));
    const q = await quoteSale(container(), "est_1", [storeLine({ warranty: true })]);
    expect(q.lines[0].tax_amount).toBe(2.48);
    expect(q.tax_cents).toBe(248);
    expect(q.total_cents).toBe(14000 + 3000 + 248);
    expect(q.discount_cents).toBe(0);
    expect(discountBase(q)).toEqual({ list_cents: 14000, total_cents: 14000 });
  });
});

describe("quoteSale: the minimum price does not see the warranty", () => {
  const floor = (pct: number) => [{ establishment_id: null, scope: "all", target: null, mode: "min", value: pct, valid_from: new Date(0), valid_to: null }];

  it("a 10 % discount against a 90 % floor is exactly at the floor with or without the warranty; 11 % is below it in both", async () => {
    (openRules as jest.Mock).mockResolvedValue(floor(90));
    for (const warranty of [false, true]) {
      const line = storeLine(warranty ? { warranty: true } : {});
      expect((await quoteSale(container(), "est_1", [line], 10)).below_minimum).toBe(false);
      expect((await quoteSale(container(), "est_1", [line], 11)).below_minimum).toBe(true);
    }
  });
});
