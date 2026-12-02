import Link from "next/link";
import { requireManager } from "@/lib/session";
import { fmtAED, fmtDate } from "@/lib/format";
import { Empty, PageHeader, RowLink, StatusBadge } from "@/components/ui";
import { Icon } from "@/components/icons";

export default async function InvoicesPage() {
  const { supabase, t, locale } = await requireManager();
  const { data } = await supabase
    .from("invoices")
    .select("id, supplier_name, invoice_number, invoice_date, total, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = data ?? [];
  const toReview = rows.filter((i) => i.status === "review" || i.status === "failed").length;
  const date = (i: (typeof rows)[number]) => fmtDate(i.invoice_date ?? i.created_at, locale, { year: "numeric" });
  const badge = (i: (typeof rows)[number]) => <StatusBadge status={i.status} label={t[`status_${i.status as "review"}`]} />;
  return (
    <>
      <PageHeader
        title={t.invoices}
        subtitle={rows.length ? <><span className="num">{rows.length}</span> · {toReview > 0 ? <span className="text-amber-700"><span className="num">{toReview}</span> {t.status_review}</span> : t.status_confirmed}</> : undefined}
        action={
          <Link href="/invoices/new" className="btn-primary hidden @3xl:inline-flex">
            <Icon name="camera" className="h-4 w-4" /> {t.newInvoice}
          </Link>
        }
      />
      {/* Phones: the main job of this page is adding an invoice, so the button is big and first. */}
      <Link href="/invoices/new" className="btn-primary mb-4 w-full py-4 text-base @3xl:hidden">
        <Icon name="camera" className="h-6 w-6" /> {t.newInvoice}
      </Link>
      {rows.length ? (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-bean-200 bg-surface shadow-card @3xl:block">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t.supplier}</th>
                  <th>{t.date}</th>
                  <th>{t.invoiceNo}</th>
                  <th>{t.colStatus}</th>
                  <th className="text-end">{t.total}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id} className="relative">
                    <td className="font-medium"><Link href={`/invoices/${i.id}`} className="row-link">{i.supplier_name ?? "…"}</Link></td>
                    <td className="num text-bean-700">{date(i)}</td>
                    <td className="num text-bean-700">{i.invoice_number ?? "–"}</td>
                    <td>{badge(i)}</td>
                    <td className="num text-end font-medium">{fmtAED(i.total, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="rows @3xl:hidden">
            {rows.map((i) => (
              <li key={i.id}>
                <RowLink href={`/invoices/${i.id}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{i.supplier_name ?? "…"}</span>
                    <span className="num shrink-0 font-medium">{fmtAED(i.total, locale)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-sm text-bean-600">
                    <span className="num truncate">{date(i)}{i.invoice_number && ` · #${i.invoice_number}`}</span>
                    {badge(i)}
                  </div>
                </RowLink>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Empty icon="receipt" title={t.emptyInvoicesTitle}>{t.emptyInvoices}</Empty>
      )}
    </>
  );
}
