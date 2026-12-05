import Link from "next/link";
import SwipeNav from "@/components/swipe-nav";
import { getSession } from "@/lib/session";
import { dubaiDate, fmtAED, fmtTime, addDays } from "@/lib/format";
import { missingTable } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { Empty, statusTone } from "@/components/ui";
import DataGrid from "@/components/data-grid";
import { gridLabels } from "@/lib/grid-labels";
import { deleteOrders } from "./actions";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { supabase, t, locale, isOwner } = await getSession();
  const today = dubaiDate();
  const sp = await searchParams;
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : today;
  const { data, error } = await supabase
    .from("orders")
    .select("*, channels(name, name_ar)")
    .eq("business_date", day)
    .order("created_at", { ascending: false })
    .limit(500);
  if (missingTable(error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  type Row = { id: string; ticket_no: number; status: string; total: number; created_at: string; car_plate: string | null; external_ref: string | null; customer_name: string | null; table_no?: string | null; channels: { name: string; name_ar: string | null } | null };
  const rows = (data ?? []) as unknown as Row[];
  const sales = rows.filter((r) => r.status !== "cancelled").reduce((s, r) => s + Number(r.total), 0);

  const chName = (o: Row) => (o.channels ? (locale === "ar" && o.channels.name_ar ? o.channels.name_ar : o.channels.name) : "");
  const open = rows.filter((r) => r.status !== "done" && r.status !== "cancelled").length;

  return (
    <SwipeNav prev={`/orders?day=${addDays(day, -1)}`} next={day < today ? `/orders?day=${addDays(day, 1)}` : undefined}>
    <div className="mx-auto max-w-6xl">
      <h1 className="sr-only">{t.orders}</h1>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="seg">
          <Link href={`/orders?day=${addDays(day, -1)}`} className="seg-item min-w-11 justify-center" aria-label={t.prevDay} data-tip={t.prevDay}><span className="inline-block rtl:rotate-180" aria-hidden>‹</span></Link>
          <span className="seg-item seg-on num">{day === today ? t.today : day}</span>
          {day < today && <Link href={`/orders?day=${addDays(day, 1)}`} className="seg-item min-w-11 justify-center" aria-label={t.nextDay} data-tip={t.nextDay}><span className="inline-block rtl:rotate-180" aria-hidden>›</span></Link>}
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
        <DataGrid
          id="orders"
          labels={gridLabels(t)}
          exportName={`orders-${day}`}
          actions={isOwner ? [{ id: "delete", label: t.deleteOrder, danger: true, confirm: t.deleteOrdersConfirm, confirmLabel: t.deleteOrdersYes, done: t.ordersDeleted, run: deleteOrders }] : undefined}
          cols={[
            { id: "no", label: "#", num: true, role: "media", sort: true },
            { id: "time", label: t.colTime, num: true, role: "sub", sort: true },
            { id: "channel", label: t.channel, role: "title", sort: true },
            { id: "customer", label: t.customerName, priority: 2, sort: true },
            { id: "status", label: t.colStatus, role: "sub-end", sort: true },
            { id: "total", label: t.total, align: "end", num: true, role: "lead", sort: true },
          ]}
          rows={rows.map((o) => {
            const who = [o.table_no && t.tqTable.replace("{n}", o.table_no), o.customer_name, o.car_plate].filter(Boolean).join(" · ");
            return {
              id: o.id,
              href: `/orders/${o.id}`,
              cells: {
                no: { v: o.ticket_no, text: `#${o.ticket_no}` },
                time: { v: o.created_at, text: fmtTime(o.created_at, locale) },
                channel: { v: [chName(o), o.external_ref].filter(Boolean).join(" · ") },
                customer: { v: who },
                status: { v: o.status, text: t[`os_${o.status}` as "os_done"] ?? o.status, badge: true, tone: statusTone[o.status === "cancelled" ? "rejected" : o.status === "done" ? "approved" : "review"] ?? "neutral" },
                total: { v: Number(o.total), text: fmtAED(o.total, locale), strike: o.status === "cancelled" },
              },
            };
          })}
        />
      )}
    </div>
    </SwipeNav>
  );
}
