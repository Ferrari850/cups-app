"use client";

import { useActionState } from "react";
import type { Dict } from "@/lib/i18n";
import { sendMyLink } from "./actions";

export default function LinkForm({ t }: { t: Dict }) {
  const [state, action, pending] = useActionState(sendMyLink, undefined);
  if (state?.sent) return <p className="card text-center font-semibold text-green-800">{t.myLinkSent}</p>;
  return (
    <form action={action} className="card space-y-3">
      <label className="label" htmlFor="phone">{t.myPhone}</label>
      <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required dir="ltr" placeholder="05X XXX XXXX" className="input num text-lg" />
      {state?.error === "badPhone" && <p className="text-sm text-red-700">{t.badPhone}</p>}
      {state?.error === "noMessages" && <p className="text-sm text-amber-800">{t.myNoMessages}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "…" : t.mySendLink}</button>
    </form>
  );
}
