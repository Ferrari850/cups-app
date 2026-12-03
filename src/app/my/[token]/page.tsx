import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale } from "@/lib/session";
import { getDict, localName } from "@/lib/i18n";
import { fmtAED, fmtDate } from "@/lib/format";
import { birthdayLabel, freeDrinks } from "@/lib/customers";
import LangToggle from "@/components/lang-toggle";
import StampDots from "@/components/stamp-card";
import SubmitButton from "@/components/submit-button";
import { Icon } from "@/components/icons";
import WalletButtons from "@/components/wallet-buttons";
import { deleteMyData, saveMyProfile } from "../actions";
import { getMe } from "../data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stamp card", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Heading of a folded section: tap to open or close. */
function Fold({ title }: { title: string }) {
  return (
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
      <h2 className="h2">{title}</h2>
      <Icon name="chevron" className="rotate-90 text-bean-400 transition-transform group-open:-rotate-90" />
    </summary>
  );
}

type MyOrder = {
  id: string;
  invoice_no: number;
  total: number;
  status: string;
  created_at: string;
  taken_at: string | null;
  order_lines: { name: string; name_ar: string | null; qty: number }[];
};

/** The customer's own page: stamp card, receipts, profile. Opened from their private link (no password). */
export default async function MyCard({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ saved?: string; confirm?: string }> }) {
  const [{ token }, sp, locale] = await Promise.all([params, searchParams, getLocale()]);
  const got = await getMe(token);
  if (!got) notFound();
  const { db, me, settings } = got;
  const t = getDict(locale);
  const per = Number(settings?.stamps_per_reward ?? 9);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  const gift = !!me.birthday_gift_until && me.birthday_gift_until >= today;
  const free = freeDrinks({ free_drinks: Math.floor(me.stamps / per), birthday_gift: gift });
  const { data } = await db
    .from("orders")
    .select("id, invoice_no, total, status, created_at, taken_at, order_lines(name, name_ar, qty)")
    .eq("customer_id", me.id)
    .order("created_at", { ascending: false })
    .limit(30);
  const orders = (data ?? []) as MyOrder[];
  const cafe = (locale === "ar" && settings?.name_ar) || settings?.name || "CUPS";
  const save = saveMyProfile.bind(null, token);
  const forget = deleteMyData.bind(null, token);

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3">
        <div>
          <div className="eyebrow">{cafe}</div>
          <h1 className="h1">{me.name ? t.myHello.replace("{name}", me.name) : t.myStampCard}</h1>
        </div>
        <LangToggle locale={locale} label={t.switchLang} className="btn-secondary btn-sm" />
      </header>

      {gift && (
        <p className="card bg-accent-soft text-center font-bold text-accent-ink">
          🎂 {t.myBirthdayGift.replace("{date}", fmtDate(me.birthday_gift_until!, locale, { day: "numeric", month: "long" }))}
        </p>
      )}

      <section className="card space-y-3">
        <div className="flex items-end justify-between">
          <h2 className="h2">{t.myStampCard}</h2>
          <span className="num font-bold text-accent-ink">{me.stamps % per} / {per}</span>
        </div>
        <StampDots filled={me.stamps % per} total={per} size="lg" />
        <p className="text-sm">
          {free > 0 ? (
            <b className="text-success-ink">
              <Icon size="sm" name="gift" className="inline" /> {t.myFreeDrinks.replace("{n}", String(free))}
            </b>
          ) : (
            t.myMoreStamps.replace("{n}", String(per - (me.stamps % per)))
          )}
        </p>
        <p className="muted text-xs">{t.myHowStamps.replace("{n}", String(per))}</p>
        <WalletButtons token={token} t={t} locale={locale} />
      </section>

      <section className="card space-y-2">
        <h2 className="h2">{t.myReceipts}</h2>
        {orders.length === 0 ? (
          <p className="muted text-sm">{t.myNoReceipts}</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/my/${token}/receipts/${o.id}`} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{fmtDate(o.taken_at ?? o.created_at, locale, { day: "numeric", month: "short", year: "numeric" })}</div>
                    <div className="muted truncate text-xs">{o.order_lines.map((l) => `${l.qty}× ${localName(l, locale)}`).join(", ")}</div>
                  </div>
                  <div className="num text-sm font-bold">{o.status === "cancelled" ? t.myRefunded : fmtAED(o.total, locale)}</div>
                  <Icon size="sm" name="chevron" className="text-bean-400 rtl:rotate-180" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Folded away to keep the page simple; opens by itself after saving. */}
      <details className="card group space-y-3" open={!!sp.saved}>
        <Fold title={t.myProfile} />
        {sp.saved && <p className="text-sm font-semibold text-success-ink">✓ {t.saved}</p>}
        <form action={save} className="space-y-3">
          <label className="block">
            <span className="label">{t.myName} <span className="muted">({t.optional})</span></span>
            <input name="name" defaultValue={me.name ?? ""} maxLength={60} autoComplete="given-name" className="input" />
          </label>
          <div>
            <span className="label">{t.myBirthday} <span className="muted">({t.optional})</span></span>
            <div className="grid grid-cols-2 gap-2">
              <select name="birth_day" defaultValue={me.birth_day ?? ""} className="input" aria-label={t.myDay}>
                <option value="">{t.myDay}</option>
                {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
              </select>
              <select name="birth_month" defaultValue={me.birth_month ?? ""} className="input" aria-label={t.myMonth}>
                <option value="">{t.myMonth}</option>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, i, 1)))}
                  </option>
                ))}
              </select>
            </div>
            <p className="muted mt-1 text-xs">{t.myBirthdayHint}</p>
          </div>
          <label className="block">
            <span className="label">{t.language}</span>
            <select name="locale" defaultValue={me.locale} className="input">
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </label>
          <fieldset className="space-y-2 rounded-2xl bg-bean-50 p-3">
            <legend className="sr-only">{t.myMessages}</legend>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="birthday_messages" defaultChecked={me.birthday_messages} className="mt-0.5" />
              <span>{t.myBirthdayMsg}</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="offers_messages" defaultChecked={me.offers_messages} className="mt-0.5" />
              <span>{t.myOffersMsg}</span>
            </label>
          </fieldset>
          <SubmitButton className="btn-primary w-full">{t.save}</SubmitButton>
        </form>
        {me.birth_month && me.birth_day && (
          <p className="muted text-xs">{t.myBirthdaySaved.replace("{date}", birthdayLabel(me.birth_month, me.birth_day, locale) ?? "")}</p>
        )}
      </details>

      <details id="delete" className="card group space-y-2" open={!!sp.confirm}>
        <Fold title={t.myPrivacy} />
        <p className="muted text-sm">{t.myPrivacyText}</p>
        <form action={forget} className="space-y-2">
          <label className={`flex items-start gap-2 text-sm ${sp.confirm ? "font-semibold text-danger-ink" : ""}`}>
            <input type="checkbox" name="sure" className="mt-0.5" />
            <span>{t.myDeleteSure}</span>
          </label>
          <SubmitButton className="btn-secondary w-full text-danger-ink">{t.myDelete}</SubmitButton>
        </form>
      </details>

      <p className="muted text-center text-xs">{t.myKeepLink}</p>
    </main>
  );
}
