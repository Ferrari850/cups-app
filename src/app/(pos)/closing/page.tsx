import Link from "next/link";
import { getSession } from "@/lib/session";
import { addDays, dubaiDate, fmtAED, fmtDay, fmtNum } from "@/lib/format";
import { missingTable } from "@/lib/pos";
import { localName } from "@/lib/i18n";
import { DbUpdateNeeded } from "@/components/db-update";
import { Empty, Notice, PageHeader, Panel, Stat, StatStrip } from "@/components/ui";
import { Icon } from "@/components/icons";

type Summary = {
  orders: number;
  sales: number;
  refunds: { orders: number; amount: number };
  by_channel: { code: string; name: string; name_ar: string | null; table_qr: boolean; orders: number; sales: number }[];
  by_method: { method: string; amount: number }[];
};

/**
 * The night closing: the day's income per sales channel and per payment method, for every account.
 * Totals only (no orders, items, costs or margins), from the closing_summary database function,
 * which also limits staff to today and yesterday.
 */
export default async function ClosingPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { supabase, t, locale, isManager } = await getSession();
  const today = dubaiDate();
  const sp = await searchParams;
  const asked = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) && sp.day <= today ? sp.day : today;
  const day = isManager || asked >= addDays(today, -1) ? asked : today;
  const canGoBack = isManager || day === today;

  const { data, error } = await supabase.rpc("closing_summary", { p_day: day });
  if (missingTable(error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  // Any other failure goes to the error screen, which offers Try again.
  if (error) throw new Error(error.message);
  const s = data as Summary | null;

  const dayLabel = day === today ? t.today : day === addDays(today, -1) ? t.yesterday : fmtDay(day, locale);
  const methodLabel = (m: string) => (m === "cash" ? t.pay_cash : m === "card" ? t.pay_card : m === "app" ? t.pay_app : m);
  const methods = ["cash", "card", "app"].map((m) => ({ method: m, amount: Number(s?.by_method.find((x) => x.method === m)?.amount ?? 0) }));
  const channels = (s?.by_channel ?? []).map((c) => ({
    key: `${c.code}-${c.table_qr}`,
    name: c.table_qr ? t.closingTableQr : localName(c, locale),
    orders: Number(c.orders),
    sales: Number(c.sales),
  }));

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={t.closing}
        subtitle={<span className="num">{fmtDay(day, locale)}</span>}
        action={
          <>
            <div className="seg">
              {canGoBack ? (
                <Link href={`/closing?day=${addDays(day, -1)}`} className="seg-item min-w-11 justify-center" aria-label={t.prevDay} data-tip={t.prevDay}>
                  <span className="inline-block rtl:rotate-180" aria-hidden>‹</span>
                </Link>
              ) : null}
              <span className="seg-item seg-on num">{dayLabel}</span>
              {day < today && (
                <Link href={`/closing?day=${addDays(day, 1)}`} className="seg-item min-w-11 justify-center" aria-label={t.nextDay} data-tip={t.nextDay}>
                  <span className="inline-block rtl:rotate-180" aria-hidden>›</span>
                </Link>
              )}
            </div>
            <Link href={`/closing?day=${day}`} prefetch={false} className="btn-secondary">
              <Icon size="sm" name="swap" /> {t.closingRefresh}
            </Link>
          </>
        }
      />

      <div className="space-y-4">
          <p className="text-sm text-bean-600">{t.closingIntro}</p>
          <StatStrip lead cols={3}>
            <Stat label={t.closingTotal} value={fmtAED(s?.sales ?? 0, locale)} />
            <Stat label={t.orders} value={fmtNum(s?.orders ?? 0, locale, 0)} />
            <Stat
              label={t.refunds}
              value={fmtAED(s?.refunds.amount ?? 0, locale)}
              note={s?.refunds.orders ? t.closingOrdersN.replace("{n}", fmtNum(s.refunds.orders, locale, 0)) : undefined}
            />
          </StatStrip>

          {channels.length === 0 ? (
            <Empty title={t.closingEmpty} />
          ) : (
            <div className="grid gap-4 @2xl:grid-cols-2">
              <Panel title={t.closingChannels}>
                <dl className="divide-y divide-line-soft">
                  {channels.map((c) => (
                    <div key={c.key} className="flex min-h-11 items-center justify-between gap-3 py-2">
                      <dt className="min-w-0">
                        <div className="truncate font-medium">{c.name}</div>
                        <div className="num text-xs text-bean-600">{t.closingOrdersN.replace("{n}", fmtNum(c.orders, locale, 0))}</div>
                      </dt>
                      <dd className="num shrink-0 font-semibold">{fmtAED(c.sales, locale)}</dd>
                    </div>
                  ))}
                  <div className="flex min-h-11 items-center justify-between gap-3 pt-3">
                    <dt className="font-semibold">{t.total}</dt>
                    <dd className="num font-bold">{fmtAED(s?.sales ?? 0, locale)}</dd>
                  </div>
                </dl>
              </Panel>
              <Panel title={t.closingPayments}>
                <dl className="divide-y divide-line-soft">
                  {methods.map((m) => (
                    <div key={m.method} className="flex min-h-11 items-center justify-between gap-3 py-2">
                      <dt className="font-medium">{methodLabel(m.method)}</dt>
                      <dd className="num shrink-0 font-semibold">{fmtAED(m.amount, locale)}</dd>
                    </div>
                  ))}
                  <div className="flex min-h-11 items-center justify-between gap-3 pt-3">
                    <dt className="font-semibold">{t.total}</dt>
                    <dd className="num font-bold">{fmtAED(methods.reduce((a, m) => a + m.amount, 0), locale)}</dd>
                  </div>
                </dl>
              </Panel>
            </div>
          )}

          <Notice tone="info">
            {t.closingCheck}
            {!isManager && <> {t.closingStaffDays}</>}
          </Notice>
      </div>
    </div>
  );
}
