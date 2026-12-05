"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/session";
import { siteUrl } from "@/lib/messaging";
import { registerWebhook, ziinaReady } from "@/lib/ziina";

const done = () => revalidatePath("/tables");

/** Ordering by QR on or off for the whole cafe. */
export async function setTableOrdering(form: FormData) {
  const { supabase } = await requireManager();
  const on = form.get("on") === "1";
  const { error } = await supabase.from("cafe_settings").update({ table_ordering: on }).eq("id", true);
  if (error) throw new Error(error.message);
  done();
}

/**
 * One table or drive-thru spot by name ("5", "Terrace 2", "Lane 1"), or 1 to N at once (existing
 * numbers are skipped). Tables and drive-thru spots are numbered separately.
 */
export async function addTables(form: FormData) {
  const { supabase } = await requireManager();
  const drive = form.get("kind") === "drive_thru";
  const label = String(form.get("label") ?? "").trim().slice(0, 20);
  const upto = Math.min(60, Math.max(0, Math.floor(Number(form.get("upto") ?? 0)) || 0));
  const { data: all } = await supabase.from("dining_tables").select("*");
  const existing = (all ?? []).filter((r) => (r.kind === "drive_thru") === drive);
  const have = new Set(existing.map((r) => String(r.label).trim().toLowerCase()));
  let sort = Math.max(0, ...existing.map((r) => r.sort ?? 0));
  const rows: { label: string; sort: number; kind?: string }[] = [];
  const dup = `/tables?error=duplicate${drive ? "&kind=drive_thru" : ""}`;
  if (label) {
    if (have.has(label.toLowerCase())) redirect(dup);
    rows.push({ label, sort: Number(label) > 0 ? Number(label) : ++sort });
  } else {
    for (let i = 1; i <= upto; i++) if (!have.has(String(i))) rows.push({ label: String(i), sort: i });
  }
  if (!rows.length) return;
  const { error } = await supabase.from("dining_tables").insert(drive ? rows.map((r) => ({ ...r, kind: "drive_thru" })) : rows);
  if (error) {
    if (error.code === "23505") redirect(dup);
    throw new Error(error.message);
  }
  done();
}

export async function setTableActive(form: FormData) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from("dining_tables").update({ active: form.get("active") === "1" }).eq("id", String(form.get("id")));
  if (error) throw new Error(error.message);
  done();
}

/** A new QR link for a table: the old printed code stops working (e.g. someone took a photo of it). */
export async function newTableLink(form: FormData) {
  const { supabase } = await requireManager();
  const token = randomBytes(12).toString("base64url");
  const { error } = await supabase.from("dining_tables").update({ token }).eq("id", String(form.get("id")));
  if (error) throw new Error(error.message);
  done();
}

export async function deleteTable(form: FormData) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from("dining_tables").delete().eq("id", String(form.get("id")));
  if (error) throw new Error(error.message);
  done();
}

/** Customers can pay on their phone (Ziina) or not; paying at the counter always stays. */
export async function setOnlinePayment(form: FormData) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from("cafe_settings").update({ online_payment: form.get("on") === "1" }).eq("id", true);
  if (error) throw new Error(error.message);
  done();
}

/** Tells Ziina to report payments to this app straight away (otherwise checked every few minutes). */
export async function connectZiinaUpdates() {
  await requireManager();
  if (!ziinaReady()) redirect("/tables?ziina=nokey");
  const secret = process.env.ZIINA_WEBHOOK_SECRET?.trim() || undefined;
  const ok = await registerWebhook(`${await siteUrl()}/api/ziina/webhook`, secret)
    .then((r) => r.success !== false)
    .catch((e) => (console.error("ziina webhook", e), false));
  redirect(ok ? "/tables?ziina=connected" : "/tables?ziina=failed");
}
