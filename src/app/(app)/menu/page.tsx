import Link from "next/link";
import { requireManager } from "@/lib/session";
import { fmtAED } from "@/lib/format";
import { localName } from "@/lib/i18n";
import { Empty, Field, PageHeader } from "@/components/ui";
import DataGrid from "@/components/data-grid";
import FormSheet from "@/components/form-sheet";
import { gridLabels } from "@/lib/grid-labels";
import { bulkMenu, createMenuItem, setMenuPrice } from "./actions";
import { costPct, pctColor, pctTone } from "@/lib/costing";

type Row = { id: string; name: string; name_ar: string | null; category: string | null; selling_price: number | null; image_url?: string | null; active?: boolean | null; sold_out?: boolean | null };
type C = { menu_item_id: string; portion_cost: number; missing_prices: number; ingredient_count: number };

export default async function MenuPage() {
  const { supabase, t, locale } = await requireManager();
  const [{ data: menu }, { data: costs }] = await Promise.all([
    supabase.from("menu_items").select("*").order("category").order("name"),
    supabase.from("menu_item_costs").select("*"),
  ]);
  const costOf = new Map(((costs ?? []) as C[]).map((c) => [c.menu_item_id, c]));
  const groups = new Map<string, Row[]>();
  for (const m of (menu ?? []) as Row[]) {
    const k = m.category ?? "";
    groups.set(k, [...(groups.get(k) ?? []), m]);
  }

  const all = (menu ?? []) as Row[];
  const pcts = all.map((m) => { const c = costOf.get(m.id); return c?.ingredient_count ? costPct(Number(c.portion_cost), m.selling_price) : null; }).filter((x): x is number => x != null);
  const avg = pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null;
  return (
    <>
      <PageHeader
        title={t.menu}
        subtitle={<><span className="num">{all.length}</span> · {t.foodCost} <span className={`num font-medium ${pctColor(avg)}`}>{avg != null ? `${avg.toFixed(0)}%` : "–"}</span> · <span className="num">{all.length - pcts.length}</span> {t.alertNoRecipe}</>}
        action={
          <div className="flex gap-2">
            <Link href="/stations" className="btn-secondary btn-sm">{t.stations}</Link>
            <Link href="/menu/photos" className="btn-secondary btn-sm">{t.menuPhotos}</Link>
          </div>
        }
      />
      <div className="mb-4">
        <FormSheet label={<>+ {t.newMenuItem}</>} title={t.newMenuItem} closeLabel={t.close}>
        <form action={createMenuItem} className="space-y-3">
          <Field id="mi-name" label={t.name}>
            <input id="mi-name" name="name" required autoComplete="off" enterKeyHint="next" className="input" />
          </Field>
          <Field id="mi-name-ar" label={t.nameAr} optional={t.optional}>
            <input id="mi-name-ar" name="name_ar" lang="ar" dir="rtl" autoComplete="off" enterKeyHint="next" className="input" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="mi-cat" label={t.category} optional={t.optional}>
              <input id="mi-cat" name="category" list="mi-cats" autoComplete="off" enterKeyHint="next" className="input" />
            </Field>
            <Field id="mi-price" label={t.sellingPrice} hint="AED">
              <input id="mi-price" name="selling_price" inputMode="decimal" pattern="[0-9]*[.,]?[0-9]*" enterKeyHint="done" className="input num" />
            </Field>
          </div>
          <datalist id="mi-cats">
            {[...groups.keys()].filter(Boolean).map((c) => <option key={c} value={c} />)}
          </datalist>
          {menu?.[0] && "station" in menu[0] && (
            <label className="flex items-center gap-2 text-sm">
              {t.madeAt}
              <select name="station" defaultValue="bar" className="input min-h-9 w-auto">
                <option value="bar">{t.stationBar}</option>
                <option value="kitchen">{t.stationKitchen}</option>
              </select>
            </label>
          )}
          <div className="form-actions">
            <button className="btn-primary w-full">{t.add}</button>
          </div>
        </form>
        </FormSheet>
      </div>

      {groups.size === 0 && <Empty icon="calculator" title={t.emptyMenuTitle}>{t.emptyMenu}</Empty>}
      {groups.size > 0 && (
        <DataGrid
          id="menu"
          labels={gridLabels(t)}
          exportName="menu-costs"
          cols={[
            { id: "img", label: "", role: "media" },
            { id: "name", label: t.name, role: "title", sort: true },
            { id: "category", label: t.category, priority: 3, sort: true },
            { id: "status", label: t.colStatus, priority: 2, sort: true },
            { id: "cost", label: t.cost, align: "end", num: true, role: "sub", sort: true, narrowPrefix: t.cost },
            { id: "price", label: t.colPrice, align: "end", num: true, role: "sub-end", sort: true, edit: "money" },
            { id: "pct", label: t.foodCost, align: "end", num: true, role: "lead", sort: true },
          ]}
          rows={all.map((m) => {
            const c = costOf.get(m.id);
            const cost = Number(c?.portion_cost ?? 0);
            const p = c?.ingredient_count ? costPct(cost, m.selling_price) : null;
            const hidden = m.active === false;
            return {
              id: m.id,
              href: `/menu/${m.id}`,
              group: m.category ?? "",
              cells: {
                img: { img: m.image_url ?? null },
                name: { v: localName(m, locale) },
                category: { v: m.category ?? "" },
                status: hidden
                  ? { v: 2, text: t.statusHidden, badge: true }
                  : m.sold_out
                    ? { v: 1, text: t.soldOut, badge: true, tone: "warning" }
                    : { v: 0, text: t.statusOnSale, badge: true, tone: "success" },
                cost: { v: c?.ingredient_count ? cost : null, text: c?.ingredient_count ? fmtAED(cost, locale) : "", flag: c?.missing_prices ? "⚠" : undefined, flagTitle: t.missingPrices },
                price: { v: m.selling_price, text: m.selling_price != null ? fmtAED(m.selling_price, locale) : "" },
                pct: { v: p, text: p != null ? `${p.toFixed(0)}%` : "", tone: pctTone(p) },
              },
            };
          })}
          onEdit={setMenuPrice}
          actions={[
            { id: "soldout", label: t.bulkSoldOut, run: bulkMenu.bind(null, "sold_out") },
            { id: "onsale", label: t.bulkAvailable, run: bulkMenu.bind(null, "on_sale") },
            { id: "bar", label: t.bulkToBar, run: bulkMenu.bind(null, "bar") },
            { id: "kitchen", label: t.bulkToKitchen, run: bulkMenu.bind(null, "kitchen") },
            { id: "show", label: t.bulkShow, run: bulkMenu.bind(null, "show") },
            { id: "hide", label: t.bulkHide, danger: true, confirm: t.bulkConfirmHide, run: bulkMenu.bind(null, "hide") },
          ]}
        />
      )}
    </>
  );
}
