import { requireManager } from "@/lib/session";
import { Icon, type IconSize } from "@/components/icons";
import { Badge, BarChart, DataTable, Field, Meter, Notice, PageHeader, Panel, Stat, StatStrip, type Tone } from "@/components/ui";
import { breakpoints, durations } from "@/lib/design-tokens";

/*
 * The living reference for the Cups design system: every token and shared component, drawn from
 * the real CSS, in the current theme and density. If something here looks wrong, it is wrong
 * everywhere, and it is fixed in one place (src/styles). Rules: docs/design-system.md.
 */

const swatches: { group: string; names: string[] }[] = [
  { group: "Brand", names: ["accent", "accent-strong", "accent-soft", "accent-ink", "on-accent"] },
  { group: "Surfaces", names: ["page", "surface", "raised", "sunken", "line", "line-soft"] },
  { group: "Neutrals", names: ["bean-50", "bean-100", "bean-200", "bean-300", "bean-400", "bean-500", "bean-600", "bean-700", "bean-800", "bean-900"] },
  ...(["success", "warning", "danger", "info"] as const).map((t) => ({ group: t[0].toUpperCase() + t.slice(1), names: [t, `${t}-soft`, `${t}-muted`, `${t}-line`, `${t}-ink`] })),
  { group: "Charts", names: ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "chart-track"] },
  { group: "States", names: ["hover", "pressed", "selected", "focus"] },
];

const typeScale = [
  ["text-micro", "10"],
  ["text-2xs", "11"],
  ["text-xs", "12"],
  ["text-label", "13"],
  ["text-sm", "14"],
  ["text-md", "15"],
  ["text-base", "16"],
  ["text-lg", "17–18"],
  ["text-xl", "18–20"],
  ["text-2xl", "20–24"],
  ["text-title", "20–26"],
  ["text-stat", "18–22"],
  ["text-figure", "28"],
] as const;

const inkOf = { success: "text-success-ink", warning: "text-warning-ink", danger: "text-danger-ink" } as const;

const tones: Tone[] = ["neutral", "accent", "success", "warning", "danger", "info"];

export default async function DesignPage() {
  const { t } = await requireManager();
  return (
    <>
      <PageHeader title={t.designSystem} subtitle={t.designSystemHint} />
      <div className="stack">
        <Panel title="Color">
          <div className="space-y-4">
            {swatches.map((g) => (
              <div key={g.group}>
                <h3 className="mb-1.5 text-xs font-medium text-bean-600">{g.group}</h3>
                <div className="grid grid-cols-3 gap-2 @2xl:grid-cols-6 @5xl:grid-cols-10">
                  {g.names.map((n) => (
                    <div key={n} className="min-w-0">
                      <div className="h-10 rounded-lg border border-line" style={{ background: `var(--color-${n})` }} />
                      <div className="mt-1 truncate font-mono text-2xs text-bean-600">{n}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <div className="grid gap-(--space-stack) @4xl:grid-cols-2">
          <Panel title="Typography">
            <ul className="space-y-1.5">
              {typeScale.map(([c, px]) => (
                <li key={c} className="flex items-baseline justify-between gap-3">
                  <span className={`${c} truncate text-bean-900`}>Cups كوبس 128.50</span>
                  <span className="shrink-0 font-mono text-2xs text-bean-500">{c} · {px}px</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Radius, elevation, icons">
            <div className="grid grid-cols-4 gap-3">
              {["chip", "control", "card", "panel"].map((r) => (
                <div key={r} className="text-center">
                  <div className="mx-auto h-12 w-full border border-line bg-sunken" style={{ borderRadius: `var(--radius-${r})` }} />
                  <div className="mt-1 font-mono text-2xs text-bean-600">{r}</div>
                </div>
              ))}
              {["card", "raised", "float", "picked"].map((s) => (
                <div key={s} className="text-center">
                  <div className="mx-auto h-12 w-full rounded-card bg-surface" style={{ boxShadow: `var(--shadow-${s})` }} />
                  <div className="mt-1 font-mono text-2xs text-bean-600">shadow-{s}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-end gap-4 text-bean-700">
              {(["xs", "sm", "md", "lg", "xl"] as IconSize[]).map((s) => (
                <div key={s} className="text-center">
                  <Icon name="cup" size={s} className="mx-auto" />
                  <div className="mt-1 font-mono text-2xs text-bean-600">{s}</div>
                </div>
              ))}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-2xs text-bean-600">
              {Object.entries(breakpoints).map(([k, v]) => (
                <div key={k} className="flex justify-between"><dt>{k}</dt><dd>{v}px</dd></div>
              ))}
              {Object.entries(durations).map(([k, v]) => (
                <div key={k} className="flex justify-between"><dt>{k}</dt><dd>{v}ms</dd></div>
              ))}
            </dl>
          </Panel>
        </div>

        <Panel title="Density: compact · standard · touch">
          <div className="grid gap-4 @3xl:grid-cols-3">
            {(["compact", "standard", "touch"] as const).map((d) => (
              <div key={d} data-density={d} className="space-y-2 rounded-card border border-line-soft p-3">
                <div className="font-mono text-2xs text-bean-500">data-density=&quot;{d}&quot;</div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-primary">Save</button>
                  <button className="btn-secondary">Cancel</button>
                  <button className="icon-btn" aria-label="More"><Icon name="menu" /></button>
                </div>
                <input className="input" placeholder="Search…" aria-label="Search" />
                <div className="seg">
                  <span className="seg-item seg-on flex-1">Day</span>
                  <span className="seg-item flex-1">Week</span>
                </div>
              </div>
            ))}
          </div>
          <p className="field-hint">A finger never gets a target under 44px, whatever the density.</p>
        </Panel>

        <div className="grid gap-(--space-stack) @4xl:grid-cols-2">
          <Panel title="Buttons">
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-primary">Primary</button>
              <button className="btn-secondary">Secondary</button>
              <button className="btn-ghost">Ghost</button>
              <button className="btn-danger">Delete</button>
              <button className="btn-danger-solid">Refund</button>
              <button className="btn-primary" disabled>Disabled</button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="btn-secondary btn-sm">Small</button>
              <button className="btn-secondary">Standard</button>
              <button className="btn-primary btn-lg">Large</button>
            </div>
          </Panel>

          <Panel title="Fields">
            <div className="space-y-3">
              <Field id="ds-name" label="Supplier" hint="As printed on the invoice.">
                {(a) => <input className="input" defaultValue="Almarai" {...a} />}
              </Field>
              <Field id="ds-price" label="Unit price" error="Enter a price above 0.">
                {(a) => <input className="input num" defaultValue="0" inputMode="decimal" {...a} />}
              </Field>
              <Field id="ds-cat" label="Category" optional={t.optional}>
                {(a) => (
                  <select className="input" {...a}>
                    <option>Dairy</option>
                    <option>Coffee</option>
                  </select>
                )}
              </Field>
            </div>
          </Panel>
        </div>

        <div className="grid gap-(--space-stack) @4xl:grid-cols-2">
          <Panel title="Badges, chips, notices">
            <div className="flex flex-wrap gap-1.5">
              {tones.map((tone) => (
                <Badge key={tone} tone={tone} dot>{tone}</Badge>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="chip chip-on">All <span className="num text-xs opacity-70">42</span></span>
              <span className="chip">Open</span>
              <span className="chip">Talabat</span>
            </div>
            <div className="mt-3 space-y-2">
              <Notice tone="success">Saved.</Notice>
              <Notice tone="warning" title="3 items have no price">They are left out of the cost.</Notice>
              <Notice tone="danger">Couldn&apos;t reach the printer.</Notice>
              <Notice tone="info">New prices from today&apos;s invoice.</Notice>
            </div>
          </Panel>

          <Panel title="Menu and loading">
            <div className="menu glass-panel glass-raised w-56">
              <button className="menu-item"><Icon name="printer" size="sm" /> Print receipt</button>
              <button className="menu-item"><Icon name="swap" size="sm" /> Change channel</button>
              <button className="menu-item text-danger-ink"><Icon name="trash" size="sm" /> Refund</button>
            </div>
            <div className="mt-4 space-y-2">
              <div className="skeleton h-4 w-2/3" />
              <div className="skeleton h-4 w-1/3" />
            </div>
          </Panel>
        </div>

        <StatStrip>
          <Stat label="Sales" value="AED 2,371" note="43 orders" />
          <Stat label="Average" value="AED 55.14" />
          <Stat label="Food cost" value="31%" tone="text-success-ink" />
          <Stat label="Refunds" value="1" tone="text-danger-ink" />
        </StatStrip>

        <div className="grid gap-(--space-stack) @4xl:grid-cols-2">
          <Panel title="Charts">
            <BarChart
              label="Sales by hour"
              every={3}
              data={[3, 5, 9, 14, 12, 8, 6, 7, 11, 15, 13, 9].map((v, i) => ({ key: String(i), label: String(i + 8), value: v * 10, hot: i === 9 }))}
            />
            <div className="mt-4 space-y-2">
              {[["Walk-in", 64, 0], ["Talabat", 24, 1], ["Careem", 12, 2]].map(([n, v, s]) => (
                <div key={n as string}>
                  <div className="flex justify-between text-sm"><span>{n}</span><span className="num text-bean-600">{v}%</span></div>
                  <div className="mt-1"><Meter value={v as number} series={s as 0 | 1 | 2} label={n as string} /></div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Adaptive table">
            <p className="field-hint mb-2">One markup: columns when wide, two-line rows when narrow.</p>
            <DataTable>
              <thead>
                <tr><th>Item</th><th>Category</th><th className="text-end">Price</th><th className="text-end">Cost</th></tr>
              </thead>
              <tbody>
                {[["Spanish Latte", "White", "19.00", "28%", "success"], ["Iced Matcha", "Matcha", "21.00", "41%", "warning"], ["Acai Bowl", "Bowls", "32.00", "52%", "danger"]].map(([n, c, p, f, tone]) => (
                  <tr key={n}>
                    <td data-cell="title" className="font-medium">{n}</td>
                    <td data-cell="sub" className="text-bean-700">{c}</td>
                    <td data-cell="sub-end" className="num text-end">AED {p}</td>
                    <td data-cell="lead" className={`num text-end font-semibold ${inkOf[tone as "success"]}`}>{f}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </Panel>
        </div>
      </div>
    </>
  );
}
