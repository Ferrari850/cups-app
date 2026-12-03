import Link from "next/link";
import { requireManager } from "@/lib/session";
import { fmtAED, fmtDate } from "@/lib/format";
import { Empty, PageHeader, statusTone } from "@/components/ui";
import DataGrid from "@/components/data-grid";
import { gridLabels } from "@/lib/grid-labels";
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
  return (
    <>
      <PageHeader
        title={t.invoices}
        subtitle={rows.length ? <><span className="num">{rows.length}</span> · {toReview > 0 ? <span className="text-warning-ink"><span className="num">{toReview}</span> {t.status_review}</span> : t.status_confirmed}</> : undefined}
        action={
          <Link href="/invoices/new" className="btn-primary hidden @3xl:inline-flex">
            <Icon size="sm" name="camera" /> {t.newInvoice}
          </Link>
        }
      />
      {/* Phones: the main job of this page is adding an invoice, so the button is big and first. */}
      <Link href="/invoices/new" className="btn-primary mb-4 w-full py-4 text-base @3xl:hidden">
        <Icon size="lg" name="camera" /> {t.newInvoice}
      </Link>
      {rows.length ? (
        <DataGrid
          id="invoices"
          labels={gridLabels(t)}
          exportName="invoices"
          cols={[
            { id: "supplier", label: t.supplier, role: "title", sort: true },
            { id: "date", label: t.date, num: true, role: "sub", sort: true },
            { id: "no", label: t.invoiceNo, num: true, priority: 2, sort: true },
            { id: "status", label: t.colStatus, role: "sub-end", sort: true },
            { id: "total", label: t.total, align: "end", num: true, role: "lead", sort: true },
          ]}
          rows={rows.map((i) => ({
            id: i.id,
            href: `/invoices/${i.id}`,
            cells: {
              supplier: { v: i.supplier_name ?? "…" },
              date: { v: i.invoice_date ?? i.created_at, text: date(i) },
              no: { v: i.invoice_number ?? "", text: i.invoice_number ?? "–" },
              status: { v: i.status, text: t[`status_${i.status as "review"}`] ?? i.status, badge: true, tone: statusTone[i.status] ?? "neutral" },
              total: { v: i.total != null ? Number(i.total) : null, text: fmtAED(i.total, locale) },
            },
          }))}
        />
      ) : (
        <Empty icon="receipt" title={t.emptyInvoicesTitle}>{t.emptyInvoices}</Empty>
      )}
    </>
  );
}
