import { requireManager } from "@/lib/session";
import { fmtAED, fmtDate } from "@/lib/format";
import { localName } from "@/lib/i18n";
import { Empty, Field, PageHeader } from "@/components/ui";
import DataGrid from "@/components/data-grid";
import FormSheet from "@/components/form-sheet";
import { gridLabels } from "@/lib/grid-labels";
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
      <div className="mb-4">
        <FormSheet label={<>+ {t.newIngredient}</>} title={t.newIngredient} closeLabel={t.close}>
          <form action={createItem} className="space-y-3">
            <Field id="it-name" label={t.name}>
              <input id="it-name" name="name" required autoComplete="off" enterKeyHint="next" className="input" />
            </Field>
            <Field id="it-name-ar" label={t.nameAr} optional={t.optional}>
              <input id="it-name-ar" name="name_ar" lang="ar" dir="rtl" autoComplete="off" enterKeyHint="next" className="input" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="it-cat" label={t.category} optional={t.optional}>
                <input id="it-cat" name="category" list="it-cats" autoComplete="off" className="input" />
              </Field>
              <Field id="it-unit" label={t.unit}>
                <select id="it-unit" name="base_unit" className="input" defaultValue="g">
                  <option value="g">{t.unit_g}</option>
                  <option value="ml">{t.unit_ml}</option>
                  <option value="pcs">{t.unit_pcs}</option>
                </select>
              </Field>
            </div>
            <datalist id="it-cats">
              {[...new Set(items.map((i) => i.category).filter(Boolean))].map((c) => <option key={c} value={c} />)}
            </datalist>
            <label className="flex items-start gap-2 py-1 text-sm coarse:min-h-11">
              <input type="checkbox" name="is_prep" className="mt-1" /> {t.isHomemade}
            </label>
            <div className="form-actions">
              <button className="btn-primary w-full">{t.add}</button>
            </div>
          </form>
        </FormSheet>
      </div>
      {items.length ? (
        <DataGrid
          id="items"
          labels={gridLabels(t)}
          exportName="ingredients"
          cols={[
            { id: "name", label: t.name, role: "title", sort: true },
            { id: "kind", label: t.colType, priority: 2, sort: true },
            { id: "category", label: t.category, role: "sub", sort: true },
            { id: "cost", label: t.colUnitCost, align: "end", num: true, role: "lead", sort: true },
            { id: "updated", label: t.lastUpdated, num: true, role: "sub-end", sort: true },
          ]}
          rows={items.map((i) => ({
            id: i.id,
            href: `/items/${i.id}`,
            cells: {
              name: { v: localName(i, locale) },
              kind: i.is_prep ? { v: 0, text: t.homemade, badge: true, tone: "accent" } : i.is_packaging ? { v: 2, text: t.packaging, badge: true } : { v: 1, text: "" },
              category: { v: i.category ?? "" },
              cost: { v: i.unit_cost != null ? Number(i.unit_cost) : null, text: unitCost(i), tone: i.unit_cost == null ? "warning" : undefined },
              updated: { v: i.unit_cost_at ?? null, text: i.unit_cost_at ? fmtDate(i.unit_cost_at, locale) : "" },
            },
          }))}
        />
      ) : (
        q ? <Empty>{t.none}</Empty> : <Empty icon="leaf" title={t.emptyItemsTitle} action={{ href: "/invoices/new", label: t.emptyItemsAdd, icon: "plus" }}>{t.emptyItems}</Empty>
      )}
    </>
  );
}
