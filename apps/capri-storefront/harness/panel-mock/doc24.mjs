// F24 · documentos de venta con la FORMA del contrato C3 (SaleDocument de pos-documents.ts + `store.color`, `customer.age`, `line.warranty`, `warranty_text`).
// Lo usan f24-tickets.mjs (los 4 documentos impresos) y routes24.mjs (POST /admin/pos/sales/:id/documents del simulador).
// Importes del documento en dólares (misma unidad que los demás); la lista de cada línea trae la garantía DENTRO (lista = montura + lentes + garantía).
const fmtDate = (ymd, lang) => { const M = { es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"], en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] }[lang]; const [y, m, d] = ymd.split("-").map(Number); return lang === "es" ? `${d} ${M[m - 1]} ${y}` : `${M[m - 1]} ${d}, ${y}`; };
export const WARRANTY_FINE = {
  es: (price, ymd) => `Garantía de 12 meses sobre la montura, pagada (${price}). Vigente hasta el ${fmtDate(ymd, "es")}. Incluye mantenimiento y cambio según las condiciones de la tienda; no cubre pérdida ni daño intencional.`,
  en: (price, ymd) => `12-month frame warranty, paid (${price}). Valid until ${fmtDate(ymd, "en")}. Includes maintenance and replacement under the store's terms; loss and intentional damage are not covered.`,
};
const RX = { od: { sph: -2, cyl: -0.5, axis: 90, add: 2, prism: null, base: null }, os: { sph: -1.75, cyl: -0.25, axis: 85, add: 2, prism: null, base: null }, pd: 63, pd_od: 31.5, pd_os: 31.5, seg_height: 18, rx_number: "RX-0171", clinical: null };
const hours = { week: { mon: { open: "09:00", close: "18:00" }, tue: { open: "09:00", close: "18:00" }, wed: { open: "09:00", close: "18:00" }, thu: { open: "09:00", close: "18:00" }, fri: { open: "09:00", close: "18:00" }, sat: { open: "10:00", close: "14:00" }, sun: { closed: true } }, special: [] };

/**
 * @param {{ lang?: "es"|"en", color?: string|null, age?: number|null|undefined, warranty?: boolean, long?: boolean, code?: string, name?: string, kind?: string, taxable?: boolean }} o
 * `long`: la venta más larga que se imprime: 2 líneas con lentes, promoción, 4 pagos, nota larga de la tienda, horario, re-impresión y nombre largo.
 */
export function buildDoc(o = {}) {
  const lang = o.lang || "es";
  const warr = o.warranty ? { months: 12, price: 30, tax: o.taxable ? 2.48 : 0, expires_on: "2027-12-20" } : null;
  const mkLine = (i, title) => ({
    kind: "catalog", title, variant_title: i ? "Negro mate" : "Carey", sku: `DC25${i}-TT`, quantity: 1, list: 285 + (warr ? 30 : 0), image_url: null, prescription_id: `rx_${i}`, handling: "supplied",
    frame: { brand: "Di Caprio", model: title, eye_size: 51, bridge: 18, material: "Metal" }, variant_title2: undefined,
    lens: { design: { es: "Visión sencilla", en: "Single vision" }, material: { es: "Policarbonato", en: "Polycarbonate" }, photo: i ? { es: "Fotocromático gris", en: "Photochromic gray" } : null, ar: { es: "Antirreflejo premium azul", en: "Premium blue anti-reflective" } },
    warranty: warr,
  });
  const lines = o.long ? [mkLine(0, "DC252 Edición Ejecutiva Titanio"), mkLine(1, "GR 829 Aviator Flex Gold")] : [mkLine(0, "DC252")];
  const listTotal = lines.reduce((s, l) => s + l.list, 0);
  const discount = o.long ? Math.round(lines.reduce((s, l) => s + (l.list - (l.warranty ? l.warranty.price : 0)), 0) * 10) / 100 : 0; // 10 % sobre montura + lentes
  const taxTotal = warr ? warr.tax * lines.length : 0;
  const total = Math.round((listTotal - discount + taxTotal) * 100) / 100;
  const paid = o.long ? 150 : Math.round(total / 2);
  const created = "2026-12-20T15:30:00Z";
  const city = o.code === "Op2" ? "Miami FL" : "Houston TX";
  const doc = {
    kind: o.kind || "receipt",
    business: { name: "Óptica El Rancho" },
    store: { code: o.code || "Op1", name: o.name || "Fry Family Clinic", address: `1200 Fry Rd, ${city}`, phone: "(713) 555-0101", hours, color: o.color === undefined ? "#FFD84D" : o.color,
      receipt_note: o.long ? "Gracias por su compra. Los lentes con graduación nueva pueden tardar unos días en adaptarse: si tiene molestias, vuelva en los primeros 30 días y se los ajustamos sin costo. Conserve este ticket para cualquier cambio, ajuste o reclamo; sin él no podemos garantizar el servicio. Tienda abierta también los días festivos de la comunidad con horario reducido." : "Gracias por su compra." },
    terminal: { code: "T1", ticket_locale: lang, receipt_locale: lang },
    print: { reprint: Boolean(o.long) },
    sale: { number: "Op1-000417", created_at: created, updated_at: created, status: "completed", seller_code: "AMA", promised_on: "2026-12-28", tray: "Op1-31", delivery: "pickup", rx_use: "full", rx_multifocal: false,
      promotion: o.long ? { name: "Cliente frecuente", pct: 10, priced: true, ref: null, value_cents: null } : null },
    customer: { name: o.long ? "María Guadalupe Hernández-Villanueva de la Cruz" : "Rosa Díaz", phone: "(305) 555-0188", age: o.age === undefined ? 47 : o.age },
    lines,
    payments: o.long
      ? [{ kind: "deposit", method_code: "cash", method: { es: "Efectivo", en: "Cash" }, amount: 50, created_at: created }, { kind: "deposit", method_code: "debit", method: { es: "Tarjeta de débito", en: "Debit card" }, amount: 60, reference: "4242", created_at: created }, { kind: "deposit", method_code: "zelle", method: { es: "Zelle", en: "Zelle" }, amount: 25, reference: "ZL-8841", created_at: created }, { kind: "deposit", method_code: "cash", method: { es: "Efectivo", en: "Cash" }, amount: 15, created_at: created }]
      : [{ kind: "deposit", method_code: "cash", method: { es: "Efectivo", en: "Cash" }, amount: paid, created_at: created }],
    totals: { list: listTotal, discount, discount_pct: o.long ? 10 : 0, tax: taxTotal, total, paid, insurance: 0, balance: Math.round((total - paid) * 100) / 100 },
    tracking_url: "https://opticaelrancho.com/track/Op1-000417",
    warranty_text: warr ? { es: WARRANTY_FINE.es("$" + (30 * lines.length).toFixed(2), "2027-12-20"), en: WARRANTY_FINE.en("$" + (30 * lines.length).toFixed(2), "2027-12-20") } : null,
    tickets: lines.map((l, i) => ({ line: l, rx: { ...RX, rx_use: "full", working_rx: null }, job_type: "uncuts", rx_use: "full", working_rx: null })),
  };
  return doc;
}
