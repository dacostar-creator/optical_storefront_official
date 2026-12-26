// ─────────────────────────────────────────────────────────────────────────────
// print/docBand.js — la FRANJA DE COLOR DE LA TIENDA de los documentos impresos (F24 · P1). Funciones puras, sin React.
//
// Para qué sirve: el dueño archiva los tickets (venta, laboratorio, recibo del paciente) y quiere reconocer de qué tienda es cada uno
// «nada más de mirarlo»: lo primero de la hoja es una franja con el color de la tienda y su código en grande. Aquí viven el color
// normalizado, la tinta (blanco o negro, la de mejor contraste), el HTML de la franja y su CSS. SaleDocuments.jsx (ficha de laboratorio,
// recibo, recibo doble) y print/letterhead.js (franja fina de los informes de una sola tienda) la usan.
//
// El color sale aunque el navegador tenga «gráficos de fondo» apagado: la franja lleva (1) `print-color-adjust: exact`, (2) un borde grueso
// del MISMO color (los bordes sí se imprimen) y (3) un rectángulo SVG con el color como primera capa (un SVG en línea es contenido, no fondo).
// Legibilidad (dueño, 20-dic-2026): el CÓDIGO va en una placa blanca con texto negro y contorno negro (negro sobre blanco se lee con cualquier color y en una
// térmica monocromática); el NOMBRE va sobre el color con la tinta de contraste MÁS un halo del color opuesto (text-shadow de 4 direcciones + trazo), sin blur.
// Sin color de tienda: franja negra con texto blanco (nunca una hoja sin franja). El rollo térmico (80 mm) también lleva el color de la tienda (una térmica monocromática lo
// muestra en tonos de gris; el código grande y la tinta de contraste lo mantienen legible).
// ── Mapa del módulo (F24) ──
// Usa: nada (puro)
// Lo usan: SaleDocuments.jsx, print/letterhead.js, adminF24.test.mjs
// ─────────────────────────────────────────────────────────────────────────────

const HEX = /^#?([0-9a-f]{6})$/i;
const HEX3 = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i;

/** «#RRGGBB» en mayúsculas, o null si lo recibido no es un color de 6 (o 3) dígitos hexadecimales. */
export function normalizeColor(v) {
  const s = String(v ?? "").trim();
  const m = HEX.exec(s);
  if (m) return `#${m[1].toUpperCase()}`;
  const m3 = HEX3.exec(s);
  return m3 ? `#${m3[1]}${m3[1]}${m3[2]}${m3[2]}${m3[3]}${m3[3]}`.toUpperCase() : null;
}

/** Luminancia relativa WCAG de un «#RRGGBB» (0 negro … 1 blanco). */
export function luminance(hex) {
  const c = normalizeColor(hex) || "#000000";
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razón de contraste WCAG entre dos colores (1 … 21). */
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const INK_LIGHT = "#FFFFFF";
export const INK_DARK = "#000000";
/** La placa del CÓDIGO: caja blanca con texto negro y contorno negro fino (negro sobre blanco, 21:1, se lee sobre cualquier color y en una térmica monocromática). */
export const PLATE_BG = "#FFFFFF";
export const PLATE_INK = "#000000";

/** La tinta del texto sobre un fondo: blanco o negro, la que dé más contraste (≥ 4,5 siempre que algún color lo permita). */
export function bestInk(bg) {
  return contrastRatio(bg, INK_LIGHT) >= contrastRatio(bg, INK_DARK) ? INK_LIGHT : INK_DARK;
}

/** El halo del nombre: el color OPUESTO a la tinta (tinta blanca → halo negro; tinta negra → halo blanco). */
export function haloColor(ink) {
  return normalizeColor(ink) === INK_LIGHT ? INK_DARK : INK_LIGHT;
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Qué se pinta: el color de la tienda (o negro si no tiene), la tinta (el rollo térmico lleva el mismo color).
 * @param {{ color?: string|null, thermal?: boolean }} o
 */
export function bandStyle({ color = null } = {}) {
  // Decisión del dueño (20-dic-2026): SIEMPRE el color de la tienda, también en el rollo térmico (una térmica monocromática lo muestra en tonos
  // de gris; una impresora a color o el PDF, el color real). Solo sin color de tienda la franja es negra.
  const bg = normalizeColor(color) || "#000000";
  const ink = bestInk(bg);
  return { bg, ink, halo: haloColor(ink), plate: PLATE_BG, plateInk: PLATE_INK, plateContrast: contrastRatio(PLATE_BG, PLATE_INK), neutral: !normalizeColor(color) };
}

/**
 * La franja. `size`: «letter» (hoja carta, ≥ 14 mm), «half» (cada mitad de una hoja doble, ≥ 10 mm), «thermal» (rollo de 80 mm).
 * `store`: { code, name }; el código va en grande (≥ 22 pt) y el nombre al lado.
 */
export function bandHtml({ color = null, store = {}, size = "letter", thermal = false }) {
  const { bg, ink, halo } = bandStyle({ color });
  const code = String(store.code ?? "").trim();
  const name = String(store.name ?? "").trim();
  const cls = `sband sband-${thermal ? "thermal" : size}`;
  return `<div class="${cls}" data-store-band="${esc(bg)}" style="--bc:${bg};--bi:${ink};--bh:${halo}">`
    + `<svg class="sb-bg" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" preserveAspectRatio="none"><rect width="100%" height="100%" fill="${bg}"/></svg>`
    + `<span class="sb-code">${esc(code || "—")}</span>${name ? `<span class="sb-name">${esc(name)}</span>` : ""}</div>`;
}

/** Franja fina de los informes de una sola tienda (4 mm, sin texto). */
export function thinBandHtml(color) {
  const bg = normalizeColor(color);
  if (!bg) return "";
  return `<div class="sband sband-thin" data-store-band="${bg}" style="--bc:${bg}"><svg class="sb-bg" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" preserveAspectRatio="none"><rect width="100%" height="100%" fill="${bg}"/></svg></div>`;
}

/** El CSS de la franja (se añade al de los documentos de venta y al de los informes). */
export const BAND_CSS = `
  .sband{flex:0 0 auto;position:relative;display:flex;align-items:center;gap:4mm;box-sizing:border-box;overflow:hidden;background:var(--bc,#000);color:var(--bi,#fff);border:1.2mm solid var(--bc,#000);-webkit-print-color-adjust:exact;print-color-adjust:exact;page-break-inside:avoid;break-inside:avoid}
  .sband .sb-bg{position:absolute;left:0;top:0;width:100%;height:100%;z-index:0}
  .sband .sb-code,.sband .sb-name{position:relative;z-index:1;white-space:nowrap}
  .sband .sb-code{flex:0 0 auto;box-sizing:border-box;font-weight:900;letter-spacing:.03em;line-height:1;color:#000;background:#fff;border:.35mm solid #000;border-radius:2mm;padding:.8mm 2.6mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .sband .sb-name{font-weight:800;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto;padding:.3mm .6mm;color:var(--bi,#fff);text-shadow:1px 0 var(--bh,#000),-1px 0 var(--bh,#000),0 1px var(--bh,#000),0 -1px var(--bh,#000),0 0 2px var(--bh,#000);-webkit-text-stroke:.7pt var(--bh,#000);paint-order:stroke fill}
  .sband-letter{height:16mm;padding:0 5mm;margin:0 0 3mm}
  .sband-letter .sb-code{font-size:30pt} .sband-letter .sb-name{font-size:14pt}
  .sband-half{height:12mm;padding:0 4mm;margin:0 0 2mm}
  .sband-half .sb-code{font-size:24pt} .sband-half .sb-name{font-size:11pt}
  .sband-thermal{height:15mm;padding:0 3mm;margin:0 0 2.5mm;justify-content:center;gap:3mm}
  .sband-thermal .sb-code{font-size:28pt} .sband-thermal .sb-name{font-size:10pt;white-space:normal;line-height:1.1}
  .sband-thin{height:4mm;margin:0 0 3mm;border-width:.4mm;display:block}
`;
