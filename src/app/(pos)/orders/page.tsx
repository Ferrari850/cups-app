import Link from "next/link";
import SwipeNav from "@/components/swipe-nav";
import { getSession } from "@/lib/session";
import { dubaiDate, fmtAED, fmtTime, addDays } from "@/lib/format";
import { missingTable } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { Empty, StatusBadge } from "@/components/ui";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { supabase, t, locale } = await getSession();
  const today = dubaiDate();
  const sp = await searchParams;
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : today;
  const { data, error } = await supabase
    .from("orders")
    .select("id, ticket_no, status, total, created_at, car_plate, external_ref, customer_name, channels(name, name_ar)")
    .eq("business_date", day)
    .order("created_at", { ascending: false })
    .limit(500);
  if (missingTable(error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  type Row = { id: string; ticket_no: number; status: string; total: number; created_at: string; car_plate: string | null; external_ref: string | null; customer_name: string | null; channels: { name: string; name_ar: string | null } | null };
  const rows = (data ?? []) as unknown as Row[];
  const sales = rows.filter((r) => r.status !== "cancelled").reduce((s, r) => s + Number(r.total), 0);

  const chName = (o: Row) => (o.channels ? (locale === "ar" && o.channels.name_ar ? o.channels.name_ar : o.channels.name) : "");
  const status = (o: Row) => (
    <StatusBadge status={o.status === "cancelled" ? "rejected" : o.status === "done" ? "approved" : "review"} label={t[`os_${o.status}` as "os_done"]} />
  );
  const open = rows.filter((r) => r.status !== "done" && r.status !== "cancelled").length;

  return (
    <SwipeNav prev={`/orders?day=${addDays(day, -1)}`} next={day < today ? `/orders?day=${addDays(day, 1)}` : undefined}>
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="seg">
          <Link href={`/orders?day=${addDays(day, -1)}`} className="seg-item" aria-label={t.prevDay} data-tip={t.prevDay}><span className="inline-block rtl:rotate-180" aria-hidden>‹</span></Link>
          <span className="seg-item seg-on num">{day === today ? t.today : day}</span>
          {day < today && <Link href={`/orders?day=${addDays(day, 1)}`} className="seg-item" aria-label={t.nextDay} data-tip={t.nextDay}><span className="inline-block rtl:rotate-180" aria-hidden>›</span></Link>}
        </div>
        <dl className="flex items-baseline gap-5 text-end">
          <div>
            <dt className="text-xs text-bean-600">{t.orders}</dt>
            <dd className="num text-lg font-semibold">{rows.length}{open > 0 && <span className="ms-1 text-sm font-normal text-amber-700">({open})</span>}</dd>
          </div>
          <div>
            <dt className="text-xs text-bean-600">{t.sales}</dt>
            <dd className="num text-lg font-semibold">{fmtAED(sales, locale)}</dd>
          </div>
        </dl>
      </div>
      {rows.length === 0 && <Empty>{t.noOrders}</Empty>}
      {rows.length > 0 && (
        <>
          {/* Wide screens: one table with every detail in its own column. */}
          <div className="hidden overflow-hidden rounded-2xl border border-bean-200 bg-surface shadow-card @3xl:block">
            <table className="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t.colTime}</th>
                  <th>{t.channel}</th>
                  <th>{t.customerName}</th>
                  <th>{t.colStatus}</th>
                  <th className="text-end">{t.total}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} className="relative">
                    <td className="num font-semibold"><Link href={`/orders/${o.id}`} className="row-link">#{o.ticket_no}</Link></td>
                    <td className="num text-bean-700">{fmtTime(o.created_at, locale)}</td>
                    <td>{chName(o)}{o.external_ref && <span className="num text-bean-600"> · {o.external_ref}</span>}</td>
                    <td className="max-w-48 truncate text-bean-700">{[o.customer_name, o.car_plate].filter(Boolean).join(" · ") || <span className="text-bean-300">–</span>}</td>
                    <td>{status(o)}</td>
                    <td className={`num text-end font-medium ${o.status === "cancelled" ? "text-bean-500 line-through" : ""}`}>{fmtAED(o.total, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Phones and narrow tablets: compact rows. */}
          <ul className="rows @3xl:hidden">
            {rows.map((o) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="flex h-full min-h-14 items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-bean-50 active:bg-bean-50">
                  <span className="num w-12 shrink-0 text-lg font-semibold">#{o.ticket_no}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {chName(o)}
                      {o.car_plate && <span className="num"> · {o.car_plate}</span>}
                      {o.external_ref && <span className="num"> · {o.external_ref}</span>}
                      {o.customer_name && <> · {o.customer_name}</>}
                    </div>
                    <div className="num text-xs text-bean-600">{fmtTime(o.created_at, locale)}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={`num text-sm font-semibold ${o.status === "cancelled" ? "text-bean-500 line-through" : ""}`}>{fmtAED(o.total, locale)}</span>
                    {status(o)}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
    </SwipeNav>
  );
}
