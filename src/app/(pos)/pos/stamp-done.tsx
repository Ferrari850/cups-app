"use client";

import { useState, useTransition } from "react";
import qrcode from "qrcode-generator";
import type { Dict } from "@/lib/i18n";
import type { Locale } from "@/lib/format";
import { formatPhone, freeDrinks, type OrderCustomer } from "@/lib/customers";
import StampDots from "@/components/stamp-card";
import { customerQrLink } from "./actions";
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
  const [qr, setQr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (offline || !placed) {
    return (
      <p className="mt-4 rounded-2xl bg-accent-soft px-3 py-3 text-center text-sm font-semibold text-accent-ink">
        {earn > 0 ? t.stampsLater.replace("{n}", String(earn)) : t.stampOffline}
      </p>
    );
  }

  function showQr() {
    start(async () => {
      const link = await customerQrLink(placed!.id).catch(() => null);
      if (!link) return;
      const q = qrcode(0, "M");
      q.addData(link);
      q.make();
      setQr(q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }));
    });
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
      {freeDrinks(placed) > 0 && <p className="text-sm font-semibold text-green-800">{t.freeDrinksLeft.replace("{n}", String(freeDrinks(placed)))}</p>}
      {placed.new && <p className="text-sm">{t.stampJoined}</p>}
      {qr ? (
        <div className="mx-auto w-52 rounded-2xl bg-white p-2">
          <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-1 text-xs text-black">{t.scanForCard}</p>
        </div>
      ) : (
        <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={showQr}>
          {pending ? "…" : t.showCardQr}
        </button>
      )}
    </div>
  );
}
