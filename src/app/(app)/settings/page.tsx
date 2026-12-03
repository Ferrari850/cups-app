import { requireManager } from "@/lib/session";
import { missingTable, type Settings } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { PageHeader } from "@/components/ui";
import SubmitButton from "@/components/submit-button";
import { saveSettings } from "./actions";
import TestPrint from "./test-print";
import DevicePrinter from "./device-printer";
import { EMIRATES, validTrn, type VatSettings } from "@/lib/finance";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { supabase, t } = await requireManager();
  const sp = await searchParams;
  const [{ data, error }, menu] = await Promise.all([
    supabase.from("cafe_settings").select("*").maybeSingle(),
    supabase.from("menu_items").select("category").eq("active", true),
  ]);
  const categories = [...new Set((menu.data ?? []).map((m) => m.category as string | null).filter((c): c is string => !!c))].sort();
  if (missingTable(error) || !data) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  const s = data as Settings & VatSettings;
  const F = ({ k, label, dir, mode }: { k: keyof (Settings & VatSettings); label: string; dir?: "rtl" | "ltr"; mode?: "decimal" }) => (
    <label className="block">
      <span className="label">{label}</span>
      <input name={k} defaultValue={(s[k] as string | number | null | undefined) ?? ""} dir={dir} inputMode={mode} className={`input ${mode ? "num" : ""}`} />
    </label>
  );
  return (
    <>
      <PageHeader title={t.posSettings} back="/more" />
      {sp.saved && <p className="notice-success mb-3">✓ {t.saved}</p>}
      <form action={saveSettings} className="space-y-4">
        <section className="card space-y-3">
          <h2 className="eyebrow">{t.receiptHeader}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <F k="name" label={t.cafeName} />
            <F k="name_ar" label={t.nameAr} dir="rtl" />
            <F k="address" label={t.address} />
            <F k="address_ar" label={`${t.address} (AR)`} dir="rtl" />
            <F k="phone" label={t.phone} dir="ltr" />
            <F k="trn" label={t.trn} dir="ltr" />
            <F k="invoice_prefix" label={t.invoicePrefix} dir="ltr" />
            <F k="receipt_footer" label={t.receiptFooter} />
            <F k="receipt_footer_ar" label={`${t.receiptFooter} (AR)`} dir="rtl" />
          </div>
          <p className="muted text-xs">{t.trnHint}</p>
        </section>
        {s.vat_emirate !== undefined && (
          <section id="vat" className="card scroll-mt-24 space-y-3">
            <h2 className="eyebrow">{t.vatSettings}</h2>
            {!validTrn(s.trn) && <p className="notice-warning p-2 text-sm">{s.trn ? t.trnInvalid : t.trnMissing}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <F k="legal_name" label={t.legalName} />
              <label className="block">
                <span className="label">{t.vatEmirate}</span>
                <select name="vat_emirate" defaultValue={s.vat_emirate} className="input">
                  {EMIRATES.map((e) => <option key={e} value={e}>{t[`em_${e}`]}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="label">{t.vatPeriodLbl}</span>
                <select name="vat_period" defaultValue={s.vat_period} className="input">
                  <option value="quarterly">{t.per_quarterly}</option>
                  <option value="monthly">{t.per_monthly}</option>
                </select>
              </label>
              <label className="block">
                <span className="label">{t.vatFirstMonth}</span>
                <select name="vat_first_month" defaultValue={String(s.vat_first_month)} className="input">
                  {([1, 2, 3] as const).map((m) => <option key={m} value={m}>{t[`fm_${m}`]}</option>)}
                </select>
              </label>
            </div>
            <p className="muted text-xs">{t.vatSettingsHint}</p>
          </section>
        )}
        <section className="card space-y-3">
          <h2 className="eyebrow">{t.costRules}</h2>
          <div className="grid grid-cols-2 gap-3">
            <F k="target_cost_pct" label={t.targetCostPct} mode="decimal" />
            <F k="margin_alert_pct" label={t.marginAlertPct} mode="decimal" />
          </div>
        </section>
        {s.draw_enabled !== undefined && (
          <section className="card space-y-3">
            <h2 className="eyebrow">{t.prizeDraw}</h2>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="draw_enabled" defaultChecked={s.draw_enabled} /> {t.drawEnabled}
            </label>
            <F k="draw_min_total" label={t.drawMinTotal} mode="decimal" />
          </section>
        )}
        {s.stamps_per_reward !== undefined && (
          <section id="stamps" className="card scroll-mt-24 space-y-3">
            <h2 className="eyebrow">{t.stampCardSettings}</h2>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="loyalty_enabled" defaultChecked={s.loyalty_enabled} /> {t.loyaltyEnabled}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <F k="stamps_per_reward" label={t.stampsPerReward} mode="decimal" />
              <F k="birthday_gift_days" label={t.birthdayGiftDays} mode="decimal" />
            </div>
            <div>
              <span className="label">{t.stampCategories}</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {[...new Set([...categories, ...(s.stamp_categories ?? [])])].map((c) => (
                  <label key={c} className="flex items-center gap-2 rounded-xl bg-bean-50 px-2 py-1.5 text-sm">
                    <input type="checkbox" name="stamp_categories" value={c} defaultChecked={(s.stamp_categories ?? []).includes(c)} /> {c}
                  </label>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="birthday_messages" defaultChecked={s.birthday_messages} /> {t.birthdayMessagesOn}
            </label>
            <p className="muted text-xs">{t.stampSettingsHint}</p>
            <a href="/settings/wallet" className="btn-secondary btn-sm">
              {t.walletCard} <span className="inline-block rtl:-scale-x-100" aria-hidden>→</span>
            </a>
          </section>
        )}
        <section className="card space-y-3">
          <h2 className="eyebrow">{t.wifiPrinter}</h2>
          <F k="printer_ip" label={t.printerIp} dir="ltr" />
          <p className="muted text-xs">{t.printerHint}</p>
          {s.printer_ip && <TestPrint ip={s.printer_ip} labels={{ test: t.testPrint, ok: t.printed, fail: t.printFailed, sending: t.printing }} />}
        </section>
        <SubmitButton className="btn-primary w-full">{t.save}</SubmitButton>
      </form>
      <DevicePrinter t={t} hasWifi={!!s.printer_ip} />
    </>
  );
}
