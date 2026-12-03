import Link from "next/link";
import { requireManager } from "@/lib/session";
import { fmtAED, fmtDate } from "@/lib/format";
import { localName } from "@/lib/i18n";
import { Badge, DataTable, Empty, PageHeader } from "@/components/ui";
import { createItem } from "./actions";

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { supabase, t, locale } = await requireManager();
  const q = (await searchParams).q?.trim() ?? "";
  let query = supabase.from("items").select("*").order("name");
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,name_ar.ilike.%${q.replace(/[%,()]/g, "")}%`);
  const { data } = await query;
  // Homemade items first, packaging last, so each is easy to find.
  const rank = (i: { is_prep?: boolean; is_packaging?: boolean }) => (i.is_prep ? 0 : i.is_packaging ? 2 : 1);
  const items = [...(data ?? [])].sort((a, b) => rank(a) - rank(b));
  const unitCost = (i: { unit_cost: number | null; base_unit: string }) =>
    i.unit_cost != null
      ? `${fmtAED(Number(i.unit_cost) * (i.base_unit === "pcs" ? 1 : 1000), locale)} / ${i.base_unit === "pcs" ? t.unit_pcs : i.base_unit === "g" ? "kg" : "L"}`
      : t.noPrice;

  return (
    <>
      <PageHeader title={t.items} back="/more" subtitle={<><span className="num">{items.length}</span> · <span className="num">{items.filter((i) => i.unit_cost == null).length}</span> {t.noPrice}</>} />
      {/* Toolbar: search and "new" side by side when there's room, stacked on a phone. */}
      <div className="mb-4 grid items-start gap-2 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <form>
        <input name="q" defaultValue={q} placeholder={t.search} className="input" type="search" />
      </form>
      <details className="card">
        <summary className="cursor-pointer font-medium">+ {t.newIngredient}</summary>
        <form action={createItem} className="mt-3 space-y-2">
          <input name="name" required placeholder={t.name} className="input" />
          <input name="name_ar" placeholder={t.nameAr} className="input" dir="rtl" />
          <div className="grid grid-cols-2 gap-2">
            <input name="category" placeholder={t.category} className="input" />
            <select name="base_unit" className="input" defaultValue="g">
              <option value="g">{t.unit_g}</option>
              <option value="ml">{t.unit_ml}</option>
              <option value="pcs">{t.unit_pcs}</option>
            </select>
          </div>
          <label className="flex items-start gap-2 py-1 text-sm">
            <input type="checkbox" name="is_prep" className="mt-1" /> {t.isHomemade}
          </label>
          <button className="btn-primary w-full">{t.add}</button>
        </form>
      </details>
      </div>
      {items.length ? (
        <DataTable>
          <thead>
            <tr>
              <th>{t.name}</th>
              <th>{t.category}</th>
              <th className="text-end">{t.colUnitCost}</th>
              <th>{t.lastUpdated}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="relative">
                <td data-cell="title" className="font-medium">
                  <Link href={`/items/${i.id}`} className="row-link">{localName(i, locale)}</Link>
                  {i.is_prep && <Badge tone="accent" className="ms-2">{t.homemade}</Badge>}
                  {i.is_packaging && <Badge className="ms-2">{t.packaging}</Badge>}
                </td>
                <td data-cell="sub" className="text-bean-700">
                  {i.category ?? "–"}
                  {i.unit_cost_at && <span className="@3xl:hidden"> · {fmtDate(i.unit_cost_at, locale)}</span>}
                </td>
                <td data-cell="lead" className={`num text-end ${i.unit_cost == null ? "text-warning-ink" : ""}`}>{unitCost(i)}</td>
                <td data-cell="wide" className="num text-bean-600">{i.unit_cost_at ? fmtDate(i.unit_cost_at, locale) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : (
        q ? <Empty>{t.none}</Empty> : <Empty icon="leaf" title={t.emptyItemsTitle} action={{ href: "/invoices/new", label: t.emptyItemsAdd, icon: "plus" }}>{t.emptyItems}</Empty>
      )}
    </>
  );
}
