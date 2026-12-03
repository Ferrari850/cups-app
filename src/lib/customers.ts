/** Stamp card: shared by the POS, the customer's page and the manager pages. Mirrors migration 0013. */

/** What the database returns for a customer at the POS (public.customer_card). */
export type CustomerCard = {
  id: string;
  name: string | null;
  stamps: number;
  per_reward: number;
  free_drinks: number;
  card_stamps: number;
  birthday_gift: boolean;
  birthday_gift_until: string | null;
  birthday_today: boolean;
  visits: number;
};

export type FoundCustomer = (CustomerCard & { found: true; phone: string }) | { found: false; phone: string };

/** Placed order's customer part: the card after this order, the stamps it earned, and whether they just joined. */
export type OrderCustomer = CustomerCard & { earned: number; new: boolean };

export type LoyaltySettings = {
  loyalty_enabled?: boolean;
  stamps_per_reward?: number;
  stamp_categories?: string[];
  double_stamps_on?: string | null;
  birthday_messages?: boolean;
  birthday_gift_days?: number;
};

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹";

/**
 * One form for every phone number (same as public.normalize_phone): digits only, with the country
 * code. UAE mobiles typed without it get 971: 050 123 4567, +971 50 123 4567 and 00971501234567
 * all become 971501234567. Returns null when it can't be a phone number.
 */
export function normalizePhone(p: string | null | undefined): string | null {
  let d = (p ?? "").replace(/[٠-٩۰-۹]/g, (c) => String(AR_DIGITS.indexOf(c) % 10)).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("05")) d = "971" + d.slice(1);
  else if (d.length === 9 && d.startsWith("5")) d = "971" + d;
  if (d.length < 8 || d.length > 15) return null;
  return d;
}

/** For screens: +971 50 123 4567. */
export function formatPhone(raw: string): string {
  const p = raw.replace(/^\+/, ""); // stored without "+"; tolerate one that slipped in
  const m = /^971(5\d)(\d{3})(\d{4})$/.exec(p);
  if (m) return `+971 ${m[1]} ${m[2]} ${m[3]}`;
  return `+${p}`;
}

/** Only the last 3 digits, for lists that staff may see over a shoulder. */
export function maskPhone(p: string): string {
  return p.length > 3 ? `${"•".repeat(Math.min(6, p.length - 3))}${p.slice(-3)}` : p;
}

/** Does this menu category earn stamps? */
export function earnsStamps(category: string | null | undefined, categories: string[] | undefined) {
  return !!category && (categories ?? []).includes(category);
}

/** Stamps an order would earn: one per cup in a stamp category (free drinks excluded), doubled on a double stamps day. */
export function stampsFor(
  lines: { category: string | null | undefined; qty: number; reward?: boolean }[],
  s: Pick<LoyaltySettings, "stamp_categories" | "double_stamps_on">,
  today: string,
) {
  const cups = lines.reduce((n, l) => n + (!l.reward && earnsStamps(l.category, s.stamp_categories) ? l.qty : 0), 0);
  return cups * (s.double_stamps_on === today ? 2 : 1);
}

/** Free drinks a customer can use now: the birthday gift (if still valid) plus one per full card. */
export function freeDrinks(c: Pick<CustomerCard, "free_drinks" | "birthday_gift">) {
  return c.free_drinks + (c.birthday_gift ? 1 : 0);
}

/** "12 March" style, from month and day only (the year is never asked). */
export function birthdayLabel(month: number | null, day: number | null, locale: "en" | "ar") {
  if (!month || !day) return null;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-AE-u-nu-latn" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, month - 1, day)),
  );
}

/** Days in a month (February allows 29). */
export function daysInMonth(month: number) {
  return new Date(Date.UTC(2000, month, 0)).getUTCDate();
}
