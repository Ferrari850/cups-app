"use client";

import { useState, useTransition } from "react";
import type { Dict } from "@/lib/i18n";
import type { Locale } from "@/lib/format";
import { formatPhone, normalizePhone, type FoundCustomer } from "@/lib/customers";
import { Icon } from "@/components/icons";
import StampDots from "@/components/stamp-card";
import CardQr from "@/components/card-qr";
import { findCustomer, giveBonusStamps } from "./actions";

/**
 * The customer on this order (stamp card). card: what the database said when we looked them up;
 * none when the POS is offline (the order adds the stamps when it is sent).
 */
export type Member = { phone: string; card?: FoundCustomer };

/** Stamp card box on the order: type the customer's phone, see their stamps and free drinks. */
export default function StampBox({
  t,
  online,
  isManager,
  member,
  onChange,
  willEarn,
  freeLeft,
}: {
  t: Dict;
  locale: Locale;
  online: boolean;
  isManager: boolean;
  member: Member | null;
  onChange: (m: Member | null) => void;
  willEarn: number;
  freeLeft: number;
}) {
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function look() {
    setErr(null);
    const p = normalizePhone(phone);
    if (!p) return setErr(t.badPhone);
    if (!online || !navigator.onLine) return onChange({ phone: p });
    start(async () => {
      const r = await findCustomer(p).catch(() => null);
      // No answer (connection dropped): carry on with the phone only; stamps are added when the order is sent.
      if (!r) return onChange({ phone: p });
      if (!r.ok) return setErr(`${t.error}: ${r.error}`);
      onChange({ phone: p, card: r.customer });
    });
  }

  function bonus(n: number) {
    const c = member?.card;
    if (!c?.found) return;
    start(async () => {
      const r = await giveBonusStamps(c.id, n).catch(() => null);
      if (!r?.ok) return setErr(t.error);
      onChange({ ...member!, card: { ...c, ...r.card, found: true, phone: c.phone } });
    });
  }

  if (!member) {
    return (
      <div className="rounded-2xl bg-accent-soft p-2">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            look();
          }}
        >
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t.stampPhone}
            type="tel"
            inputMode="tel"
            dir="ltr"
            className="input num min-w-0 flex-1"
          />
          <button type="submit" className="btn-primary shrink-0" disabled={pending || !phone.trim()}>
            <Icon size="sm" name="cup" /> {pending ? "…" : t.stampFind}
          </button>
        </form>
        {err && <p className="mt-1 text-sm text-danger-ink">{err}</p>}
      </div>
    );
  }

  const c = member.card;
  return (
    <div className="space-y-2 rounded-2xl bg-accent-soft p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-bold">
            {c?.found && c.name ? c.name : <span className="num" dir="ltr">{formatPhone(member.phone)}</span>}
            {c?.found && c.birthday_today && <span className="ms-1.5">🎂</span>}
          </div>
          <div className="text-xs text-bean-600">
            {!c ? t.stampOffline : !c.found ? t.stampNew : t.stampVisits.replace("{n}", String(c.visits))}
          </div>
        </div>
        <button type="button" onClick={() => onChange(null)} className="text-sm font-semibold text-bean-600" aria-label={t.clear}>
          ✕
        </button>
      </div>
      {c?.found && (
        <>
          <StampDots filled={c.card_stamps} total={c.per_reward} size="sm" />
          {(c.free_drinks > 0 || c.birthday_gift) && (
            <p className="rounded-xl bg-success-muted px-2 py-1 text-sm font-semibold text-success-ink">
              <Icon size="sm" name="gift" className="inline" />{" "}
              {c.birthday_gift && <>{t.birthdayGiftPos} · </>}
              {t.freeDrinksLeft.replace("{n}", String(Math.max(0, freeLeft)))}
            </p>
          )}
        </>
      )}
      {c?.found && online && <CardQr t={t} customerId={c.id} className="block" />}
      {c && !c.found && (
        <p className="flex items-center gap-1.5 text-xs text-bean-600">
          <Icon size="sm" name="qr" /> {t.stampQrAfterPay}
        </p>
      )}
      {willEarn > 0 && <p className="text-sm font-semibold text-accent-ink">{t.stampsThisOrder.replace("{n}", String(willEarn))}</p>}
      {isManager && c?.found && online && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-bean-600">{t.bonusStamps}</span>
          {[1, 2].map((n) => (
            <button key={n} type="button" disabled={pending} onClick={() => bonus(n)} className="btn-secondary btn-sm num">
              +{n}
            </button>
          ))}
        </div>
      )}
      {err && <p className="field-error" role="alert">{err}</p>}
    </div>
  );
}
