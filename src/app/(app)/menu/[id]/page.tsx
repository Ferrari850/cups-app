import Link from "next/link";
import { notFound } from "next/navigation";
import { requireManager } from "@/lib/session";
import { fmtAED, fmtNum } from "@/lib/format";
import { localName } from "@/lib/i18n";
import { Badge, DataTable, PageHeader } from "@/components/ui";
import SubmitButton from "@/components/submit-button";
import { Icon } from "@/components/icons";
import { VAT, costPct, pctColor } from "@/lib/costing";
import { addRecipeLine, deleteMenuItem, deleteRecipeLine, setChannelPrices, setItemGroups, setMenuFlags, updateMenuItem, updateRecipeLine } from "../actions";
import { channelPrice, suggestedPrice, type Channel } from "@/lib/pos";
import MenuPhoto from "./photo";

type Opt = { id: string; group_id: string; name: string; name_ar: string | null; price_delta: number; item_id: string | null; active: boolean };

type Line = {
  id: string;
  quantity: number;
  waste_pct: number;
  packaging?: boolean;
  choice_group_id?: string | null;
  items: { id: string; name: string; name_ar: string | null; base_unit: string; unit_cost: number | null; is_prep?: boolean; is_packaging?: boolean } | null;
};

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, t, locale } = await requireManager();
  const [{ data: m }, { data: lineData }, { data: items }, { data: channels }, { data: fixed }, { data: groups }, { data: links }, { data: settings }, { data: optData }] = await Promise.all([
    supabase.from("menu_items").select("*").eq("id", id).single(),
    supabase
      .from("recipe_lines")
      .select("*, items(*)")
      .eq("menu_item_id", id)
      .order("sort"),
    supabase.from("items").select("*").order("name"),
    // POS tables; empty until the POS database update has run.
    supabase.from("channels").select("*").eq("active", true).order("sort"),
    supabase.from("channel_prices").select("channel_id, price").eq("menu_item_id", id),
    supabase.from("modifier_groups").select("id, name, name_ar").order("sort").order("name"),
    supabase.from("menu_item_modifier_groups").select("group_id").eq("menu_item_id", id),
    supabase.from("cafe_settings").select("target_cost_pct").maybeSingle(),
    supabase.from("modifier_options").select("id, group_id, name, name_ar, price_delta, item_id, active").order("sort").order("name"),
  ]);
  if (!m) notFound();
  const all = (lineData ?? []) as unknown as Line[];
  // Packaging lines are per portion; ingredient lines are for the whole recipe.
  const lines = all.filter((l) => !l.packaging);
  const packLines = all.filter((l) => l.packaging);
  const hasPackaging = (lineData ?? []).length === 0 || "packaging" in (lineData ?? [])[0];
  const packItems = (items ?? []).filter((i) => i.is_packaging === true);
  const canPack = hasPackaging && (items ?? []).some((i) => "is_packaging" in i);

  const lineCost = (l: Line) =>
    l.items?.unit_cost != null ? Number(l.quantity) * (1 + Number(l.waste_pct) / 100) * Number(l.items.unit_cost) : null;
  const batch = lines.reduce((s, l) => s + (lineCost(l) ?? 0), 0);
  const portions = Number(m.yield_portions) || 1;
  const ingredientCost = batch / portions;
  const packagingCost = packLines.reduce((s, l) => s + (lineCost(l) ?? 0), 0);
  const cost = ingredientCost + packagingCost;
  const missing = lines.some((l) => lineCost(l) == null);
  const missingPack = packLines.some((l) => lineCost(l) == null);
  const pct = all.length ? costPct(cost, m.selling_price) : null;
  const net = m.selling_price ? Number(m.selling_price) / (1 + VAT) : null;
  const fixedBy = new Map((fixed ?? []).map((f) => [f.channel_id, Number(f.price)]));
  const linked = new Set((links ?? []).map((l) => l.group_id));
  const suggested = all.length && !missing && !missingPack ? suggestedPrice(cost, Number(settings?.target_cost_pct ?? 30)) : null;
  const tooCostly = pct != null && pct > 60;
  // Customer choices: a recipe line tied to an add-on group (Beans, Milk...). The pick replaces the
  // line's ingredient in the same amount; the database does the same on every sale.
  const hasChoices = all.length > 0 && "choice_group_id" in all[0];
  const itemById = new Map((items ?? []).map((i) => [i.id as string, i]));
  const groupById = new Map((groups ?? []).map((g) => [g.id, g]));
  const choiceGroups = (groups ?? []).filter((g) => linked.has(g.id));
  const choiceLines = hasChoices ? all.filter((l) => l.choice_group_id && groupById.has(l.choice_group_id)) : [];
  const perPortion = (l: Line) => (l.packaging ? 1 : portions);
  const choiceRows = (l: Line) => {
    const base = cost - (lineCost(l) ?? 0) / perPortion(l);
    const factor = (Number(l.quantity) * (1 + Number(l.waste_pct) / 100)) / perPortion(l);
    const opts = ((optData ?? []) as Opt[]).filter((o) => o.group_id === l.choice_group_id && o.active);
    const row = (key: string, label: string, o: Opt | null) => {
      const it = o?.item_id ? itemById.get(o.item_id) : null;
      const ing = it ?? l.items;
      const unitCost = ing?.unit_cost;
      const c = unitCost != null ? base + factor * Number(unitCost) : null;
      const price = m.selling_price != null ? Number(m.selling_price) + Number(o?.price_delta ?? 0) : null;
      const p = c != null && price ? costPct(c, price) : null;
      return {
        key, label, c, p,
        ing: ing ? localName(ing, locale) : "?",
        fromRecipe: !it,
        margin: c != null && price ? price / (1 + VAT) - c : null,
        mismatch: !!it && !!l.items && it.base_unit !== l.items.base_unit,
      };
    };
    return [row("none", t.nothingPicked, null), ...opts.map((o) => row(o.id, localName(o, locale), o))];
  };
  const oddQty = (l: Line) => (l.items?.base_unit === "pcs" ? Number(l.quantity) > 10 : Number(l.quantity) > 1500);
  const unitLabel = (u?: string) => (u === "g" ? t.unit_g : u === "ml" ? t.unit_ml : t.unit_pcs);
  const optionLabel = (i: { name: string; name_ar: string | null; base_unit: string; unit_cost: number | null; is_prep?: boolean }) =>
    `${i.is_prep ? "" : ""}${localName(i, locale)} (${unitLabel(i.base_unit)})${i.unit_cost != null ? ` · ${fmtAED(Number(i.unit_cost) * (i.base_unit === "pcs" ? 1 : 1000), locale)}/${i.base_unit === "pcs" ? unitLabel("pcs") : i.base_unit === "g" ? "kg" : "L"}` : ""}`;

  const renderLine = (l: Line, pack: boolean) => {
    const c = lineCost(l);
    return (
      <li key={l.id} className="px-4 py-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-medium">
            {l.items ? (
              l.items.is_prep ? <Link href={`/items/${l.items.id}`} className="underline">{localName(l.items, locale)}</Link> : <>{pack ? "" : ""}{localName(l.items, locale)}</>
            ) : "?"}
            {!pack && oddQty(l) && <span className="ms-1 text-danger-ink" title={t.checkQuantities}>⚠</span>}
          </span>
          <span className="num font-semibold">{c != null ? fmtAED(c, locale, 3) : t.noPrice}</span>
        </div>
        <form action={updateRecipeLine} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={l.id} />
          <input type="hidden" name="menu_item_id" value={id} />
          <input name="quantity" defaultValue={l.quantity} inputMode="decimal" className="input num min-h-9 w-24" />
          <span className="text-sm">{unitLabel(l.items?.base_unit)}</span>
          {!pack && <input name="waste_pct" defaultValue={l.waste_pct || ""} inputMode="decimal" placeholder={t.waste} className="input num min-h-9 w-20" />}
          {hasChoices && (choiceGroups.length > 0 || l.choice_group_id) && (
            <label className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className="muted shrink-0">{t.customerChoice}</span>
              <select name="choice_group_id" defaultValue={l.choice_group_id ?? ""} className="input min-h-9 min-w-0 flex-1 basis-40">
                <option value="">{t.noChoice}</option>
                {(groups ?? [])
                  .filter((g) => linked.has(g.id) || g.id === l.choice_group_id)
                  .map((g) => (
                    <option key={g.id} value={g.id}>{localName(g, locale)}</option>
                  ))}
              </select>
            </label>
          )}
          <SubmitButton className="btn-secondary btn-sm">✓</SubmitButton>
          <button formAction={deleteRecipeLine} className="ms-auto p-1 text-bean-300 hover:text-danger-ink" aria-label={t.delete}>
            <Icon size="sm" name="trash" />
          </button>
        </form>
      </li>
    );
  };

  return (
    <>
      <PageHeader title={localName(m, locale)} back="/menu" subtitle={m.category ?? undefined} />
      {/* Phones: cost summary first, then the recipe. Wide screens: recipe in the main column,
          photo and cost summary pinned beside it. */}
      <div className="grid items-start gap-x-5 gap-y-4 @4xl:grid-cols-[minmax(0,1fr)_21rem] @6xl:grid-cols-[minmax(0,1fr)_24rem]">
      <aside className="stack @4xl:sticky @4xl:top-20 @4xl:order-last">
      {"image_url" in m && (
        <MenuPhoto id={id} url={m.image_url ?? null} labels={{ add: t.addPhoto, change: t.changePhoto, remove: t.delete, uploading: t.uploading }} />
      )}

      <div className="card grid grid-cols-3 gap-1.5 p-2 sm:gap-2 sm:p-3">
        <div className="tile flex flex-col justify-between">
          <div className="eyebrow leading-tight">{t.costPerPortion}</div>
          <div className="num mt-1 text-fit font-semibold tracking-tight whitespace-nowrap">{fmtAED(cost, locale)}</div>
        </div>
        <div className="tile flex flex-col justify-between">
          <div className="eyebrow leading-tight">{t.margin}</div>
          <div className="num mt-1 text-fit font-semibold tracking-tight whitespace-nowrap">{net != null && all.length ? fmtAED(net - cost, locale) : "–"}</div>
        </div>
        <div className="tile flex flex-col justify-between">
          <div className="eyebrow leading-tight">{t.foodCost}</div>
          <div className={`num mt-1 text-fit font-semibold tracking-tight whitespace-nowrap ${pctColor(pct)}`}>{pct != null ? `${pct.toFixed(1)}%` : "–"}</div>
        </div>
        {canPack && (
          <dl className="col-span-3 grid grid-cols-3 gap-1 px-1 pt-1 text-center text-sm">
            <div><dt className="muted text-xs">{t.ingredientCost}</dt><dd className="num font-semibold">{fmtAED(ingredientCost, locale)}</dd></div>
            <div><dt className="muted text-xs">{t.packagingCost}</dt><dd className="num font-semibold">{fmtAED(packagingCost, locale)}</dd></div>
            <div><dt className="muted text-xs">{t.totalCost}</dt><dd className="num font-bold">{fmtAED(cost, locale)}</dd></div>
          </dl>
        )}
        {missing && <p className="col-span-3 text-sm text-warning-ink">{t.missingPrices}</p>}
        {missingPack && <p className="col-span-3 text-sm text-warning-ink">{t.missingPackagingPrices}</p>}
        {tooCostly && <p className="col-span-3 text-sm font-semibold text-danger-ink">{t.recipeTooCostly}</p>}
        {lines.some(oddQty) && <p className="col-span-3 text-sm font-semibold text-danger-ink">{t.checkQuantities}</p>}
        {suggested != null && (
          <p className="muted col-span-3 num">
            {t.suggestedPrice}: {fmtAED(suggested, locale)}
          </p>
        )}
        {net != null && (
          <p className="muted col-span-3 num">
            {t.priceExVat}: {fmtAED(net, locale)}
          </p>
        )}
      </div>

      </aside>
      <div className="min-w-0">
      <h2 className="eyebrow mb-2.5 px-1">{t.recipe}</h2>
      {lines.length === 0 && <p className="muted mb-3">{t.recipeEmpty}</p>}
      <form action={addRecipeLine} className="card mb-4 space-y-2 border-accent/40">
        <input type="hidden" name="menu_item_id" value={id} />
        <label className="mb-1 block text-sm font-semibold">+ {t.addIngredient}</label>
        {(items ?? []).length === 0 && (
          <p className="text-sm text-warning-ink">
            {t.noItemsYet}{" "}
            <Link href="/invoices/new" className="underline">{t.newInvoice}</Link>
          </p>
        )}
        <select name="item_id" required aria-label={t.addIngredient} className="input" defaultValue="">
          <option value="" disabled>—</option>
          {(items ?? []).filter((i) => i.is_packaging !== true).map((i) => (
            <option key={i.id} value={i.id}>{optionLabel(i)}</option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input name="quantity" required inputMode="decimal" placeholder={t.quantity} className="input num" />
          <input name="waste_pct" inputMode="decimal" placeholder={`${t.waste} (${t.optional})`} className="input num" />
        </div>
        <SubmitButton>{t.add}</SubmitButton>
      </form>

      <ul className="rows mb-3 empty:hidden">
        {lines.map((l) => renderLine(l, false))}
      </ul>

      {choiceLines.map((l) => {
        const g = groupById.get(l.choice_group_id!)!;
        return (
          <section key={`choice-${l.id}`} className="mb-4" aria-labelledby={`choice-${l.id}`}>
            <h2 id={`choice-${l.id}`} className="eyebrow mb-2.5 px-1">
              {t.costByChoice}: {localName(g, locale)}
            </h2>
            <DataTable>
              <thead>
                <tr>
                  <th>{t.choice}</th>
                  <th>{t.ingredientCol}</th>
                  <th className="text-end">{t.costPerPortion}</th>
                  <th className="text-end">{t.margin}</th>
                  <th className="text-end">{t.foodCost}</th>
                </tr>
              </thead>
              <tbody>
                {choiceRows(l).map((r) => (
                  <tr key={r.key}>
                    <td data-cell="title" className="font-medium">{r.label}</td>
                    <td data-cell="sub" className="text-bean-700">
                      {r.ing}
                      {r.fromRecipe && <span className="muted"> ({t.fromRecipe})</span>}
                      {r.mismatch && <Badge tone="warning" className="ms-1">{t.unitMismatch}</Badge>}
                    </td>
                    <td data-cell="sub-end" className="num text-end">{r.c != null ? fmtAED(r.c, locale) : t.noPrice}</td>
                    <td data-label={t.margin} className="num text-end">{r.margin != null ? fmtAED(r.margin, locale) : "–"}</td>
                    <td data-cell="lead" className={`num text-end font-semibold ${pctColor(r.p)}`}>{r.p != null ? `${r.p.toFixed(1)}%` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            <p className="muted mt-1.5 px-1 text-xs">{t.choiceHint}</p>
          </section>
        );
      })}

      {canPack && (
        <>
          <h2 className="eyebrow mb-2.5 mt-6 flex items-center justify-between px-1">
            <span>{t.packagingCost}</span>
            {packLines.length > 0 && <span className="num normal-case">{fmtAED(packagingCost, locale)}</span>}
          </h2>
          {packLines.length === 0 && <p className="muted mb-3">{t.packagingEmpty}</p>}
          <form action={addRecipeLine} className="card mb-4 space-y-2">
            <input type="hidden" name="menu_item_id" value={id} />
            <input type="hidden" name="packaging" value="1" />
            <label className="mb-1 block text-sm font-semibold">+ {t.addPackaging}</label>
            {packItems.length === 0 && <p className="text-sm text-warning-ink">{t.noPackagingItems} <Link href="/items" className="underline">{t.items}</Link></p>}
            <select name="item_id" required aria-label={t.addPackaging} className="input" defaultValue="">
              <option value="" disabled>—</option>
              {packItems.map((i) => (
                <option key={i.id} value={i.id}>{optionLabel(i)}</option>
              ))}
            </select>
            <input name="quantity" required inputMode="decimal" defaultValue="1" placeholder={t.quantity} className="input num" />
            <p className="muted text-xs">{t.packagingQtyHint}</p>
            <SubmitButton>{t.add}</SubmitButton>
          </form>
          <ul className="rows mb-3 empty:hidden">
            {packLines.map((l) => renderLine(l, true))}
          </ul>
        </>
      )}

      {(channels ?? []).length > 0 && (
        <section className="card mb-4 space-y-4">
          <h2 className="eyebrow">{t.onTheTill}</h2>
          <form action={setMenuFlags} className="flex flex-wrap items-center gap-4 text-sm">
            <input type="hidden" name="id" value={id} />
            <label className="flex items-center gap-1.5"><input type="checkbox" name="active" defaultChecked={m.active ?? true} /> {t.showOnTill}</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" name="sold_out" defaultChecked={m.sold_out ?? false} /> {t.soldOut}</label>
            <SubmitButton className="btn-secondary btn-sm">{t.save}</SubmitButton>
          </form>
          <form action={setChannelPrices} className="space-y-2">
            <input type="hidden" name="id" value={id} />
            <div className="eyebrow">{t.channelPrices}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {((channels ?? []) as Channel[]).map((c) => {
                const rule = channelPrice(m.selling_price == null ? null : Number(m.selling_price), c);
                return (
                  <label key={c.id} className="tile block">
                    <span className="block text-xs font-semibold text-bean-600">{localName(c, locale)}</span>
                    <input name={`p_${c.id}`} defaultValue={fixedBy.get(c.id) ?? ""} placeholder={rule != null ? rule.toFixed(2) : "–"} inputMode="decimal" className="input num mt-1 min-h-9" />
                  </label>
                );
              })}
            </div>
            <p className="muted text-xs">{t.channelPriceHint}</p>
            <SubmitButton className="btn-secondary btn-sm">{t.save}</SubmitButton>
          </form>
          {(groups ?? []).length > 0 && (
            <form action={setItemGroups} className="space-y-2">
              <input type="hidden" name="id" value={id} />
              <div className="eyebrow">{t.addons}</div>
              <div className="flex flex-wrap gap-3 text-sm">
                {(groups ?? []).map((g) => (
                  <label key={g.id} className="flex items-center gap-1.5">
                    <input type="checkbox" name="group" value={g.id} defaultChecked={linked.has(g.id)} /> {localName(g, locale)}
                  </label>
                ))}
              </div>
              <SubmitButton className="btn-secondary btn-sm">{t.save}</SubmitButton>
            </form>
          )}
        </section>
      )}

      <details className="card">
        <summary className="cursor-pointer font-medium">{t.edit}</summary>
        <form action={updateMenuItem} className="mt-3 space-y-2">
          <input type="hidden" name="id" value={id} />
          <input name="name" defaultValue={m.name} required className="input" />
          <input name="name_ar" defaultValue={m.name_ar ?? ""} placeholder={t.nameAr} className="input" dir="rtl" />
          <div className="grid grid-cols-2 gap-2">
            <input name="category" defaultValue={m.category ?? ""} placeholder={t.category} className="input" />
            <div>
              <input name="selling_price" defaultValue={m.selling_price ?? ""} inputMode="decimal" className="input num" />
              <span className="muted text-xs">{t.sellingPrice}</span>
            </div>
          </div>
          {"station" in m && (
            <label className="flex items-center gap-2 text-sm">
              {t.madeAt}
              <select name="station" defaultValue={m.station} className="input min-h-9 w-auto">
                <option value="bar">{t.stationBar}</option>
                <option value="kitchen">{t.stationKitchen}</option>
              </select>
            </label>
          )}
          <div className="flex items-center gap-2 text-sm">
            {t.makes}
            <input name="yield_portions" defaultValue={m.yield_portions} inputMode="decimal" className="input num min-h-9 w-20" />
            {t.portions}
          </div>
          <textarea name="notes" defaultValue={m.notes ?? ""} placeholder={t.notes} rows={2} className="input py-2" />
          <SubmitButton>{t.save}</SubmitButton>
        </form>
        <form action={deleteMenuItem} className="mt-4">
          <input type="hidden" name="id" value={id} />
          <SubmitButton className="btn-danger btn-sm" confirmText={t.areYouSure}>{t.delete}</SubmitButton>
        </form>
      </details>
      <p className="muted mt-4 text-center num">
        {fmtNum(portions, locale)} {t.portions} · {t.total} {fmtAED(batch, locale)}
      </p>
      </div>
      </div>
    </>
  );
}
