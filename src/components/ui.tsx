import Link from "next/link";
import { Icon, type IconName } from "./icons";

/**
 * Top of every page: title, an optional one-line summary under it (the figure or fact that matters
 * most on this page), and the page's main buttons. On a phone the buttons wrap under the title.
 */
export function PageHeader({ title, back, action, subtitle }: { title: string; back?: string; action?: React.ReactNode; subtitle?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 md:mb-6">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">
        {back && (
          <Link href={back} className="page-back icon-btn -ms-2 shrink-0 self-start" aria-label="back">
            <Icon name="chevron" className="rotate-180 rtl:rotate-0" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="h1 break-words">{title}</h1>
          {subtitle && <div className="mt-0.5 text-sm text-bean-600">{subtitle}</div>}
        </div>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/**
 * Headline figures in one strip, split by hairlines. Two across on a phone, all in one row when
 * the page is wide enough. Pass `lead` to make the first figure span the full phone width.
 */
export function StatStrip({ children, lead, cols = 4 }: { children: React.ReactNode; lead?: boolean; cols?: 3 | 4 | 5 }) {
  const wide = { 3: "@2xl:grid-cols-3", 4: "@2xl:grid-cols-4", 5: "@xl:grid-cols-4 @5xl:grid-cols-5" }[cols];
  return (
    <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line ${wide} ${lead ? "[&>*:first-child]:col-span-2 @2xl:[&>*:first-child]:col-span-1" : ""}`}>
      {children}
    </div>
  );
}

export function Stat({ label, value, note, tone = "", href }: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: string; href?: string }) {
  const body = (
    <>
      <div className="truncate text-label text-bean-600">{label}</div>
      <div className={`num mt-1 truncate text-stat font-semibold tracking-tight ${tone}`}>{value}</div>
      {note != null && <div className="mt-0.5 truncate text-xs text-bean-600">{note}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="min-w-0 bg-surface px-4 py-3 transition-colors hover:bg-hover">{body}</Link>
  ) : (
    <div className="min-w-0 bg-surface px-4 py-3">{body}</div>
  );
}

/**
 * What a list shows before it has anything in it: a line on what goes here and, where it helps,
 * a button to add the first one. `children` alone keeps the old one-line look.
 */
export function Empty({
  children,
  title,
  icon,
  action,
}: {
  children?: React.ReactNode;
  title?: string;
  icon?: IconName;
  action?: { href: string; label: string; icon?: IconName };
}) {
  // The icon is no longer drawn: a calm line of text and one clear next step read better than a picture.
  void icon;
  if (!title && !action) {
    return <p className="px-4 py-6 text-center text-sm text-bean-500">{children}</p>;
  }
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-card border border-line bg-surface px-6 shadow-card py-10 text-center">
      {title && <p className="font-semibold text-bean-900">{title}</p>}
      {children && <p className="max-w-sm text-sm text-bean-600">{children}</p>}
      {action && (
        <Link href={action.href} className="btn-primary mt-3">
          {action.icon && <Icon size="sm" name={action.icon} />} {action.label}
        </Link>
      )}
    </div>
  );
}

export function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2 flex min-h-8 items-center justify-between px-1">
        <h2 className="eyebrow">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One record in a `rows` list: the whole row is the link. */
export function RowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group/row flex h-full min-h-14 items-center justify-between gap-3 px-4 py-(--row-py) transition-colors hover:bg-hover active:bg-pressed active:duration-(--duration-instant)">
      <div className="min-w-0 flex-1">{children}</div>
      <Icon name="chevron" className="shrink-0 text-bean-300 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-bean-500 rtl:rotate-180 rtl:group-hover/row:-translate-x-0.5" />
    </Link>
  );
}

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

const statusTone: Record<string, Tone> = {
  pending_colleague: "warning",
  pending_manager: "warning",
  approved: "success",
  confirmed: "success",
  review: "warning",
  reading: "info",
  rejected: "danger",
  declined: "danger",
  failed: "danger",
  cancelled: "neutral",
};
/** White rounded card with a small capital-letter label and an optional note or link on the other side. */
export function Panel({ title, aside, children, className = "" }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card min-w-0 ${className}`}>
      <div className="mb-3 flex min-h-6 items-center justify-between gap-2">
        <h2 className="eyebrow">{title}</h2>
        {aside && <div className="text-xs text-bean-600">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** A short status word in a tinted pill. `dot` adds a colored dot before it. */
// Written out in full so Tailwind finds every class.
const badgeClass: Record<Tone, string> = {
  neutral: "badge-neutral",
  accent: "badge-accent",
  success: "badge-success",
  warning: "badge-warning",
  danger: "badge-danger",
  info: "badge-info",
};
const noticeClass = { success: "notice-success", warning: "notice-warning", danger: "notice-danger", info: "notice-info" } as const;

export function Badge({ tone = "neutral", dot, children, className = "" }: { tone?: Tone; dot?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={`${badgeClass[tone]} ${className}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <Badge tone={statusTone[status] ?? "neutral"} dot>
      {label}
    </Badge>
  );
}

const noticeIcon: Record<Exclude<Tone, "neutral" | "accent">, IconName> = { success: "check", warning: "alert", danger: "alert", info: "bell" };

/** A message in the page: saved, a warning, an error, a tip. Errors are announced to screen readers. */
export function Notice({ tone = "info", title, children, action, className = "" }: { tone?: Exclude<Tone, "neutral" | "accent">; title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div role={tone ==="danger" ? "alert" : "status"} className={`${noticeClass[tone]} flex items-start gap-2.5 ${className}`}>
      <Icon name={noticeIcon[tone]} size="sm" className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/**
 * A form field: label, the control, a hint and an error, wired together for screen readers.
 * Pass the control as a render function to receive the ids, or as a child with the same `id`.
 */
export function Field({
  id,
  label,
  hint,
  error,
  optional,
  children,
}: {
  id: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  optional?: string;
  children: React.ReactNode | ((a: { id: string;"aria-describedby"?: string;"aria-invalid"?: true }) => React.ReactNode);
}) {
  const described = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label} {optional && <span className="font-normal text-bean-500">({optional})</span>}
      </label>
      {typeof children ==="function" ? children({ id, "aria-describedby": described, "aria-invalid": error ? true : undefined }) : children}
      {hint && !error && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
    </div>
  );
}

/** A row of filters above a list. Each chip is a link, so filters live in the address and survive a reload. */
export function FilterChips({ items, label }: { items: { href: string; label: React.ReactNode; on: boolean; count?: number }[]; label: string }) {
  return (
    <nav aria-label={label} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {items.map((c) => (
        <Link key={c.href} href={c.href} aria-current={c.on ? "true" : undefined} className={`chip ${c.on ? "chip-on" : ""}`}>
          {c.label}
          {c.count != null && <span className="num text-xs opacity-70">{c.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** A table in a card that turns into a list on narrow screens (see .tbl-adaptive in components.css). */
export function DataTable({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-card border border-line bg-surface shadow-card ${className}`}>
      <table className="tbl tbl-adaptive">{children}</table>
    </div>
  );
}

/* ---------- Charts ---------- */

const chartFill = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"] as const;

/** A horizontal share bar: how much of the whole one thing is. */
export function Meter({ value, max = 100, series = 0, label }: { value: number; max?: number; series?: 0 | 1 | 2 | 3 | 4; label?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-chart-track" role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={`h-full rounded-full ${chartFill[series]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * Vertical bars for a series over time (sales by hour, by day). One label every `every` bars, the
 * value as a tooltip and for screen readers, and `hot` marks the bar for now (today, this hour).
 * Time runs left to right in both languages.
 */
export function BarChart({
  data,
  label,
  every = 1,
  height = "h-36",
  series = 0,
}: {
  data: { key: string; value: number; label: string; title?: string; hot?: boolean }[];
  label: string;
  every?: number;
  height?: string;
  series?: 0 | 1 | 2 | 3 | 4;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure aria-label={label} className={`flex items-stretch gap-[3px] ${height}`} dir="ltr">
      {data.map((d, i) => (
        <div key={d.key} className="flex min-w-0 flex-1 flex-col" title={`${d.label}: ${d.title ?? d.value}`}>
          <div className="flex flex-1 items-end">
            <div
              className={`w-full rounded-t-sm ${d.value ? `${chartFill[series]} ${d.hot ? "" : "opacity-80"}` : "bg-chart-track"}`}
              style={{ height: `${d.value ? Math.max(4, (d.value / max) * 100) : 2}%` }}
            />
          </div>
          <span className="sr-only">{`${d.label}: ${d.title ?? d.value}`}</span>
          <div className="num mt-1 h-3.5 truncate text-center text-micro leading-none text-bean-500" aria-hidden>
            {i % every === 0 ? d.label : ""}
          </div>
        </div>
      ))}
    </figure>
  );
}
