// ─────────────────────────────────────────────────────────────────────────────
// WarrantyConfig.jsx — tarjeta «Garantía de montura» de Punto de venta → Límites y recargos (F24 · P3).
//
// Dónde se usa: PosConfig.jsx (pestaña de límites; solo dueño y superadmin, el servidor lo vuelve a comprobar).
// Qué edita: el ajuste `frame_warranty` del punto de venta ({ enabled, price_cents, months, taxable, text: { es, en } }; contrato C1 de SPEC-F24):
// si se ofrece, cuánto cuesta (por omisión $30.00), cuántos meses (12), si lleva impuesto (se pregunta al contador) y el texto de la letra pequeña
// del ticket en español e inglés, con vista previa. Marcadores del texto: {months}, {price}, {expires}.
// Lee: GET /admin/pos/settings · Escribe: POST /admin/pos/settings { frame_warranty } (invalida el contexto del POS).
// Servidor anterior a F24 (sin `frame_warranty` en el ajuste): la tarjeta no aparece.
// ── Mapa del módulo (F24) ──
// Usa: posApi.js, pos/warranty.js, ui/index.js, components/Feedback.jsx, i18n/LanguageContext.jsx, f24-ticket-age-warranty.css
// Lo usan: PosConfig.jsx
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from "react";
import { useLang } from "../i18n/LanguageContext.jsx";
import { useFeedback } from "../components/Feedback.jsx";
import Icon from "./icons.jsx";
import { FormRow, Section, Toggle } from "./ui/index.js";
import { fetchPosSettings, savePosSettings } from "./posApi.js";
import {
  DEFAULT_WARRANTY, WARRANTY_MARKERS, WARRANTY_MONTHS_MAX, WARRANTY_MONTHS_MIN, WARRANTY_PRICE_MAX_CENTS, WARRANTY_TEXT_MAX,
  fillWarrantyText, warrantyDraftBody, warrantyDraftOf, warrantyDraftProblems, warrantySetting,
} from "./pos/warranty.js";
import "./f24-ticket-age-warranty.css";

/** El día de vencimiento de ejemplo para la vista previa: hoy + los meses del borrador (solo es una muestra, no se guarda). */
function sampleExpiry(months) {
  const d = new Date();
  const total = d.getFullYear() * 12 + d.getMonth() + (Number(months) || 0);
  const y = Math.floor(total / 12), mo = total % 12;
  const day = Math.min(d.getDate(), new Date(y, mo + 1, 0).getDate());
  return `${y}-${String(mo + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export default function WarrantyConfig() {
  const { t } = useLang();
  const { toast } = useFeedback();
  const [state, setState] = useState("loading"); // loading | none | ok
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    let on = true;
    fetchPosSettings()
      .then((r) => {
        if (!on) return;
        const s = warrantySetting(r.settings?.frame_warranty);
        if (!s) { setState("none"); return; }
        setSaved(s); setDraft(warrantyDraftOf(s)); setState("ok");
      })
      .catch((e) => { if (on) { setState("none"); toast({ tone: "error", title: t(e.message) }); } });
    return () => { on = false; };
  }, [t, toast]);

  const problems = useMemo(() => (draft ? warrantyDraftProblems(draft) : {}), [draft]);
  const invalid = Object.values(problems).some(Boolean);
  const dirty = draft && saved && JSON.stringify(warrantyDraftBody({ ...draft, price: draft.price || "0", months: draft.months || "0" })) !== JSON.stringify(saved);
  if (state !== "ok" || !draft) return null;

  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const err = (k) => (tried ? problems[k] : null);
  const price = Number(String(draft.price).replace(/[$,\s]/g, ""));
  const preview = (lang) => fillWarrantyText(draft[lang], { months: Number(draft.months) || DEFAULT_WARRANTY.months, price_cents: Math.round((Number.isFinite(price) ? price : 0) * 100), expires_on: sampleExpiry(draft.months) }, lang);

  const save = async () => {
    setTried(true);
    if (invalid) { toast({ tone: "error", title: t("adm.f24.cfg.fix") }); return; }
    setBusy(true);
    try {
      const r = await savePosSettings({ frame_warranty: warrantyDraftBody(draft) });
      const s = warrantySetting(r.settings?.frame_warranty) || warrantySetting(warrantyDraftBody(draft));
      setSaved(s); setDraft(warrantyDraftOf(s)); setTried(false);
      toast({ tone: "success", title: t("adm.f24.cfg.saved") });
    } catch (e) {
      toast({ tone: "error", title: t(e.message) });
    } finally { setBusy(false); }
  };
  const resetTexts = () => setDraft((d) => ({ ...d, es: DEFAULT_WARRANTY.text.es, en: DEFAULT_WARRANTY.text.en }));

  return (
    <Section title={t("adm.f24.cfg.title")} subtitle={t("adm.f24.cfg.sub")}>
      <div className="f24-cfg" data-testid="warranty-config">
        <FormRow label={t("adm.f24.cfg.enabled")} hint={t("adm.f24.cfg.enabledHint")}>
          <Toggle on={draft.enabled} label={t("adm.f24.cfg.enabled")} onChange={(v) => setDraft((d) => ({ ...d, enabled: v }))} testId="warranty-enabled" />
        </FormRow>
        <div className="f24-cfg-grid">
          <FormRow label={t("adm.f24.cfg.price")} hint={t("adm.f24.cfg.priceHint", { max: (WARRANTY_PRICE_MAX_CENTS / 100).toFixed(0) })} error={err("price") ? t(err("price"), { max: (WARRANTY_PRICE_MAX_CENTS / 100).toFixed(0) }) : null} required>
            <input inputMode="decimal" maxLength={9} value={draft.price} onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value.replace(/[^\d.]/g, "") }))} data-testid="warranty-price" />
          </FormRow>
          <FormRow label={t("adm.f24.cfg.months")} hint={t("adm.f24.cfg.monthsHint", { min: WARRANTY_MONTHS_MIN, max: WARRANTY_MONTHS_MAX })} error={err("months") ? t(err("months"), { min: WARRANTY_MONTHS_MIN, max: WARRANTY_MONTHS_MAX }) : null} required>
            <input type="number" inputMode="numeric" min={WARRANTY_MONTHS_MIN} max={WARRANTY_MONTHS_MAX} step="1" value={draft.months} onChange={set("months")} data-testid="warranty-months" />
          </FormRow>
        </div>
        <FormRow label={t("adm.f24.cfg.taxable")} hint={t("adm.f24.cfg.taxableHint")}>
          <Toggle on={draft.taxable} label={t("adm.f24.cfg.taxable")} onChange={(v) => setDraft((d) => ({ ...d, taxable: v }))} testId="warranty-taxable" />
        </FormRow>
        <p className="f24-cfg-markers">{t("adm.f24.cfg.markers")} {WARRANTY_MARKERS.map((k) => <code key={k}>{k}</code>)}</p>
        <div className="f24-cfg-text">
          {["es", "en"].map((lg) => (
            <div key={lg}>
              <FormRow label={t(`adm.f24.cfg.text.${lg}`)} error={err(lg) ? t(err(lg), { max: WARRANTY_TEXT_MAX }) : null} required>
                <textarea maxLength={WARRANTY_TEXT_MAX + 50} value={draft[lg]} onChange={set(lg)} lang={lg} data-testid={`warranty-text-${lg}`} />
              </FormRow>
              <small className="f24-cfg-count">{draft[lg].length}/{WARRANTY_TEXT_MAX}</small>
              <p className="f24-cfg-preview" data-testid={`warranty-preview-${lg}`}><b>{t("adm.f24.cfg.preview")}</b>{preview(lg)}</p>
            </div>
          ))}
        </div>
        <div className="f24-cfg-actions">
          <button type="button" className="ux-btn primary" disabled={busy || !dirty} onClick={save} data-testid="warranty-save"><Icon name="save" size={14} /> {t("adm.f24.cfg.save")}</button>
          <button type="button" className="ux-btn" disabled={busy} onClick={resetTexts}>{t("adm.f24.cfg.resetText")}</button>
        </div>
      </div>
    </Section>
  );
}
