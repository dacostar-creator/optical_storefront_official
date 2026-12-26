/**
 * F24 · The patient's age, printed on the lab ticket and the receipt (owner, 20-dic-2026: «siempre aparezca la edad»).
 * Pure; no I/O. The document carries ONLY the integer age, never the birth date (the date stays in the customer's metadata).
 *
 * `ageOn(birthYmd, onYmd)` — whole years completed on `onYmd` (both `YYYY-MM-DD`, the store's calendar day).
 * Null when either date is not a real calendar date, when the birth is after the day asked for, or when the result is
 * above 120 (a typing mistake is never printed as an age). A 29 February birthday counts as completed on 1 March in a
 * year without 29 February (the usual civil rule).
 */

export const MAX_AGE = 120;

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` → [y, m, d] when it is a real calendar date, else null. */
export function parseYmd(value: unknown): [number, number, number] | null {
  if (typeof value !== "string") return null;
  const m = YMD.exec(value.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return null;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d > last ? null : [y, mo, d];
}

export function ageOn(birthYmd: unknown, onYmd: unknown): number | null {
  const b = parseYmd(birthYmd);
  const on = parseYmd(onYmd);
  if (!b || !on) return null;
  if (on[0] < b[0] || (on[0] === b[0] && (on[1] < b[1] || (on[1] === b[1] && on[2] < b[2])))) return null;
  let age = on[0] - b[0];
  if (on[1] < b[1] || (on[1] === b[1] && on[2] < b[2])) age -= 1;
  return age >= 0 && age <= MAX_AGE ? age : null;
}
