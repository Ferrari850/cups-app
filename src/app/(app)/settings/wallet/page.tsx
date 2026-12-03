import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import SubmitButton from "@/components/submit-button";
import { createServiceClient } from "@/lib/supabase/server";
import { missingTable } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { appleReady, googleReady, walletConfig } from "@/lib/wallet/config";
import { certInfo } from "@/lib/wallet/apple";
import { makeAppleRequest, messageAllCards, saveAppleIds, saveGoogle, uploadAppleCert } from "./actions";

export const dynamic = "force-dynamic";

const Step = ({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) => (
  <div className="flex gap-3">
    <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-success text-on-status" : "bg-accent-soft text-accent-ink"}`}>
      {done ? "✓" : n}
    </span>
    <div className="min-w-0 flex-1 space-y-2">
      <div className="font-semibold">{title}</div>
      {children}
    </div>
  </div>
);

/** Settings > Wallet card: connect Apple Wallet and Google Wallet. Owner only. */
export default async function WalletSettings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; detail?: string }> }) {
  const { isOwner, t } = await getSession();
  if (!isOwner) redirect("/settings");
  const sp = await searchParams;
  const db = createServiceClient();
  const probe = await db.from("wallet_config").select("id").limit(1);
  if (missingTable(probe.error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  const [cfg, s, reg, goo] = await Promise.all([
    walletConfig(true),
    db.from("cafe_settings").select("wallet_message").maybeSingle(),
    db.from("wallet_registrations").select("customer_id", { count: "exact", head: true }),
    db.from("customers").select("id", { count: "exact", head: true }).not("google_wallet_at", "is", null),
  ]);
  const cert = cfg.apple_cert_pem ? certInfo(cfg.apple_cert_pem, cfg.apple_key_pem) : null;
  const apple = appleReady(cfg);
  const google = googleReady(cfg);
  const err = sp.err ? ((t as Record<string, string>)[`walletErr_${sp.err}`] ?? t.error) : null;

  return (
    <>
      <PageHeader title={t.walletCard} back="/settings#stamps" />
      {sp.ok && <p className="notice-success mb-3">✓ {t.saved}</p>}
      {err && (
        <p className="notice-danger mb-3">
          {err}
          {sp.detail && <span className="mt-1 block text-xs">{sp.detail}</span>}
        </p>
      )}
      <p className="muted mb-3 text-sm">{t.walletIntro}</p>

      <div className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        <section id="apple" className="card scroll-mt-24 space-y-4">
          <h2 className="eyebrow">
            Apple Wallet {apple ? <span className="text-success-ink">· ✓ {t.walletReady}</span> : null}
          </h2>

          <Step n={1} done={!!(cfg.apple_team_id && cfg.apple_pass_type_id)} title={t.walletStepIds}>
            <form action={saveAppleIds} className="space-y-2">
              <div className="grid grid-cols-1 gap-2 @sm:grid-cols-2 [&_input]:min-w-0">
                <label className="block">
                  <span className="label">Team ID</span>
                  <input name="team" defaultValue={cfg.apple_team_id ?? "ULZ562PCJB"} dir="ltr" className="input num" required />
                </label>
                <label className="block">
                  <span className="label">Pass Type ID</span>
                  <input name="pass_type" defaultValue={cfg.apple_pass_type_id ?? "pass.com.cups.stamps"} dir="ltr" className="input" required />
                </label>
              </div>
              <SubmitButton className="btn-secondary btn-sm">{t.save}</SubmitButton>
            </form>
          </Step>

          <Step n={2} done={!!cfg.apple_csr_pem} title={t.walletStepCsr}>
            <p className="muted text-xs">{t.walletCsrHint}</p>
            <div className="flex flex-wrap gap-2">
              {cfg.apple_csr_pem && (
                <a href="/settings/wallet/csr" className="btn-primary btn-sm">
                  ⬇ {t.walletDownloadCsr}
                </a>
              )}
              <form action={makeAppleRequest}>
                <SubmitButton className="btn-secondary btn-sm" confirmText={cfg.apple_cert_pem ? t.walletNewKeyConfirm : undefined}>
                  {cfg.apple_csr_pem ? t.walletNewCsr : t.walletMakeCsr}
                </SubmitButton>
              </form>
            </div>
          </Step>

          <Step n={3} done={!!cert?.matchesKey} title={t.walletStepCert}>
            <p className="muted text-xs">{t.walletCertHint}</p>
            {cert && (
              <p className="text-sm">
                {cert.matchesKey ? "✓" : "✕"} {cert.passTypeId} · {t.walletValidUntil} {cert.validUntil.slice(0, 10)}
              </p>
            )}
            <form action={uploadAppleCert} className="flex flex-wrap items-center gap-2">
              <input type="file" name="cert" accept=".cer,.pem,.crt" required aria-label={t.walletStepCert} className="text-sm" disabled={!cfg.apple_csr_pem} />
              <SubmitButton className="btn-secondary btn-sm">{t.walletUpload}</SubmitButton>
            </form>
          </Step>
          {apple && <p className="text-sm text-success-ink">✓ {t.walletIphonesCount.replace("{n}", String(reg.count ?? 0))}</p>}
        </section>

        <section id="google" className="card scroll-mt-24 space-y-3">
          <h2 className="eyebrow">
            Google Wallet {google ? <span className="text-success-ink">· ✓ {t.walletReady}</span> : null}
          </h2>
          <p className="muted text-xs">{t.walletGoogleHint}</p>
          <form action={saveGoogle} className="space-y-2">
            <label className="block">
              <span className="label">Issuer ID</span>
              <input name="issuer" defaultValue={cfg.google_issuer_id ?? ""} inputMode="numeric" dir="ltr" className="input num" required />
            </label>
            <label className="block">
              <span className="label">{t.walletGoogleKey}</span>
              <input type="file" name="key" accept=".json,application/json" className="text-sm" />
              {cfg.google_service_account && <span className="muted mt-1 block text-xs">✓ {cfg.google_service_account.client_email}</span>}
            </label>
            <SubmitButton className="btn-secondary btn-sm">{t.walletGoogleSave}</SubmitButton>
          </form>
          {google && <p className="text-sm text-success-ink">✓ {t.walletGoogleCount.replace("{n}", String(goo.count ?? 0))}</p>}
        </section>

        {(apple || google) && (
          <section id="message" className="card scroll-mt-24 space-y-3 lg:col-span-2">
            <h2 className="eyebrow">{t.walletMessageAll}</h2>
            <form action={messageAllCards} className="space-y-2">
              <input name="message" maxLength={140} defaultValue={s.data?.wallet_message ?? ""} placeholder={t.walletMessagePh} className="input" />
              <p className="muted text-xs">{t.walletMessageAllHint}</p>
              <SubmitButton className="btn-primary btn-sm">{t.walletMessageSend}</SubmitButton>
            </form>
          </section>
        )}
      </div>
    </>
  );
}
