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
            <Icon name="chevron" className="h-5 w-5 rotate-180 rtl:rotate-0" />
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
    <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-bean-200 bg-bean-200 ${wide} ${lead ? "[&>*:first-child]:col-span-2 @2xl:[&>*:first-child]:col-span-1" : ""}`}>
      {children}
    </div>
  );
}

export function Stat({ label, value, note, tone = "", href }: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: string; href?: string }) {
  const body = (
    <>
      <div className="truncate text-[13px] text-bean-600">{label}</div>
      <div className={`num mt-1 truncate text-[clamp(1.125rem,1rem+0.6vw,1.375rem)] leading-8 font-semibold tracking-tight ${tone}`}>{value}</div>
      {note != null && <div className="mt-0.5 truncate text-xs text-bean-600">{note}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="min-w-0 bg-surface px-4 py-3 transition-colors hover:bg-bean-50">{body}</Link>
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
    <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-bean-200 bg-surface shadow-card px-6 py-10 text-center">
      {title && <p className="font-semibold text-bean-900">{title}</p>}
      {children && <p className="max-w-sm text-sm text-bean-600">{children}</p>}
      {action && (
        <Link href={action.href} className="btn-primary mt-3">
          {action.icon && <Icon name={action.icon} className="h-4 w-4" />} {action.label}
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
    <Link href={href} className="group/row flex h-full min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-bean-50 active:bg-bean-100 active:duration-75">
      <div className="min-w-0 flex-1">{children}</div>
      <Icon name="chevron" className="h-5 w-5 shrink-0 text-bean-300 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-bean-500 rtl:rotate-180 rtl:group-hover/row:-translate-x-0.5" />
    </Link>
  );
}

const statusColors: Record<string, string> = {
  pending_colleague: "bg-amber-100 text-amber-800",
  pending_manager: "bg-amber-100 text-amber-800",
  approved: "bg-green-100 text-green-800",
  confirmed: "bg-green-100 text-green-800",
  review: "bg-amber-100 text-amber-800",
  reading: "bg-blue-100 text-blue-800",
  rejected: "bg-red-100 text-red-800",
  declined: "bg-red-100 text-red-800",
  failed: "bg-red-100 text-red-800",
  cancelled: "bg-bean-100 text-bean-700",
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

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span className={`badge ${statusColors[status] ?? "bg-bean-100 text-bean-700"}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
}
