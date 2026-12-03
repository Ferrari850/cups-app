import Link from "next/link";
import { notFound } from "next/navigation";
import { requireManager } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import SubmitButton from "@/components/submit-button";
import StampDots from "@/components/stamp-card";
import CardQr from "@/components/card-qr";
import { dubaiDate, fmtAED, fmtDate, fmtTime } from "@/lib/format";
import { birthdayLabel, formatPhone } from "@/lib/customers";
import { messagingReady } from "@/lib/messaging";
import { deleteCustomer, giveStamps, resendLink, sendWalletMessage } from "../actions";
import { createServiceClient } from "@/lib/supabase/server";
import { appleReady, googleReady, walletConfig } from "@/lib/wallet/config";

export const dynamic = "force-dynamic";

type Event = { id: string; kind: string; stamps: number; note: string | null; order_id: string | null; created_at: string };
type Order = { id: string; invoice_no: number; total: number; status: string; created_at: string };
type Message = { id: string; kind: string; status: string; error: string | null; created_at: string };

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ given?: string; err?: string; msg?: string; wmsg?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase, t, locale } = await requireManager();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ data: c }, ev, ord, msgs, st] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).maybeSingle(),
    supabase.from("stamp_events").select("id, kind, stamps, note, order_id, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("orders").select("id, invoice_no, total, status, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("customer_messages").select("id, kind, status, error, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(10),
    supabase.from("cafe_settings").select("stamps_per_reward").maybeSingle(),
  ]);
  if (!c) notFound();
  const wcfg = await walletConfig();
  const walletOn = appleReady(wcfg) || googleReady(wcfg);
  const { count: iphones } = walletOn
    ? await createServiceClient().from("wallet_registrations").select("device_id", { count: "exact", head: true }).eq("customer_id", id)
    : { count: 0 };
  const per = Number(st.data?.stamps_per_reward ?? 9);
  const gift = c.birthday_gift_until && c.birthday_gift_until >= dubaiDate();
  const events = (ev.data ?? []) as Event[];
  const orders = (ord.data ?? []) as Order[];
  const messages = (msgs.data ?? []) as Message[];
  const kindLabel = (k: string) => (t as Record<string, string>)[`stampKind_${k}`] ?? k;

  return (
    <>
      <PageHeader title={c.name ?? formatPhone(c.phone)} back="/customers" />
      {sp.given && <p className="notice-success mb-3">✓ {t.stampsGiven.replace("{n}", sp.given)}</p>}
      {sp.err && <p className="notice-danger mb-3">{t.error}</p>}
      {sp.wmsg && <p className="notice-success mb-3">✓ {t.walletMessageSent}</p>}
      {sp.msg && <p className="card mb-3">{sp.msg === "sent" ? `✓ ${t.linkSent}` : sp.msg === "off" ? t.messagesOff : t.linkNotSent}</p>}

      <div className="grid items-start gap-4 @3xl:grid-cols-2">
        <section className="card space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <a href={`tel:+${c.phone.replace(/^\+/, "")}`} dir="ltr" className="num block font-bold text-accent-ink">{formatPhone(c.phone)}</a>
              <div className="muted text-sm">
                {t.stampVisits.replace("{n}", String(c.visits))} · {t.customerSince} {fmtDate(c.created_at, locale)}
              </div>
              {c.birth_month && <div className="text-sm">🎂 {birthdayLabel(c.birth_month, c.birth_day, locale)}</div>}
            </div>
            <div className="text-end">
              <div className="num text-2xl font-semibold">{c.stamps % per}/{per}</div>
              {c.stamps >= per && <div className="text-sm font-semibold text-success-ink">{t.freeDrinksLeft.replace("{n}", String(Math.floor(c.stamps / per)))}</div>}
            </div>
          </div>
          <StampDots filled={c.stamps % per} total={per} />
          {gift && <p className="notice-success font-semibold">🎁 {t.birthdayGiftUntil.replace("{date}", fmtDate(c.birthday_gift_until, locale))}</p>}
          <p className="muted text-xs">
            {c.birthday_messages ? t.saysYesBirthday : t.saysNoBirthday} · {c.offers_messages ? t.saysYesOffers : t.saysNoOffers}
          </p>
        </section>

        <section className="card space-y-3">
          <h2 className="eyebrow">{t.bonusStamps}</h2>
          <form action={giveStamps} className="space-y-2">
            <input type="hidden" name="id" value={c.id} />
            <div className="grid grid-cols-[6rem_1fr] gap-2">
              <input name="stamps" type="number" aria-label={t.bonusStamps} min={-50} max={50} defaultValue={2} required className="input num" />
              <input name="note" placeholder={t.bonusNote} aria-label={t.bonusNote} className="input" />
            </div>
            <p className="muted text-xs">{t.bonusHint}</p>
            <SubmitButton className="btn-primary w-full">{t.giveStamps}</SubmitButton>
          </form>
          <div className="flex flex-wrap gap-2 border-t border-line-soft pt-3">
            <CardQr t={t} customerId={c.id} className="w-full" />
            {messagingReady() && (
              <form action={resendLink}>
                <input type="hidden" name="id" value={c.id} />
                <SubmitButton className="btn-secondary btn-sm">{t.sendLink}</SubmitButton>
              </form>
            )}
            <form action={deleteCustomer}>
              <input type="hidden" name="id" value={c.id} />
              <SubmitButton className="btn-secondary btn-sm text-danger-ink" confirmText={t.customerDeleteConfirm}>{t.customerDelete}</SubmitButton>
            </form>
          </div>
        </section>

        {walletOn && (
          <section className="card space-y-3">
            <h2 className="eyebrow">{t.walletCard}</h2>
            <p className="text-sm">
              {iphones ? `✓ ${t.walletOnIphones.replace("{n}", String(iphones))}` : t.walletNotOnIphone}
              {c.google_wallet_at && <> · ✓ {t.walletGoogleOpened}</>}
            </p>
            <form action={sendWalletMessage} className="space-y-2">
              <input type="hidden" name="id" value={c.id} />
              <input name="message" maxLength={140} defaultValue={c.wallet_message ?? ""} placeholder={t.walletMessagePh} className="input" />
              <p className="muted text-xs">{t.walletMessageHint}</p>
              <SubmitButton className="btn-secondary btn-sm">{t.walletMessageSend}</SubmitButton>
            </form>
          </section>
        )}

        <section className="card">
          <h2 className="eyebrow mb-2">{t.stampHistory}</h2>
          {events.length === 0 ? (
            <p className="muted text-sm">{t.none}</p>
          ) : (
            <ul className="divide-y divide-line-soft text-sm">
              {events.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <div className="font-medium">{kindLabel(e.kind)}{e.note && <span className="muted"> · {e.note}</span>}</div>
                    <div className="muted text-xs">{fmtDate(e.created_at, locale)} {fmtTime(e.created_at, locale)}</div>
                  </div>
                  <span className={`num font-bold ${e.stamps < 0 ? "text-danger-ink" : "text-success-ink"}`}>{e.stamps > 0 ? `+${e.stamps}` : e.stamps || "🎁"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2 className="eyebrow mb-2">{t.myReceipts}</h2>
          {orders.length === 0 ? (
            <p className="muted text-sm">{t.none}</p>
          ) : (
            <ul className="divide-y divide-line-soft text-sm">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link href={`/orders/${o.id}`} className="flex justify-between gap-2 py-2">
                    <span className="num">#{o.invoice_no} · {fmtDate(o.created_at, locale)}</span>
                    <span className="num font-semibold">{o.status === "cancelled" ? t.myRefunded : fmtAED(o.total, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {messages.length > 0 && (
            <>
              <h2 className="eyebrow mb-2 mt-4">{t.messagesSent}</h2>
              <ul className="space-y-1 text-xs">
                {messages.map((m) => (
                  <li key={m.id} className="flex justify-between gap-2">
                    <span>{kindLabel(`msg_${m.kind}`)} · {fmtDate(m.created_at, locale)}</span>
                    <span className={m.status === "sent" ? "text-success-ink" : "text-danger-ink"} title={m.error ?? ""}>{m.status === "sent" ? "✓" : "✕"}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </>
  );
}
