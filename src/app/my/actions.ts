"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import { daysInMonth, normalizePhone } from "@/lib/customers";
import { customerLink, messagingReady, sendCustomerMessage, siteUrl } from "@/lib/messaging";
import { getMe } from "./data";

/** The customer saves their name, birthday, language and which messages they want. */
export async function saveMyProfile(token: string, form: FormData) {
  const got = await getMe(token);
  if (!got) redirect("/my");
  const month = Number(form.get("birth_month")) || null;
  let day = Number(form.get("birth_day")) || null;
  if (!month || !day) day = null;
  else if (day > daysInMonth(month)) day = daysInMonth(month);
  const locale = form.get("locale") === "ar" ? "ar" : "en";
  await got.db
    .from("customers")
    .update({
      name: String(form.get("name") ?? "").trim().slice(0, 60) || null,
      birth_month: day ? month : null,
      birth_day: day,
      locale,
      birthday_messages: form.get("birthday_messages") === "on",
      offers_messages: form.get("offers_messages") === "on",
    })
    .eq("id", got.me.id);
  (await cookies()).set("locale", locale, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath(`/my/${token}`);
  redirect(`/my/${token}?saved=1`);
}

/** "Delete my data": removes the customer and their stamps. Receipts stay for VAT, without their name. */
export async function deleteMyData(token: string, form: FormData) {
  if (form.get("sure") !== "on") redirect(`/my/${token}?confirm=1#delete`);
  await createServiceClient().rpc("customer_forget", { p_token: token });
  redirect("/my?deleted=1");
}

/**
 * "Send me my link": the customer types their phone. If it is on the stamp card (and messages are
 * set up), the link goes to that phone. The answer is the same either way, so nobody can test
 * which numbers are customers. At most one every 2 minutes and 3 a day per number.
 */
export async function sendMyLink(_prev: { sent?: boolean; error?: string } | undefined, form: FormData) {
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  if (!phone) return { error: "badPhone" };
  if (!messagingReady()) return { error: "noMessages" };
  const db = createServiceClient();
  const { data: c } = await db.from("customers").select("id, phone, name, locale, link_token, link_sent_at").eq("phone", phone).maybeSingle();
  if (c) {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await db.from("customer_messages").select("id", { count: "exact", head: true }).eq("customer_id", c.id).eq("kind", "link").gte("created_at", since);
    const recent = c.link_sent_at && Date.now() - new Date(c.link_sent_at).getTime() < 2 * 60 * 1000;
    if (!recent && (count ?? 0) < 3) {
      await db.from("customers").update({ link_sent_at: new Date().toISOString() }).eq("id", c.id);
      const { data: s } = await db.from("cafe_settings").select("name").maybeSingle();
      await sendCustomerMessage(c.id, {
        to: c.phone,
        kind: "link",
        name: c.name,
        link: customerLink(await siteUrl(), c.link_token),
        locale: c.locale === "ar" ? "ar" : "en",
        cafe: s?.name ?? "CUPS",
      });
    }
  }
  return { sent: true };
}
