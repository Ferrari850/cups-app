import "server-only";
import { cache } from "react";
import { createServiceClient } from "@/lib/supabase/server";
import type { Settings } from "@/lib/pos";

export type MyCustomer = {
  id: string;
  phone: string;
  name: string | null;
  birth_month: number | null;
  birth_day: number | null;
  locale: "en" | "ar";
  birthday_messages: boolean;
  offers_messages: boolean;
  stamps: number;
  birthday_gift_until: string | null;
  visits: number;
  created_at: string;
};

/** Link tokens are 24 url-safe characters (migration 0013). Anything else is not looked up. */
export const validToken = (t: string) => /^[A-Za-z0-9_-]{20,64}$/.test(t);

/** The customer behind a private link, and the cafe's settings. Server only (service role). */
export const getMe = cache(async (token: string) => {
  if (!validToken(token)) return null;
  const db = createServiceClient();
  const [{ data: c }, { data: s }] = await Promise.all([
    db
      .from("customers")
      .select("id, phone, name, birth_month, birth_day, locale, birthday_messages, offers_messages, stamps, birthday_gift_until, visits, created_at")
      .eq("link_token", token)
      .maybeSingle(),
    db.from("cafe_settings").select("*").maybeSingle(),
  ]);
  if (!c) return null;
  return { db, me: c as MyCustomer, settings: s as Settings | null };
});
