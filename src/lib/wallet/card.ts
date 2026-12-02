import "server-only";
import { createServiceClient } from "../supabase/server";
import { customerLink } from "../messaging";

/** What a Wallet card shows. Built the same way for Apple and Google. */
export type WalletCard = {
  id: string;
  token: string;
  locale: "en" | "ar";
  cafe: string;
  name: string | null;
  phoneEnd: string;
  cardStamps: number;
  perReward: number;
  freeDrinks: number;
  giftUntil: string | null; // birthday free drink, usable up to this day (yyyy-mm-dd)
  message: string | null; // the newest note: to this customer, or to everyone
  link: string; // their page: receipts and profile
  changedAt: string;
};

type Row = {
  id: string;
  phone: string;
  name: string | null;
  locale: string;
  stamps: number;
  birthday_gift_until: string | null;
  link_token: string;
  wallet_changed_at: string;
  wallet_message: string | null;
  wallet_message_at: string | null;
};
type SettingsRow = {
  name: string | null;
  name_ar: string | null;
  stamps_per_reward: number | null;
  wallet_message: string | null;
  wallet_message_at: string | null;
};

export const CARD_COLUMNS =
  "id, phone, name, locale, stamps, birthday_gift_until, link_token, wallet_changed_at, wallet_message, wallet_message_at";

const dubaiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());

export function buildCard(c: Row, s: SettingsRow | null, base: string): WalletCard {
  const per = Math.max(2, Number(s?.stamps_per_reward ?? 9));
  const locale = c.locale === "ar" ? "ar" : "en";
  const today = dubaiToday();
  const gift = c.birthday_gift_until && c.birthday_gift_until >= today ? c.birthday_gift_until : null;
  const mine = c.wallet_message && c.wallet_message_at ? { text: c.wallet_message, at: c.wallet_message_at } : null;
  const all = s?.wallet_message && s.wallet_message_at ? { text: s.wallet_message, at: s.wallet_message_at } : null;
  const message = mine && all ? (mine.at > all.at ? mine.text : all.text) : (mine?.text ?? all?.text ?? null);
  return {
    id: c.id,
    token: c.link_token,
    locale,
    cafe: (locale === "ar" && s?.name_ar) || s?.name || "CUPS",
    name: c.name,
    phoneEnd: c.phone.slice(-3),
    cardStamps: c.stamps % per,
    perReward: per,
    freeDrinks: Math.floor(c.stamps / per) + (gift ? 1 : 0),
    giftUntil: gift,
    message,
    link: customerLink(base, c.link_token),
    changedAt: c.wallet_changed_at,
  };
}

export async function loadSettings() {
  const { data } = await createServiceClient()
    .from("cafe_settings")
    .select("name, name_ar, stamps_per_reward, wallet_message, wallet_message_at")
    .maybeSingle();
  return data as SettingsRow | null;
}

/** One customer's card, by their private link token. */
export async function cardByToken(token: string, base: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const db = createServiceClient();
  const [{ data: c }, s] = await Promise.all([db.from("customers").select(CARD_COLUMNS).eq("link_token", token).maybeSingle(), loadSettings()]);
  return c ? buildCard(c as Row, s, base) : null;
}

export async function cardsById(ids: string[], base: string) {
  if (!ids.length) return [];
  const db = createServiceClient();
  const [{ data }, s] = await Promise.all([db.from("customers").select(CARD_COLUMNS).in("id", ids), loadSettings()]);
  return ((data ?? []) as Row[]).map((c) => buildCard(c, s, base));
}

/** Card text in the customer's language. */
export function cardText(locale: "en" | "ar") {
  return locale === "ar"
    ? {
        description: "بطاقة الأختام",
        stamps: "الأختام",
        coffee: "القهوة",
        free: "مشروبات مجانية",
        member: "العضو",
        gift: "هدية عيد الميلاد",
        giftValue: (d: string) => `مشروب مجاني حتى ${d}`,
        news: "رسالة",
        noNews: "شكرًا لزيارتك ☕",
        link: "بطاقتي وفواتيري",
        how: "كيف تعمل",
        howText: (per: number) => `ختم على كل كوب قهوة. ${per} أختام = مشروب مجاني. فقط أعطِ رقمك عند الطلب.`,
        stampsChanged: "بطاقتك الآن %@ ☕",
        freeChanged: "لديك %@ مشروب مجاني 🎁",
        giftChanged: "عيد ميلاد سعيد 🎂 %@",
      }
    : {
        description: "Stamp card",
        stamps: "STAMPS",
        coffee: "COFFEE",
        free: "FREE DRINKS",
        member: "MEMBER",
        gift: "BIRTHDAY",
        giftValue: (d: string) => `Free drink until ${d}`,
        news: "MESSAGE",
        noNews: "Thanks for visiting ☕",
        link: "My card & receipts",
        how: "How it works",
        howText: (per: number) => `One stamp for every coffee. ${per} stamps = a free drink. Just give your number when you order.`,
        stampsChanged: "Your card: %@ stamps ☕",
        freeChanged: "You have %@ free drinks 🎁",
        giftChanged: "Happy birthday 🎂 %@",
      };
}
