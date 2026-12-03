"use client";

import { useActionState } from "react";
import type { Dict } from "@/lib/i18n";
import { changePassword, setPin, updateProfile } from "./actions";

export default function ProfileForms({ t, name, phone, isManager }: { t: Dict; name: string; phone: string; isManager?: boolean }) {
  const [p, saveProfile, savingProfile] = useActionState(updateProfile, undefined);
  const [pw, savePw, savingPw] = useActionState(changePassword, undefined);
  const [pin, savePin, savingPin] = useActionState(setPin, undefined);
  return (
    <div className="space-y-4">
      <form action={saveProfile} className="card space-y-3">
        <div>
          <label className="block">
            <span className="label">{t.name}</span>
            <input name="full_name" defaultValue={name} required autoComplete="name" enterKeyHint="next" className="input" />
          </label>
        </div>
        <div>
          <label className="block">
            <span className="label">{t.phone}</span>
            <input name="phone" defaultValue={phone} type="tel" autoComplete="tel" enterKeyHint="done" className="input" dir="ltr" />
          </label>
        </div>
        {p?.error && <p className="field-error" role="alert">{p.error}</p>}
        <button className="btn-primary" disabled={savingProfile}>{p?.ok ? "✓ " : ""}{t.save}</button>
      </form>
      <form action={savePw} className="card space-y-3">
        <div>
          <label className="block">
            <span className="label">{t.newPassword}</span>
            <input name="password" type="password" minLength={6} required autoComplete="new-password" className="input" dir="ltr" />
          </label>
        </div>
        {pw?.error && <p className="field-error" role="alert">{pw.error}</p>}
        {pw?.ok && <p className="text-sm text-success-ink">{t.passwordChanged}</p>}
        <button className="btn-secondary" disabled={savingPw}>{t.changePassword}</button>
      </form>
      {isManager && (
        <form action={savePin} className="card space-y-3">
          <div>
            <label className="block">
              <span className="label">{t.managerPin}</span>
              <input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4,6}" required autoComplete="off" className="input num" dir="ltr" />
            </label>
            <p className="muted mt-1 text-xs">{t.pinHint}</p>
          </div>
          {pin?.error && <p className="field-error" role="alert">{pin.error}</p>}
          {pin?.ok && <p className="text-sm text-success-ink">✓ {t.saved}</p>}
          <button className="btn-secondary" disabled={savingPin}>{t.setPin}</button>
        </form>
      )}
    </div>
  );
}
