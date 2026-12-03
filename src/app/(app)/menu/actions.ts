"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/session";

const n = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim().replace(",", ".");
  return s === "" ? null : Number(s);
};

function read(form: FormData) {
  const station = String(form.get("station") ?? "");
  return {
    // Only sent once the bar & kitchen database update has run.
    ...(station === "bar" || station === "kitchen" ? { station } : {}),
    name: String(form.get("name") ?? "").trim(),
    name_ar: String(form.get("name_ar") ?? "").trim() || null,
    category: String(form.get("category") ?? "").trim() || null,
    selling_price: n(form.get("selling_price")),
    yield_portions: n(form.get("yield_portions")) || 1,
    notes: String(form.get("notes") ?? "").trim() || null,
  };
}

export async function createMenuItem(form: FormData) {
  const { supabase } = await requireManager();
  const { data, error } = await supabase.from("menu_items").insert(read(form)).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/menu");
  redirect(`/menu/${data.id}`);
}

export async function updateMenuItem(form: FormData) {
  const { supabase } = await requireManager();
  const id = String(form.get("id"));
  await supabase.from("menu_items").update(read(form)).eq("id", id);
  revalidatePath("/menu");
  revalidatePath(`/menu/${id}`);
}

export async function deleteMenuItem(form: FormData) {
  const { supabase } = await requireManager();
  await supabase.from("menu_items").delete().eq("id", String(form.get("id")));
  revalidatePath("/menu");
  redirect("/menu");
}

export async function addRecipeLine(form: FormData) {
  const { supabase } = await requireManager();
  const menuId = String(form.get("menu_item_id"));
  const quantity = n(form.get("quantity"));
  const item_id = String(form.get("item_id") ?? "");
  if (!item_id || !quantity || quantity <= 0) return;
  const { error } = await supabase.from("recipe_lines").insert({
    menu_item_id: menuId,
    item_id,
    quantity,
    waste_pct: n(form.get("waste_pct")) ?? 0,
    sort: Date.now() % 1_000_000,
    // Packaging lines are per portion. Only sent for packaging, so ingredients still save before the update runs.
    ...(form.get("packaging") === "1" ? { packaging: true } : {}),
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/menu/${menuId}`);
  revalidatePath("/menu");
}

export async function updateRecipeLine(form: FormData) {
  const { supabase } = await requireManager();
  const menuId = String(form.get("menu_item_id"));
  const quantity = n(form.get("quantity"));
  if (!quantity || quantity <= 0) return;
  // The customer choice box only shows once the recipe choices database update has run.
  const choice = form.has("choice_group_id") ? { choice_group_id: String(form.get("choice_group_id") ?? "") || null } : {};
  await supabase
    .from("recipe_lines")
    .update({ quantity, waste_pct: n(form.get("waste_pct")) ?? 0, ...choice })
    .eq("id", String(form.get("id")));
  if (form.has("choice_group_id")) revalidatePath("/addons");
  revalidatePath(`/menu/${menuId}`);
  revalidatePath("/menu");
}

export async function deleteRecipeLine(form: FormData) {
  const { supabase } = await requireManager();
  const menuId = String(form.get("menu_item_id"));
  await supabase.from("recipe_lines").delete().eq("id", String(form.get("id")));
  revalidatePath(`/menu/${menuId}`);
  revalidatePath("/menu");
}

export async function setMenuFlags(form: FormData) {
  const { supabase } = await requireManager();
  const id = String(form.get("id"));
  await supabase
    .from("menu_items")
    .update({ active: form.get("active") === "on", sold_out: form.get("sold_out") === "on" })
    .eq("id", id);
  revalidatePath(`/menu/${id}`);
  revalidatePath("/menu");
  revalidatePath("/pos");
}

export async function setItemGroups(form: FormData) {
  const { supabase } = await requireManager();
  const id = String(form.get("id"));
  const groups = form.getAll("group").map(String);
  await supabase.from("menu_item_modifier_groups").delete().eq("menu_item_id", id);
  if (groups.length) {
    await supabase.from("menu_item_modifier_groups").insert(groups.map((group_id) => ({ menu_item_id: id, group_id })));
  }
  revalidatePath(`/menu/${id}`);
  revalidatePath("/pos");
}

/** Fixed price per channel; an empty box goes back to the channel's rule. */
export async function setChannelPrices(form: FormData) {
  const { supabase } = await requireManager();
  const id = String(form.get("id"));
  const set: { menu_item_id: string; channel_id: string; price: number }[] = [];
  const clear: string[] = [];
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("p_")) continue;
    const price = n(v);
    if (price == null || price < 0) clear.push(k.slice(2));
    else set.push({ menu_item_id: id, channel_id: k.slice(2), price });
  }
  if (clear.length) await supabase.from("channel_prices").delete().eq("menu_item_id", id).in("channel_id", clear);
  if (set.length) await supabase.from("channel_prices").upsert(set);
  revalidatePath(`/menu/${id}`);
  revalidatePath("/prices");
  revalidatePath("/pos");
}

/** Ids from the record table: plain ids only, at most a few hundred. */
function cleanIds(ids: unknown): string[] {
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500) : [];
}

/** Price edited in place in the menu table. Same rule as the item page: a number, 0 or more. */
export async function setMenuPrice(id: string, _col: string, value: string) {
  const { supabase, t } = await requireManager();
  const v = value.trim().replace(",", ".").replace(/^AED\s*/i, "");
  const price = v === "" ? null : Number(v);
  if (price != null && (!Number.isFinite(price) || price < 0)) return { ok: false, error: t.priceInvalid };
  const { error } = await supabase.from("menu_items").update({ selling_price: price }).eq("id", cleanIds([id])[0] ?? "");
  if (error) return { ok: false, error: error.message };
  revalidatePath("/menu");
  revalidatePath(`/menu/${id}`);
  return { ok: true };
}

/** Bulk changes from the menu table: sold out / back on sale, hide / show on the POS, bar / kitchen. */
export async function bulkMenu(op: "sold_out" | "on_sale" | "hide" | "show" | "bar" | "kitchen", ids: string[]) {
  const { supabase } = await requireManager();
  const list = cleanIds(ids);
  if (!list.length) return { ok: true };
  const patch =
    op === "sold_out" ? { sold_out: true } : op === "on_sale" ? { sold_out: false } : op === "hide" ? { active: false } : op === "show" ? { active: true } : { station: op };
  const { error } = await supabase.from("menu_items").update(patch).in("id", list);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/menu");
  revalidatePath("/pos");
  return { ok: true };
}
