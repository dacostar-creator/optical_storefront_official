// ─────────────────────────────────────────────────────────────────────────────
// pos/age.js — la EDAD del paciente en el panel (F24 · P2). Puro: usa `ageFrom` (posSaleRules.js) y el diccionario que le pasen.
// La edad es un dato que el laboratorista y quien atiende usan SIEMPRE: aparece en la lista y la ficha de Pacientes, en el detalle de la venta,
// en el resumen de la venta nueva y en los tickets. Sin fecha de nacimiento se dice «Edad no registrada» (nunca se deja en blanco).
// ── Mapa del módulo (F24) ──
// Usa: pos/posSaleRules.js
// Lo usan: Patients.jsx, SaleDetailPanel.jsx, adminF24.test.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { ageFrom } from "./posSaleRules.js";

/** Años cumplidos a un día (por omisión hoy) o null. Misma regla que `ageFrom`. */
export const patientAge = (birth, today = new Date()) => ageFrom(birth, today);

/** «47 años» / «1 año» / “47 years” / “1 year”. */
export const ageYearsText = (t, n) => t(n === 1 ? "adm.f24.pt.age1" : "adm.f24.pt.age", { n });

/** «47 años» o «Edad no registrada» (sin fecha o con una fecha que no se entiende). */
export const ageOrMissing = (t, birth, today = new Date()) => {
  const n = patientAge(birth, today);
  return n === null ? t("adm.f24.pt.ageMissing") : ageYearsText(t, n);
};

/** «12 mar 1979 · 47 años», o «Edad no registrada» sin fecha. `fmt(birth)` da la fecha ya escrita en el idioma. */
export const birthWithAge = (t, birth, fmt, today = new Date()) => {
  const n = patientAge(birth, today);
  if (!birth || n === null) return birth && /^\d{4}-\d{2}-\d{2}$/.test(String(birth)) ? `${fmt(birth)}` : t("adm.f24.pt.ageMissing");
  return `${fmt(birth)} · ${ageYearsText(t, n)}`;
};
