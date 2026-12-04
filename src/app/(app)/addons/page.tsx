import { requireManager } from "@/lib/session";
import { fmtAED } from "@/lib/format";
import { localName } from "@/lib/i18n";
import { missingTable } from "@/lib/pos";
import { DbUpdateNeeded } from "@/components/db-update";
import { Empty, PageHeader } from "@/components/ui";
import SubmitButton from "@/components/submit-button";
import { Icon } from "@/components/icons";
import { attachToCategory, deleteGroup, deleteOption, saveGroup, saveOption } from "./actions";

type Opt = {
  id: string;
  group_id: string;
  name: string;
  name_ar: string | null;
  price_delta: number;
  item_id: string | null;
  quantity: number | null;
  no_stock: boolean;
  menu_item_id?: string | null;
  channel_only?: boolean;
};

/** Add-ons (milk type, beans, extra acai…). Every add-on uses stock or is marked "no stock". */
export default async function AddonsPage() {
  const { supabase, t, locale } = await requireManager();
  const [groups, options, items, links, menu, choiceLinks, channels, optPrices, costs] = await Promise.all([
    supabase.from("modifier_groups").select("*").order("sort").order("name"),
    supabase.from("modifier_options").select("*").order("sort").order("name"),
    supabase.from("items").select("id, name, name_ar, base_unit, unit_cost").order("name"),
    supabase.from("menu_item_modifier_groups").select("group_id"),
    supabase.from("menu_items").select("id, name, name_ar, category, active").order("name"),
    // Recipe lines that use a group as the customer's choice (empty before that database update).
    supabase.from("recipe_lines").select("choice_group_id").not("choice_group_id", "is", null),
    supabase.from("channels").select("id, name, name_ar").eq("active", true).order("sort"),
    // Own add-on prices per channel (empty before that database update).
    supabase.from("modifier_option_prices").select("option_id, channel_id, price"),
    supabase.from("menu_item_costs").select("menu_item_id, portion_cost"),
  ]);
  if (missingTable(groups.error)) return <DbUpdateNeeded text={t.dbUpdateNeeded} />;
  const opts = (options.data ?? []) as Opt[];
  const itemById = new Map((items.data ?? []).map((i) => [i.id, i]));
  const menuItems = (menu.data ?? []) as { id: string; name: string; name_ar: string | null; category: string | null; active: boolean }[];
  const menuById = new Map(menuItems.map((m) => [m.id, m]));
  const costByMenu = new Map((costs.data ?? []).map((c) => [c.menu_item_id as string, Number(c.portion_cost ?? 0)]));
  const chans = (channels.data ?? []) as { id: string; name: string; name_ar: string | null }[];
  const chanById = new Map(chans.map((c) => [c.id, c]));
  const priceOf = new Map<string, Map<string, number>>();
  for (const p of optPrices.error ? [] : optPrices.data ?? []) {
    if (!priceOf.has(p.option_id)) priceOf.set(p.option_id, new Map());
    priceOf.get(p.option_id)!.set(p.channel_id, Number(p.price));
  }
  const usedBy = new Map<string, number>();
  const choiceUse = new Map<string, number>();
  for (const l of (choiceLinks.error ? [] : choiceLinks.data ?? []) as { choice_group_id: string }[]) {
    choiceUse.set(l.choice_group_id, (choiceUse.get(l.choice_group_id) ?? 0) + 1);
  }
  for (const l of links.data ?? []) usedBy.set(l.group_id, (usedBy.get(l.group_id) ?? 0) + 1);
  const cats = [...new Set(menuItems.map((m) => m.category).filter(Boolean))] as string[];
  const unit = (u?: string) => (u === "g" ? t.unit_g : u === "ml" ? t.unit_ml : t.unit_pcs);

  const OptionFields = ({ o, groupId }: { o?: Opt; groupId: string }) => (
    <>
      <input type="hidden" name="group_id" value={groupId} />
      {o && <input type="hidden" name="id" value={o.id} />}
      <div className="grid grid-cols-2 gap-2">
        <input name="name" required defaultValue={o?.name} placeholder={t.name} className="input" />
        <input name="name_ar" defaultValue={o?.name_ar ?? ""} placeholder={t.nameAr} dir="rtl" className="input" />
        <input name="price_delta" defaultValue={o?.price_delta ?? ""} inputMode="decimal" placeholder={t.extraPrice} className="input num" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="no_stock" defaultChecked={o?.no_stock} /> {t.noStock}
        </label>
        <select name="item_id" defaultValue={o?.item_id ?? ""} className="input">
          <option value="">{t.usesStockItem}…</option>
          {(items.data ?? []).map((i) => (
            <option key={i.id} value={i.id}>{localName(i, locale)} ({unit(i.base_unit)})</option>
          ))}
        </select>
        <input name="quantity" defaultValue={o?.quantity ?? ""} inputMode="decimal" placeholder={t.quantity} className="input num" />
        <label className="col-span-2 text-sm">
          {t.soldAsMenuItem}
          <select name="menu_item_id" defaultValue={o?.menu_item_id ?? ""} className="input mt-1">
            <option value="">{t.notAMenuItem}</option>
            {menuItems.filter((m) => m.active || m.id === o?.menu_item_id).map((m) => (
              <option key={m.id} value={m.id}>{localName(m, locale)}</option>
            ))}
          </select>
        </label>
      </div>
      {chans.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{t.optionChannelPrices}</legend>
          <p className="muted text-xs">{t.channelPricesHint}</p>
          <div className="grid grid-cols-2 gap-2 @md:grid-cols-3">
            {chans.map((c) => (
              <label key={c.id} className="text-sm">
                {localName(c, locale)}
                <input
                  name={`cp_${c.id}`}
                  defaultValue={o ? priceOf.get(o.id)?.get(c.id) ?? "" : ""}
                  inputMode="decimal"
                  className="input num mt-1"
                />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="channel_only" defaultChecked={o?.channel_only} /> {t.channelOnly}
          </label>
        </fieldset>
      )}
    </>
  );

  return (
    <>
      <PageHeader title={t.addons} back="/more" />
      <p className="muted mb-1">{t.addonsHint}</p>
      <p className="muted mb-1 text-sm">{t.choiceAddonHint}</p>
      <p className="muted mb-3 text-sm">{t.dealAddonHint}</p>
      <details className="card mb-4">
        <summary className="cursor-pointer font-semibold">+ {t.newAddonGroup}</summary>
        <form action={saveGroup} className="mt-3 grid grid-cols-2 gap-2">
          <input name="name" required placeholder={t.addonGroupName} className="input col-span-2" />
          <input name="name_ar" placeholder={t.nameAr} dir="rtl" className="input col-span-2" />
          <label className="text-sm">{t.minPick}<input name="min_select" defaultValue="0" inputMode="numeric" className="input num" /></label>
          <label className="text-sm">{t.maxPick}<input name="max_select" defaultValue="1" inputMode="numeric" className="input num" /></label>
          <SubmitButton className="btn-primary col-span-2">{t.add}</SubmitButton>
        </form>
      </details>
      {(groups.data ?? []).length === 0 && <Empty icon="plusCircle" title={t.emptyAddonsTitle}>{t.emptyAddons}</Empty>}
      <div className="space-y-4">
        {(groups.data ?? []).map((g) => (
          <section key={g.id} className="card space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="h2">{localName(g, locale)}</h2>
                <p className="muted text-xs">
                  {t.minPick} {g.min_select} · {t.maxPick} {g.max_select} · {t.usedOnItems}: {usedBy.get(g.id) ?? 0}
                  {(choiceUse.get(g.id) ?? 0) > 0 && <> · {t.recipeChoiceOn}: {choiceUse.get(g.id)}</>}
                </p>
              </div>
              <form action={deleteGroup}>
                <input type="hidden" name="id" value={g.id} />
                <SubmitButton className="icon-btn text-bean-500 hover:text-danger-ink" confirmText={t.areYouSure} label={t.delete}>
                  <Icon size="sm" name="trash" />
                </SubmitButton>
              </form>
            </div>
            <ul className="space-y-2">
              {opts.filter((o) => o.group_id === g.id).map((o) => {
                const it = o.item_id ? itemById.get(o.item_id) : null;
                const deal = o.menu_item_id ? menuById.get(o.menu_item_id) : null;
                const cost = deal
                  ? costByMenu.get(deal.id) ?? null
                  : it?.unit_cost != null && o.quantity ? Number(it.unit_cost) * Number(o.quantity) : null;
                const own = [...(priceOf.get(o.id) ?? new Map<string, number>())].filter(([c]) => chanById.has(c));
                return (
                  <li key={o.id} className="tile">
                    <details>
                      <summary className="flex cursor-pointer items-center justify-between gap-2">
                        <span className="font-semibold">
                          {localName(o, locale)}
                          {deal && <span className="badge-accent ms-1">{t.dealLabel}: {localName(deal, locale)}</span>}
                          {!o.item_id && !o.no_stock && !deal && !choiceUse.has(o.group_id) && <span className="ms-1 text-warning-ink" title={t.addonNoStockWarn}>⚠</span>}
                        </span>
                        <span className="num text-end text-sm">
                          {!o.channel_only && <>+{fmtAED(o.price_delta, locale)}</>}
                          {own.map(([c, p]) => (
                            <span key={c} className="block text-xs">{localName(chanById.get(c)!, locale)} {fmtAED(p, locale)}</span>
                          ))}
                          {cost != null && <span className="muted ms-1 text-xs">({t.cost} {fmtAED(cost, locale)})</span>}
                        </span>
                      </summary>
                      <form action={saveOption} className="mt-2 space-y-2">
                        <OptionFields o={o} groupId={g.id} />
                        <div className="flex gap-2">
                          <SubmitButton className="btn-primary btn-sm">{t.save}</SubmitButton>
                          <button formAction={deleteOption} className="btn-danger btn-sm">{t.delete}</button>
                        </div>
                      </form>
                    </details>
                  </li>
                );
              })}
            </ul>
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-accent-ink">+ {t.addOption}</summary>
              <form action={saveOption} className="mt-2 space-y-2">
                <OptionFields groupId={g.id} />
                <SubmitButton className="btn-primary btn-sm">{t.add}</SubmitButton>
              </form>
            </details>
            {cats.length > 0 && (
              <form action={attachToCategory} className="flex gap-2">
                <input type="hidden" name="group_id" value={g.id} />
                <select name="category" aria-label={t.category} className="input min-h-9 text-sm">
                  {cats.map((c) => <option key={c}>{c}</option>)}
                </select>
                <SubmitButton className="btn-secondary btn-sm shrink-0">{t.attachToCategory}</SubmitButton>
              </form>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
