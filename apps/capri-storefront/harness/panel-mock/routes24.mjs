// F24 «Color de la tienda, edad del paciente y garantía de montura»: API simulada con la FORMA del contrato de SPEC-F24 (para f24-venta.mjs).
// Inerte salvo que `s24.on = true` (así las demás pruebas no cambian):
//   · C1  `frame_warranty` en /admin/pos/context y en GET/POST /admin/pos/settings (guardar devuelve el ajuste; precio 0–100000 centavos, meses 1–60, texto ≤ 400);
//   · C2  POST /admin/pos/quote y /sales: `warranty:true` por línea (solo frame/store_frame; own_frame → 422 warranty_not_allowed; ajuste apagado → 422 warranty_disabled);
//         QuotedLine.warranty = { months, price_cents, tax_cents } y Quote.warranty_cents; la lista trae la garantía DENTRO y el descuento no la toca;
//   · C3  POST …/documents con store.color, customer.age, line.warranty y warranty_text (doc24.mjs);
//   · C4  detalle de venta con la garantía por línea (vigente / vencida) y la edad del paciente;
//   · pacientes con `birth_date` (lista y ficha) y un cliente SIN fecha de nacimiento para probar «se pide al elegirlo».
import { mockQuote } from "./routes7.mjs";
import { buildDoc } from "./doc24.mjs";
const j = (b, s = 200) => ({ status: s, contentType: "application/json", body: JSON.stringify(b) });
const body = () => { try { return JSON.parse(globalThis.__body || "{}"); } catch { return {}; } };
const DEFAULT_TEXT = {
  es: "Garantía de {months} meses sobre la montura, pagada ({price}). Vigente hasta el {expires}. Incluye mantenimiento y cambio según las condiciones de la tienda; no cubre pérdida ni daño intencional.",
  en: "{months}-month frame warranty, paid ({price}). Valid until {expires}. Includes maintenance and replacement under the store's terms; loss and intentional damage are not covered.",
};
const fresh = () => ({ enabled: true, price_cents: 3000, months: 12, taxable: false, text: { ...DEFAULT_TEXT } });
export const s24 = { on: false, warrExpires: "2027-12-20", setting: fresh(), quotes: [], sales: [], settingsPosts: [], docs: [] };
export const reset24 = (on = true) => { s24.on = on; s24.setting = fresh(); s24.quotes = []; s24.sales = []; s24.settingsPosts = []; s24.docs = []; };

const NO_BIRTH = { id: "cus_sin", first_name: "Luis", last_name: "Sinfecha", email: "luis@example.com", phone: "+1 (305) 555-0999", birth_date: null };

/** mockQuote + garantía (C2). Lanza { reason } con 422. */
export function quote24(b) {
  const cfg = s24.setting;
  const wants = (b.lines || []).map((l) => Boolean(l.warranty));
  for (const [i, l] of (b.lines || []).entries()) {
    if (!wants[i]) continue;
    if (l.kind === "own_frame") throw Object.assign(new Error("x"), { reason: "warranty_not_allowed" });
    if (!cfg.enabled) throw Object.assign(new Error("x"), { reason: "warranty_disabled" });
  }
  const q = mockQuote({ ...b, lines: (b.lines || []).map(({ warranty, ...l }) => l) });
  let wsum = 0;
  q.quote.lines = q.quote.lines.map((l, i) => {
    if (!wants[i]) return { ...l, warranty: null };
    const tax = cfg.taxable ? Math.round(cfg.price_cents * 0.0825) : 0; wsum += cfg.price_cents;
    return { ...l, list: Math.round((l.list * 100 + cfg.price_cents)) / 100, tax_amount: Math.round(l.tax_amount * 100 + tax) / 100, unit_price: Math.round(l.unit_price * 100 + cfg.price_cents + tax) / 100, warranty: { months: cfg.months, price_cents: cfg.price_cents, tax_cents: tax } };
  });
  const taxW = q.quote.lines.reduce((s, l) => s + (l.warranty?.tax_cents || 0), 0);
  q.quote.warranty_cents = wsum; q.quote.list_cents += wsum; q.quote.tax_cents += taxW; q.quote.total_cents += wsum + taxW; q.quote.total = q.quote.total_cents / 100;
  return q;
}

const ageOn = (birth, ymd) => { if (!birth) return null; const [by, bm, bd] = birth.split("-").map(Number), [y, m, d] = ymd.split("-").map(Number); return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0); };

export const hooks = [
  (m, p, q) => {
    if (!s24.on) return null;
    if (m === "GET" && p === "/admin/pos/settings") return j({ settings: { frame_tax_rate: 8.25, discount_limits: { seller: 10, manager: 25, supervisor: 50 }, backdate_limits: { seller: 0, manager: 3 }, lab_surcharges: [], optical_thresholds: {}, rx_use: { enabled: true, default: "full" }, frame_warranty: s24.setting }, defaults: { frame_warranty: fresh() } });
    if (m === "POST" && p === "/admin/pos/settings" && body().frame_warranty !== undefined) {
      const w = body().frame_warranty; s24.settingsPosts.push(w);
      const bad = (typeof w.price_cents === "number" && (w.price_cents < 0 || w.price_cents > 100000)) || (w.months !== undefined && (w.months < 1 || w.months > 60));
      if (bad) return j({ reason: "bad_frame_warranty" }, 422);
      s24.setting = { ...s24.setting, ...w, text: { ...s24.setting.text, ...(w.text || {}) } };
      return j({ settings: { frame_tax_rate: 8.25, discount_limits: {}, backdate_limits: {}, lab_surcharges: [], optical_thresholds: {}, frame_warranty: s24.setting } });
    }
    if (m === "GET" && p === "/admin/pos/customers") { const term = String(q.q || "").toLowerCase(); if (/luis|sinfecha|999/.test(term)) return j({ customers: [NO_BIRTH] }); return null; }
    if (m === "GET" && p === `/admin/pos/customers/${NO_BIRTH.id}`) return j({ ...NO_BIRTH, sales: [], history: [], last_prescription: null, purchase_summary: { purchases: 0, tier: "new", total: 0, last_at: null } });
    if (m === "POST" && p === "/admin/pos/quote") {
      s24.quotes.push(body());
      try { return j(quote24(body())); } catch (e) { return j({ reason: e.reason || "generic", message: e.message }, 422); }
    }
    if (m === "POST" && p === "/admin/pos/sales") {
      const b = body(); let qt; try { qt = quote24(b); } catch (e) { return j({ reason: e.reason || "generic" }, 422); }
      s24.sales.push(b);
      const paid = Math.round((b.payments || []).reduce((s, x) => s + Number(x.amount || 0), 0) * 100) / 100; const total = qt.quote.total; const n = s24.sales.length;
      return j({ sale: { id: `sale_new_${n}`, number: `Op1-0009${n}`, total, paid, insurance: 0, balance: Math.round((total - paid) * 100) / 100, tray: `Op1-3${n}`, rx_number: b.prescriptions?.new ? `RX-004${n}` : null, promised_on: "2026-12-28", sold_on: null, delivered_at: null, missing: [], rx_pending: Boolean(b.rx_pending), optical_change: null } });
    }
    const nw = /^\/admin\/pos\/sales\/sale_new_(\d+)\/documents$/.exec(p);
    if (nw && m === "POST") {
      const b = s24.sales[Number(nw[1]) - 1] || {}; const warranty = (b.lines || []).some((l) => l.warranty);
      const d = buildDoc({ kind: body().kind, lang: "es", color: "#1B7F4C", code: "Op1", name: "Fry Family Clinic", warranty, age: ageOn(b.customer?.birth_date, "2026-12-20") });
      s24.docs.push(d); return j({ document: d });
    }
    // C4: detalle de cualquier venta existente (las de Pacientes): ficha con `lines_warranty` (forma guardada) y recibo con color, edad y garantía.
    const dm = /^\/admin\/pos\/sales\/([^/]+)(\/documents)?$/.exec(p);
    if (dm && !/^sale_new_/.test(dm[1])) {
      const exp = s24.warrExpires; const started = exp < "2027-01-01" ? "2025-11-30" : "2026-12-20";
      if (dm[2]) { const d = buildDoc({ kind: body().kind || q.kind || "receipt", warranty: true, age: 47, color: "#1B7F4C" }); d.lines[0].warranty = { ...d.lines[0].warranty, expires_on: exp }; return j({ document: d }); }
      if (m === "GET") return j({ sale: { id: dm[1], number: "Op1-000417", establishment_id: "est_01", status: "completed", total: 315, paid: 158, balance: 157, customer: "Rosa Díaz", customer_id: null, created_at: "2026-12-20T15:30:00Z", lines: [], payments: [] }, store_frame_cost: null, permissions: { can_edit: false }, lines_warranty: [{ line_item_id: "li_1", warranty: { months: 12, price_cents: 3000, tax_cents: 0, starts_on: started, expires_on: exp } }] });
    }
    return null;
  },
];

/** Pacientes con `birth_date` (lista y ficha): pares con fecha, impares sin ella. */
export function decorate24(method, p, res) {
  if (!s24.on || res.status !== 200) return res;
  if (method !== "GET") return res;
  const BIRTH = (i) => (i % 2 === 0 ? "1979-03-12" : null);
  if (p === "/admin/store-costs/breakdown") return { ...res, body: JSON.stringify(withWarranty(JSON.parse(res.body))) };
  if (p === "/admin/patients") { const d = JSON.parse(res.body); d.patients = d.patients.map((x, i) => ({ ...x, birth_date: BIRTH(i) })); return { ...res, body: JSON.stringify(d) }; }
  const pd = /^\/admin\/patients\/pt(\d+)$/.exec(p);
  if (pd) { const d = JSON.parse(res.body); d.customer = { ...d.customer, birth_date: BIRTH(Number(pd[1])) }; return { ...res, body: JSON.stringify(d) }; }
  return res;
}

/**
 * Desglose de contabilidad con garantías (forma de pnl-breakdown.ts: `sales.warranty` en dólares, `warranty` en cada fila de `sales.orders.rows`,
 * en `totals` / `omitted` y en `by_channel`). Tres ventas con garantía de $30.00 (sin impuesto, ya dentro del bruto y del neto). Sin `s24.on` no cambia nada.
 */
export function withWarranty(B) {
  if (!s24.on || !B?.sales) return B;
  const o = B.sales.orders; const pos = B.sales.by_channel?.pos;
  const n = Math.min(3, o?.rows?.length || 0); const W = n * 30;
  if (!n) return B;
  const rows = o.rows.map((r, i) => ({ ...r, warranty: i < n ? 30 : 0 }));
  return { ...B, sales: { ...B.sales, warranty: W,
    orders: { ...o, rows, totals: { ...o.totals, warranty: W }, omitted: { ...(o.omitted || {}), warranty: 0 } },
    by_channel: B.sales.by_channel ? { pos: { ...pos, warranty: W }, web: { ...B.sales.by_channel.web, warranty: 0 } } : B.sales.by_channel } };
}
