import Link from "next/link";
import { requireManager } from "@/lib/session";
import { fmtAED, fmtNum } from "@/lib/format";
import { localName } from "@/lib/i18n";
import { missingTable } from "@/lib/pos";
import { freeDrinkRows, profit, reportRange, type Report } from "@/lib/reports";
import { DbUpdateNeeded } from "@/components/db-update";
import { BarChart, PageHeader, Panel, Stat, StatStrip } from "@/components/ui";
import Collapsible from "@/components/collapsible";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const { supabase, t, locale } = await requireManager();
  const r = reportRange(await searchParams);
  const { data, error } = await supabase.rpc("sales_report", { p_from: r.from, p_to: r.to });
  if (missingTable(error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  if (error) return <p className="notice-danger">{error.message}</p>;
  const rep = data as Report;
  const tot = rep.totals;
  const net = Number(tot.sales) - Number(tot.vat);
  const foodPct = net > 0 ? (Number(tot.cost) / net) * 100 : null;
  const presets = [
    ["today", t.today],
    ["yesterday", t.yesterday],
    ["7d", t.last7days],
    ["month", t.thisMonth],
    ["30d", t.last30days],
  ];
  const qs = `from=${r.from}&to=${r.to}`;

  return (
    <>
      <PageHeader title={t.reports} back="/more" />
      <div className="mb-4 flex flex-col gap-2 @4xl:flex-row @4xl:items-center @4xl:justify-between">
      <div className="seg overflow-x-auto">
        {presets.map(([k, label]) => (
          <Link key={k} href={`/reports?range=${k}`} className={`seg-item shrink-0 ${r.range === k ? "seg-on" : ""}`}>
            {label}
          </Link>
        ))}
      </div>
      <form className="flex flex-wrap items-end gap-2">
        <input type="date" name="from" aria-label={t.from} defaultValue={r.from} className="input w-auto" />
        <input type="date" name="to" aria-label={t.to} defaultValue={r.to} className="input w-auto" />
        <button className="btn-secondary">{t.show}</button>
        <a href={`/api/reports/export?${qs}&kind=items`} className="btn-secondary">⬇ {t.exportItems}</a>
        <a href={`/api/reports/export?${qs}&kind=orders`} className="btn-secondary">⬇ {t.exportOrders}</a>
      </form>
      </div>

      <div className="mb-2">
      <StatStrip>
        <Kpi label={t.sales} value={fmtAED(tot.sales, locale)} sub={`${fmtNum(tot.orders, locale)} ${t.ordersWord}`} />
        <Kpi label={t.avgTicket} value={tot.orders ? fmtAED(Number(tot.sales) / Number(tot.orders), locale) : "–"} />
        <Kpi label={t.foodCost} value={foodPct != null ? `${foodPct.toFixed(1)}%` : "–"} sub={fmtAED(tot.cost, locale)} />
        <Kpi label={t.profitAfterCosts} value={fmtAED(profit(tot), locale)} sub={`${t.commission} ${fmtAED(tot.commission, locale)}`} />
      </StatStrip>
      </div>
      <p className="mb-4 px-1 text-xs text-bean-600 num">
        {t.vatCollected} {fmtAED(tot.vat, locale)}
        {Number(rep.refunds.orders) > 0 && <> · {t.refunds} {rep.refunds.orders} ({fmtAED(rep.refunds.amount, locale)})</>}
      </p>

      <div className="grid gap-4 @3xl:grid-cols-2 @7xl:grid-cols-3">
        <Panel title={t.byChannel}>
          <table className="w-full text-sm">
            <thead className="text-xs text-bean-600">
              <tr><th className="text-start">{t.channel}</th><th className="text-end">{t.sales}</th><th className="text-end">{t.profitAfterCosts}</th></tr>
            </thead>
            <tbody>
              {rep.by_channel.map((c) => (
                <tr key={c.code} className="border-t border-line-soft">
                  <td className="py-1.5">{localName(c, locale)} <span className="muted num text-xs">({c.orders})</span></td>
                  <td className="num text-end">{fmtAED(c.sales, locale)}</td>
                  <td className="num text-end">{fmtAED(profit(c), locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title={t.byPayment}>
          <ul className="divide-y divide-line-soft text-sm">
            {rep.by_method.map((m) => (
              <li key={m.method} className="flex justify-between py-1.5">
                <span>{t[`pay_${m.method}` as "pay_cash"]}</span>
                <span className="num font-medium">{fmtAED(m.amount, locale)}</span>
              </li>
            ))}
          </ul>
        </Panel>

        {rep.free_drinks && (
          <Panel title={t.freeDrinksGiven}>
            {rep.free_drinks.length === 0 ? (
              <p className="muted text-sm">{t.freeDrinksNone}</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-xs text-bean-600">
                  <tr><th className="text-start">{t.item}</th><th className="text-end">{t.qty}</th><th className="text-end">{t.freeDrinkCost}</th></tr>
                </thead>
                <tbody>
                  {freeDrinkRows(rep.free_drinks).map((f) => (
                    <tr key={f.key} className="border-t border-line-soft">
                      <td className="py-1.5">{f.kind === "stamp" ? t.stampCardFree : t.appReward.replace("{name}", localName(f, locale))}</td>
                      <td className="num text-end">{fmtNum(f.qty, locale)}</td>
                      <td className="num text-end">{fmtAED(f.cost, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        )}

        <Panel title={t.byHour} className="@3xl:col-span-2 @7xl:col-span-1">
          <BarChart
            label={t.byHour}
            height="h-32"
            every={3}
            data={Array.from({ length: 24 }, (_, h) => {
              const x = rep.by_hour.find((r) => r.hour === h);
              return { key: String(h), label: `${h}:00`, value: Number(x?.sales ?? 0), title: x ? `${fmtAED(x.sales, locale)} · ${x.orders}` : "" };
            })}
          />
        </Panel>

        <Collapsible title={t.byItem} className="@3xl:col-span-2" aside={<span className="num">{rep.by_item.length}</span>}>
          <table className="w-full text-sm">
            <thead className="text-xs text-bean-600">
              <tr><th className="text-start">{t.item}</th><th className="text-end">{t.qty}</th><th className="text-end">{t.sales}</th><th className="text-end">{t.foodCost}</th></tr>
            </thead>
            <tbody>
              {rep.by_item.map((i) => {
                const pct = Number(i.sales) > 0 ? (Number(i.cost) / (Number(i.sales) / 1.05)) * 100 : null;
                return (
                  <tr key={i.id} className="border-t border-line-soft">
                    <td className="py-1.5">{localName(i, locale)}</td>
                    <td className="num text-end">{i.qty}</td>
                    <td className="num text-end">{fmtAED(i.sales, locale)}</td>
                    <td className={`num text-end ${pct != null && pct > 35 ? "font-semibold text-danger-ink" : ""}`}>{pct != null && Number(i.cost) > 0 ? `${pct.toFixed(0)}%` : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Collapsible>

        <Collapsible title={t.byStaff}>
          <ul className="divide-y divide-line-soft text-sm">
            {rep.by_staff.map((s) => (
              <li key={s.staff_id ?? "x"} className="flex justify-between py-1.5">
                <span>{s.name} <span className="muted num text-xs">({s.orders})</span></span>
                <span className="num font-medium">{fmtAED(s.sales, locale)}</span>
              </li>
            ))}
          </ul>
        </Collapsible>

        {rep.by_day.length > 1 && (
          <Collapsible title={t.byDay}>
            <ul className="divide-y divide-line-soft text-sm">
              {rep.by_day.map((d) => (
                <li key={d.day} className="flex justify-between py-1.5">
                  <span className="num">{d.day}</span>
                  <span className="num font-medium">{fmtAED(d.sales, locale)} <span className="muted text-xs">({d.orders})</span></span>
                </li>
              ))}
            </ul>
          </Collapsible>
        )}
      </div>
    </>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <Stat label={label} value={value} note={sub} />;
}
