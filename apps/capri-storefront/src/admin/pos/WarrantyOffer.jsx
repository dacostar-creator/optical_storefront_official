// ─────────────────────────────────────────────────────────────────────────────
// pos/WarrantyOffer.jsx — el interruptor de la «Garantía de montura» en Nueva venta (F24 · P3).
//
// Dónde se usa: pos/StepPrice.jsx, una tarjeta por cada línea con montura de la tienda (catálogo o fuera de catálogo). No aparece con la montura
// del cliente ni con el ajuste apagado (eso lo decide quien lo pinta). Va APAGADO por omisión: la decide el cliente. El precio y los meses son
// los del ajuste del servidor; el importe cobrado sale de la cotización, no de aquí.
// ── Mapa del módulo (F24) ──
// Usa: i18n/LanguageContext.jsx, f24-ticket-age-warranty.css
// Lo usan: pos/StepPrice.jsx
// ─────────────────────────────────────────────────────────────────────────────
import { useId } from "react";
import { useLang } from "../../i18n/LanguageContext.jsx";
import "../f24-ticket-age-warranty.css";

/** «1 mes» / «12 meses» (y en inglés) con la clave que se le pase: `base` y `base + "One"`. */
export const monthsText = (t, base, n) => t(n === 1 ? `${base}One` : base, { n });

/**
 * Props: setting (el ajuste normalizado), on (bool), onChange(bool), money (formato), label (nombre de la montura, para el lector de pantalla).
 */
export default function WarrantyOffer({ setting, on, onChange, money, label = "" }) {
  const { t } = useLang();
  const id = useId();
  const price = money(setting.price_cents / 100);
  return (
    <label className={`pos-warranty ${on ? "on" : ""}`} htmlFor={id} data-testid="warranty-offer">
      <input id={id} type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} aria-describedby={`${id}-h`} aria-label={`${monthsText(t, "adm.f24.pos.warrantyTitle", setting.months)}${label ? ` · ${label}` : ""} · +${price}`} />
      <span className="sw" aria-hidden="true" />
      <span className="tx">
        <b>{monthsText(t, "adm.f24.pos.warrantyTitle", setting.months)}</b>
        <small id={`${id}-h`}>{t(setting.taxable ? "adm.f24.pos.warrantyHintTax" : "adm.f24.pos.warrantyHint")}</small>
      </span>
      <span className="pr" aria-hidden="true">+ {price}</span>
    </label>
  );
}
