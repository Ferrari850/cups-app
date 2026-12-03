"use client";

import { useRef, useState } from "react";

const chartFill = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"] as const;

export type BarDatum = { key: string; value: number; label: string; title?: string; hot?: boolean };

/**
 * A column chart that answers "how much, when?" by mouse, touch and keyboard alike.
 *  - Mouse: hover a column to read it.
 *  - Touch: tap a column, or drag a finger across the chart to scrub through the values.
 *  - Keyboard: focus the chart, then use the arrow keys, Home and End.
 * The value of the chosen column shows in a readout above the chart, so a finger never hides it.
 * With nothing chosen, the readout shows the highest column. Screen readers get every value.
 */
export function BarChart({
  data,
  label,
  every = 1,
  height = "h-36",
  series = 0,
}: {
  data: BarDatum[];
  label: string;
  every?: number;
  height?: string;
  series?: 0 | 1 | 2 | 3 | 4;
}) {
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const shown = active ?? (data.some((d) => d.value) ? peak : null);
  const cur = shown != null ? data[shown] : null;

  // Which column is under the pointer. The chart is always left-to-right (time runs that way).
  const at = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !data.length) return null;
    return Math.min(data.length - 1, Math.max(0, Math.floor(((clientX - r.left) / r.width) * data.length)));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const last = data.length - 1;
    const i = active ?? peak;
    const next = e.key === "ArrowRight" ? Math.min(last, i + 1) : e.key === "ArrowLeft" ? Math.max(0, i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : e.key === "Escape" ? null : undefined;
    if (next === undefined) return;
    e.preventDefault();
    setActive(next);
  };

  return (
    <figure aria-label={label} className="select-none">
      <figcaption className="mb-1 flex h-5 items-baseline justify-between gap-2 text-xs" aria-live="polite">
        {cur ? (
          <>
            <span className="truncate text-bean-600">{cur.label}</span>
            <span className={`num font-semibold ${active != null ? "text-bean-900" : "text-bean-600"}`}>{cur.title || cur.value}</span>
          </>
        ) : (
          <span />
        )}
      </figcaption>
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, data.length - 1)}
        aria-valuenow={shown ?? 0}
        aria-valuetext={cur ? `${cur.label}: ${cur.title || cur.value}` : undefined}
        className={`flex touch-pan-y items-stretch gap-[3px] rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus ${height}`}
        dir="ltr"
        onKeyDown={onKey}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && setActive(at(e.clientX))}
        onPointerDown={(e) => setActive(at(e.clientX))}
        onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
        onBlur={() => setActive(null)}
      >
        {data.map((d, i) => {
          const on = shown === i && active != null;
          const dim = active != null && !on;
          return (
            <div key={d.key} className="relative flex min-w-0 flex-1 flex-col">
              {on && <span className="pointer-events-none absolute inset-y-0 start-1/2 w-px -translate-x-1/2 bg-line" aria-hidden />}
              <div className="relative flex flex-1 items-end">
                <div
                  className={`w-full rounded-t-sm transition-opacity duration-(--duration-fast) ${d.value ? `${chartFill[series]} ${dim ? "opacity-40" : d.hot || on ? "" : "opacity-80"}` : "bg-chart-track"}`}
                  style={{ height: `${d.value ? Math.max(4, (d.value / max) * 100) : 2}%` }}
                />
              </div>
              <span className="sr-only">{`${d.label}: ${d.title || d.value}`}</span>
              <div className={`num mt-1 h-3.5 truncate text-center text-micro leading-none ${on ? "font-semibold text-bean-900" : "text-bean-500"}`} aria-hidden>
                {i % every === 0 || on ? d.label : ""}
              </div>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
