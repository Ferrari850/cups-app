"use client";

import { useTransition } from "react";
import { setDoubleToday } from "./actions";

export default function DoubleToggle({ on, label, hint }: { on: boolean; label: string; hint: string }) {
  const [pending, start] = useTransition();
  return (
    <label className="card flex items-center gap-3">
      <input type="checkbox" checked={on} disabled={pending} onChange={(e) => start(() => setDoubleToday(e.target.checked))} className="h-5 w-5" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="block text-xs text-bean-600">{hint}</span>
      </span>
      {on && <span className="badge bg-green-100 text-green-800">×2</span>}
    </label>
  );
}
