"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireManager } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/server";
import { customerLink, messagingReady, sendCustomerMessage, siteUrl } from "@/lib/messaging";
import { syncWallets } from "@/lib/wallet/sync";

/** Bonus stamps (or a correction with a negative number), with a note. */
export async function giveStamps(form: FormData) {
  const { supabase } = await requireManager();
  const id = String(form.get("id") ?? "");
  const n = Math.trunc(Number(form.get("stamps")));
  const { error } = await supabase.rpc("give_stamps", { p_customer: id, p_stamps: n, p_note: String(form.get("note") ?? "").slice(0, 120) });
  revalidatePath(`/customers/${id}`);
  if (!error) syncSoon(id);
  redirect(`/customers/${id}?${error ? "err=1" : "given=" + n}`);
}

function syncSoon(id: string) {
  after(async () => {
    await syncWallets(await siteUrl(), [id]).catch(() => undefined);
  });
}

/** A short note on this customer's Wallet card; it shows on their lock screen. Empty clears it. */
export async function sendWalletMessage(form: FormData) {
  await requireManager();
  const id = String(form.get("id") ?? "");
  const text = String(form.get("message") ?? "").trim().slice(0, 140);
  const { error } = await createServiceClient()
    .from("customers")
    .update({ wallet_message: text || null, wallet_message_at: text ? new Date().toISOString() : null })
    .eq("id", id);
  if (!error) syncSoon(id);
  revalidatePath(`/customers/${id}`);
  redirect(`/customers/${id}?${error ? "err=1" : "wmsg=1"}`);
}

/** Switches "double stamps today" on or off (from the customers page). */
export async function setDoubleToday(on: boolean) {
  const { supabase } = await requireManager();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  await supabase.from("cafe_settings").update({ double_stamps_on: on ? today : null }).eq("id", true);
  revalidatePath("/customers");
  revalidatePath("/pos");
}

/** Sends the customer their private link again (WhatsApp/SMS, if set up). */
export async function resendLink(form: FormData) {
  await requireManager();
  const id = String(form.get("id") ?? "");
  if (!messagingReady()) redirect(`/customers/${id}?msg=off`);
  const db = createServiceClient();
  const [{ data: c }, { data: s }] = await Promise.all([
    db.from("customers").select("id, phone, name, locale, link_token").eq("id", id).maybeSingle(),
    db.from("cafe_settings").select("name").maybeSingle(),
  ]);
  if (!c) redirect("/customers");
  const r = await sendCustomerMessage(c.id, {
    to: c.phone,
    kind: "link",
    name: c.name,
    link: customerLink(await siteUrl(), c.link_token),
    locale: c.locale === "ar" ? "ar" : "en",
    cafe: s?.name ?? "CUPS",
  });
  await db.from("customers").update({ link_sent_at: new Date().toISOString() }).eq("id", c.id);
  redirect(`/customers/${id}?msg=${r.status}`);
}

/** Removes a customer (e.g. when they ask in person). Their receipts stay, without their name or phone. */
export async function deleteCustomer(form: FormData) {
  await requireManager();
  const id = String(form.get("id") ?? "");
  const db = createServiceClient();
  const { data: c } = await db.from("customers").select("link_token").eq("id", id).maybeSingle();
  if (c) await db.rpc("customer_forget", { p_token: c.link_token });
  revalidatePath("/customers");
  redirect("/customers?deleted=1");
}
