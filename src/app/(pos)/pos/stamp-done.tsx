"use client";

import type { Dict } from "@/lib/i18n";
import type { Locale } from "@/lib/format";
import { formatPhone, freeDrinks, type OrderCustomer } from "@/lib/customers";
import StampDots from "@/components/stamp-card";
import CardQr from "@/components/card-qr";
import type { Member } from "./stamp-box";

/** After the sale: the stamps it earned, and a QR code the customer scans to open their own page. */
export default function StampDone({
  t,
  member,
  placed,
  offline,
  earn,
}: {
  t: Dict;
  locale: Locale;
  member: Member;
  placed: OrderCustomer | null;
  offline: boolean;
  earn: number;
}) {
  if (offline || !placed) {
    return (
      <p className="mt-4 rounded-2xl bg-accent-soft px-3 py-3 text-center text-sm font-semibold text-accent-ink">
        {earn > 0 ? t.stampsLater.replace("{n}", String(earn)) : t.stampOffline}
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-2 rounded-2xl bg-accent-soft p-3 text-center">
      <div className="font-bold">
        {placed.name ?? <span dir="ltr">{formatPhone(member.phone)}</span>}
        {placed.earned > 0 && <span className="ms-2 text-accent-ink">+{placed.earned} ☕</span>}
      </div>
      <div className="flex justify-center">
        <StampDots filled={placed.card_stamps} total={placed.per_reward} size="sm" />
      </div>
      {freeDrinks(placed) > 0 && <p className="text-sm font-semibold text-success-ink">{t.freeDrinksLeft.replace("{n}", String(freeDrinks(placed)))}</p>}
      {placed.new && <p className="text-sm">{t.stampJoined}</p>}
      <CardQr t={t} customerId={placed.id} auto large />
    </div>
  );
}
