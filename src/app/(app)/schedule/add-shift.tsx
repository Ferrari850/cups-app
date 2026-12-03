"use client";

import { useActionState, useEffect, useState } from "react";
import type { Dict } from "@/lib/i18n";
import { fmtDay, type Locale } from "@/lib/format";
import { addShift } from "./actions";
import Sheet from "@/components/sheet";
import { toast } from "@/lib/feedback";

export default function AddShift({
  t,
  staff,
  days,
  locale,
}: {
  t: Dict;
  staff: { id: string; full_name: string }[];
  days: string[];
  locale: Locale;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addShift, undefined);
  const [formKey, setFormKey] = useState(0);
  useEffect(() => {
    if (state?.ok) {
      setFormKey((k) => k + 1);
      toast(t.saved);
    } else if (state && !state.ok) toast(state.error === "staff" ? t.staffMember : t.error, "error");
  }, [state, t]);

  if (!open)
    return (
      <button className="btn-primary flex-1 sm:flex-none" onClick={() => setOpen(true)}>
        + {t.addShift}
      </button>
    );

  return (
    <Sheet onClose={() => setOpen(false)} label={t.addShift} closeLabel={t.close}>
      <form key={formKey} action={action} className="space-y-3">
        <h2 className="h2 pe-10">{t.addShift}</h2>
        <div>
          <p className="label" id="shift-staff">{t.staffMember}</p>
          <div role="group" aria-labelledby="shift-staff" className="grid max-h-44 grid-cols-2 gap-1 overflow-y-auto rounded-xl border border-line p-2">
            {staff.map((s) => (
              <label key={s.id} className="flex items-center gap-2 rounded-lg p-1.5 text-sm has-[:checked]:bg-bean-100 coarse:min-h-11">
                <input type="checkbox" name="staff_id" value={s.id} className="h-4 w-4 accent-bean-700 coarse:h-5 coarse:w-5" />
                <span className="truncate">{s.full_name}</span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <label className="block">
            <span className="label">{t.date}</span>
            <select name="date" className="input" required>
              {days.map((d) => (
                <option key={d} value={d}>{fmtDay(d + "T12:00:00Z", locale)}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block">
              <span className="label">{t.start}</span>
              <input type="time" name="start" defaultValue="07:00" required className="input num" />
            </label>
          </div>
          <div>
            <label className="block">
              <span className="label">{t.end}</span>
              <input type="time" name="end" defaultValue="15:00" required className="input num" />
            </label>
          </div>
        </div>
        <div>
          <label className="block">
            <span className="label">{t.station} <span className="muted">({t.optional})</span></span>
            <input name="station" placeholder={t.stationHint} className="input" />
          </label>
        </div>
        <div>
          <label className="block">
            <span className="label">{t.notes} <span className="muted">({t.optional})</span></span>
            <input name="notes" className="input" />
          </label>
        </div>
        {state && !state.ok && <p className="field-error" role="alert">{state.error === "staff" ? t.staffMember : state.error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary flex-1" disabled={pending} aria-busy={pending || undefined}>{pending ? t.saving : t.add}</button>
          <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>{t.close}</button>
        </div>
      </form>
    </Sheet>
  );
}
