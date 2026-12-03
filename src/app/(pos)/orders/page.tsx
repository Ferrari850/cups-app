import Link from "next/link";
import SwipeNav from "@/components/swipe-nav";
import { getSession } from "@/lib/session";
import { dubaiDate, fmtAED, fmtTime, addDays } from "@/lib/format";
import { missingTable } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { DataTable, Empty, StatusBadge } from "@/components/ui";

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
            <dd className="num text-lg font-semibold">{rows.length}{open > 0 && <span className="ms-1 text-sm font-normal text-warning-ink">({open})</span>}</dd>
          </div>
          <div>
            <dt className="text-xs text-bean-600">{t.sales}</dt>
            <dd className="num text-lg font-semibold">{fmtAED(sales, locale)}</dd>
          </div>
        </dl>
      </div>
      {rows.length === 0 && <Empty>{t.noOrders}</Empty>}
      {rows.length > 0 && (
        <DataTable>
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
                <td data-cell="media" className="num w-12 text-lg font-semibold @3xl:w-auto @3xl:text-sm"><Link href={`/orders/${o.id}`} className="row-link">#{o.ticket_no}</Link></td>
                <td data-cell="sub" className="num text-xs text-bean-700 @3xl:text-sm">{fmtTime(o.created_at, locale)}</td>
                <td data-cell="title" className="text-sm font-medium @3xl:font-normal">
                  {chName(o)}
                  {o.external_ref && <span className="num text-bean-600"> · {o.external_ref}</span>}
                  <span className="@3xl:hidden">
                    {o.car_plate && <span className="num"> · {o.car_plate}</span>}
                    {o.customer_name && <> · {o.customer_name}</>}
                  </span>
                </td>
                <td data-cell="wide" className="max-w-48 truncate text-bean-700">{[o.customer_name, o.car_plate].filter(Boolean).join(" · ") || <span className="text-bean-300">–</span>}</td>
                <td data-cell="sub-end">{status(o)}</td>
                <td data-cell="lead" className={`num text-end font-medium ${o.status === "cancelled" ? "text-bean-500 line-through" : ""}`}>{fmtAED(o.total, locale)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </div>
    </SwipeNav>
  );
}
