import Link from "next/link";
import { requireManager } from "@/lib/session";
import { fmtAED } from "@/lib/format";
import { localName } from "@/lib/i18n";
import { Empty, PageHeader, RowLink } from "@/components/ui";
import { createMenuItem } from "./actions";
import { costPct, pctColor } from "@/lib/costing";

type Row = { id: string; name: string; name_ar: string | null; category: string | null; selling_price: number | null; image_url?: string | null };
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
      <details className="card mb-4">
        <summary className="cursor-pointer font-medium">+ {t.newMenuItem}</summary>
        <form action={createMenuItem} className="mt-3 space-y-2">
          <input name="name" required placeholder={t.name} className="input" />
          <input name="name_ar" placeholder={t.nameAr} className="input" dir="rtl" />
          <div className="grid grid-cols-2 gap-2">
            <input name="category" placeholder={t.category} className="input" />
            <input name="selling_price" inputMode="decimal" placeholder={t.sellingPrice} className="input num" />
          </div>
          {menu?.[0] && "station" in menu[0] && (
            <label className="flex items-center gap-2 text-sm">
              {t.madeAt}
              <select name="station" defaultValue="bar" className="input min-h-9 w-auto">
                <option value="bar">{t.stationBar}</option>
                <option value="kitchen">{t.stationKitchen}</option>
              </select>
            </label>
          )}
          <button className="btn-primary w-full">{t.add}</button>
        </form>
      </details>

      {groups.size === 0 && <Empty icon="calculator" title={t.emptyMenuTitle}>{t.emptyMenu}</Empty>}
      {groups.size > 0 && (
        <>
          {/* Wide screens: one table, a heading row per category, every figure in its own column. */}
          <div className="hidden overflow-hidden rounded-2xl border border-bean-200 bg-surface shadow-card @3xl:block">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="w-14" />
                  <th>{t.name}</th>
                  <th className="text-end">{t.cost}</th>
                  <th className="text-end">{t.colPrice}</th>
                  <th className="text-end">{t.foodCost}</th>
                </tr>
              </thead>
              {[...groups.entries()].map(([cat, rows]) => (
                <tbody key={cat}>
                  {cat && (
                    <tr className="hover:bg-transparent">
                      <th colSpan={5} className="bg-bean-50 py-1.5 text-bean-700">{cat} <span className="num font-normal text-bean-500">· {rows.length}</span></th>
                    </tr>
                  )}
                  {rows.map((m) => {
                    const c = costOf.get(m.id);
                    const cost = Number(c?.portion_cost ?? 0);
                    const p = c?.ingredient_count ? costPct(cost, m.selling_price) : null;
                    return (
                      <tr key={m.id} className="relative">
                        <td className="py-1.5">
                          {m.image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={m.image_url} alt="" loading="lazy" className="h-8 w-8 rounded-md object-cover" />
                          ) : (
                            <span className="block h-8 w-8 rounded-md bg-bean-100" />
                          )}
                        </td>
                        <td className="font-medium"><Link href={`/menu/${m.id}`} className="row-link">{localName(m, locale)}</Link></td>
                        <td className="num text-end text-bean-700">
                          {c?.ingredient_count ? fmtAED(cost, locale) : <span className="text-bean-300">–</span>}
                          {!!c?.missing_prices && <span className="ms-1 text-amber-700" title={t.missingPrices}>⚠</span>}
                        </td>
                        <td className="num text-end">{fmtAED(m.selling_price, locale)}</td>
                        <td className={`num text-end font-semibold ${pctColor(p)}`}>{p != null ? `${p.toFixed(0)}%` : <span className="font-normal text-bean-300">–</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>

          {/* Phones: rows under a heading per category. */}
          <div className="stack @3xl:hidden">
            {[...groups.entries()].map(([cat, rows]) => (
              <section key={cat}>
                {cat && <h2 className="eyebrow mb-1.5 px-1 text-bean-600">{cat}</h2>}
                <ul className="rows">
                  {rows.map((m) => {
                    const c = costOf.get(m.id);
                    const cost = Number(c?.portion_cost ?? 0);
                    const p = c?.ingredient_count ? costPct(cost, m.selling_price) : null;
                    return (
                      <li key={m.id}>
                        <RowLink href={`/menu/${m.id}`}>
                          <div className="flex items-center gap-3">
                            {m.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={m.image_url} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-md object-cover" />
                            ) : (
                              <span className="h-10 w-10 shrink-0 rounded-md bg-bean-100" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-medium">{localName(m, locale)}</span>
                                <span className={`num font-semibold ${pctColor(p)}`}>{p != null ? `${p.toFixed(0)}%` : "–"}</span>
                              </div>
                              <div className="num flex justify-between text-sm text-bean-600">
                                <span>
                                  {t.cost} {c?.ingredient_count ? fmtAED(cost, locale) : "–"}
                                  {!!c?.missing_prices && " ⚠"}
                                </span>
                                <span>{fmtAED(m.selling_price, locale)}</span>
                              </div>
                            </div>
                          </div>
                        </RowLink>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
