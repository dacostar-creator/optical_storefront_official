// ─────────────────────────────────────────────────────────────────────────────
// pos/warranty.js — la GARANTÍA DE MONTURA (F24 · P3): funciones puras del panel, sin React ni red.
//
// El dueño cobra un extra (por omisión $30) por 12 meses de garantía sobre la montura. El servidor la cotiza y la guarda
// (apps/backend src/lib/frame-warranty.ts; contrato C1/C2 de SPEC-F24); el panel solo la ofrece, la muestra como renglón propio y
// edita el ajuste. Todos los importes del panel salen del servidor: aquí NO se calcula ningún precio de venta, solo se reparte lo que
// la cotización ya trae (la garantía no lleva descuento: «lista» = montura + lentes + garantía).
//
// Contrato (C1): ajuste `frame_warranty` = { enabled, price_cents, months, taxable, text: { es, en } }.
//   Marcadores del texto: {months}, {price}, {expires}. Límites: precio 0–100000 centavos, meses 1–60, texto ≤ 400.
// ── Mapa del módulo (F24) ──
// Usa: nada (puro)
// Lo usan: PosSale.jsx, PosSaleSummary.jsx, pos/StepPrice.jsx, PosConfig.jsx, SaleDetailPanel.jsx, Patients.jsx, adminF24.test.mjs
// ─────────────────────────────────────────────────────────────────────────────

export const WARRANTY_PRICE_MAX_CENTS = 100000;
export const WARRANTY_MONTHS_MIN = 1;
export const WARRANTY_MONTHS_MAX = 60;
export const WARRANTY_TEXT_MAX = 400;
export const WARRANTY_MARKERS = ["{months}", "{price}", "{expires}"];

/** Textos por omisión (los mismos del servidor, lib/frame-warranty.ts): solo para la vista previa y para «Restablecer». */
export const DEFAULT_WARRANTY_TEXT = {
  es: "Garantía de {months} meses sobre la montura, pagada ({price}). Vigente hasta el {expires}. Incluye mantenimiento y cambio según las condiciones de la tienda; no cubre pérdida ni daño intencional.",
  en: "{months}-month frame warranty, paid ({price}). Valid until {expires}. Includes maintenance and replacement under the store's terms; loss and intentional damage are not covered.",
};
export const DEFAULT_WARRANTY = { enabled: true, price_cents: 3000, months: 12, taxable: false, text: { ...DEFAULT_WARRANTY_TEXT } };

const intIn = (v, min, max) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const textOf = (v, fallback) => (typeof v === "string" && v.trim() && v.length <= WARRANTY_TEXT_MAX ? v : fallback);

/**
 * El ajuste que manda el servidor (`context.frame_warranty`, `settings.frame_warranty`) como lo usa el panel. `undefined` (un servidor
 * anterior a F24) = la función no existe: devuelve null y el panel no ofrece nada. Cualquier campo que falte cae a su valor por omisión.
 */
export function warrantySetting(raw) {
  if (raw === undefined) return null;
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const t = r.text && typeof r.text === "object" ? r.text : {};
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : DEFAULT_WARRANTY.enabled,
    price_cents: intIn(r.price_cents, 0, WARRANTY_PRICE_MAX_CENTS) ?? DEFAULT_WARRANTY.price_cents,
    months: intIn(r.months, WARRANTY_MONTHS_MIN, WARRANTY_MONTHS_MAX) ?? DEFAULT_WARRANTY.months,
    taxable: typeof r.taxable === "boolean" ? r.taxable : DEFAULT_WARRANTY.taxable,
    text: { es: textOf(t.es, DEFAULT_WARRANTY_TEXT.es), en: textOf(t.en, DEFAULT_WARRANTY_TEXT.en) },
  };
}

/** ¿Se ofrece la garantía en la venta? Ajuste presente y encendido. */
export const warrantyOffered = (setting) => Boolean(setting && setting.enabled);

/** ¿Esta línea puede llevar garantía? Solo la montura del catálogo y la de la tienda fuera de catálogo (no la del cliente, no un estuche). */
export const warrantyEligible = (line) => Boolean(line) && (line.kind === "frame" || line.kind === "store_frame") && !line.is_case;

/** Mensajes de error del ajuste al editarlo: claves de i18n o null. */
export function warrantyDraftProblems(d) {
  const price = Number(String(d.price ?? "").replace(/[$,\s]/g, ""));
  const cents = Math.round(price * 100);
  const months = Number(d.months);
  return {
    price: !String(d.price ?? "").trim() || !Number.isFinite(price) || price < 0 || cents > WARRANTY_PRICE_MAX_CENTS ? "adm.f24.cfg.errPrice" : null,
    months: !Number.isInteger(months) || months < WARRANTY_MONTHS_MIN || months > WARRANTY_MONTHS_MAX ? "adm.f24.cfg.errMonths" : null,
    es: !String(d.es ?? "").trim() || String(d.es).length > WARRANTY_TEXT_MAX ? "adm.f24.cfg.errText" : null,
    en: !String(d.en ?? "").trim() || String(d.en).length > WARRANTY_TEXT_MAX ? "adm.f24.cfg.errText" : null,
  };
}

/** El borrador del formulario (dólares y texto) → el cuerpo que se guarda (centavos enteros). Solo se llama con el borrador válido. */
export function warrantyDraftBody(d) {
  return {
    enabled: Boolean(d.enabled),
    price_cents: Math.round(Number(String(d.price).replace(/[$,\s]/g, "")) * 100),
    months: Number(d.months),
    taxable: Boolean(d.taxable),
    text: { es: String(d.es).trim(), en: String(d.en).trim() },
  };
}
/** El ajuste del servidor → el borrador del formulario. */
export const warrantyDraftOf = (s) => ({ enabled: s.enabled, price: (s.price_cents / 100).toFixed(2), months: String(s.months), taxable: s.taxable, es: s.text.es, en: s.text.en });

const MONTHS = {
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};
/** «2027-12-20» → «20 dic 2027» / “Dec 20, 2027” (igual que el servidor); lo que no sea una fecha vuelve como llegó. */
export function warrantyDate(ymd, lang) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ""));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return String(ymd ?? "");
  const name = MONTHS[lang === "en" ? "en" : "es"][Number(m[2]) - 1];
  return lang === "en" ? `${name} ${Number(m[3])}, ${m[1]}` : `${Number(m[3])} ${name} ${m[1]}`;
}
/** Los marcadores {months}, {price}, {expires} sustituidos; cualquier otra llave se deja como está (nunca falla). Mismo resultado que el servidor. */
export function fillWarrantyText(template, v, lang) {
  const values = { months: String(v.months), price: `$${(Math.round(v.price_cents) / 100).toFixed(2)}`, expires: warrantyDate(v.expires_on, lang) };
  return String(template ?? "").replace(/\{(months|price|expires)\}/g, (_all, k) => values[k]);
}

/** Vigente o vencida a un día dado (ambos «YYYY-MM-DD»; la garantía vale hasta el día de vencimiento incluido). Sin fecha: null. */
export function warrantyStatus(expiresOn, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(expiresOn ?? "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today ?? ""))) return null;
  return expiresOn >= today ? "active" : "expired";
}

const cents = (dollars) => Math.round((Number(dollars) || 0) * 100);

/**
 * Lo que la cotización dice de la garantía, repartido para enseñarlo como renglón propio.
 * La línea cotizada trae `list` y `unit_price` con la garantía DENTRO (lista = montura + lentes + garantía); aquí se separa para pintar la línea
 * sin ella y la garantía aparte. Nada se recalcula: son restas de centavos de lo que el servidor mandó.
 * @returns {{ warrantyCents:number, taxCents:number, months:number|null, lines:Array<{ index:number, months:number, priceCents:number, taxCents:number, listCents:number, taxAmountCents:number, totalCents:number }>, listWithoutCents:number }}
 */
export function splitQuote(quote) {
  const qls = Array.isArray(quote?.lines) ? quote.lines : [];
  const lines = qls.map((l, index) => {
    const w = l.warranty || null;
    const wp = w ? Math.round(Number(w.price_cents) || 0) : 0;
    const wt = w ? Math.round(Number(w.tax_cents) || 0) : 0;
    return {
      index,
      months: w ? Number(w.months) || 0 : 0,
      priceCents: wp,
      taxCents: wt,
      // la línea SIN la garantía (lo que antes era la línea entera)
      listCents: cents(l.list) - wp,
      taxAmountCents: cents(l.tax_amount) - wt,
      totalCents: cents(l.unit_price) - wp - wt,
    };
  });
  const sum = lines.reduce((s, l) => s + l.priceCents, 0);
  const warrantyCents = Number.isFinite(Number(quote?.warranty_cents)) && quote?.warranty_cents != null ? Math.round(Number(quote.warranty_cents)) : sum;
  const month = lines.find((l) => l.priceCents > 0 || l.months > 0)?.months ?? null;
  return {
    warrantyCents,
    taxCents: lines.reduce((s, l) => s + l.taxCents, 0),
    months: month || null,
    lines,
    listWithoutCents: Math.round(Number(quote?.list_cents) || 0) - warrantyCents,
  };
}
