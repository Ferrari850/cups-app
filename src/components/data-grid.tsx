"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "./icons";
import Sheet from "./sheet";
import { toast, haptic } from "@/lib/feedback";
import type { Tone } from "./ui";

/*
 * The app's record table. One component, every device:
 *  - Computer: sort by any column (click the heading), headings stay in view while scrolling,
 *    choose which columns show, tick rows for bulk actions, edit some values in place.
 *  - Tablet: less important columns step aside as space runs out (column priority); a row can be
 *    opened in place to see every field.
 *  - Phone: the same rows become two-line records (see .tbl-adaptive); sort, filter and bulk
 *    actions move into bottom sheets; tapping a record opens its full page.
 * Rows come from the server already filtered by the person's permissions; actions are server
 * actions that check permissions again.
 */

export type GridCell = {
  /** Sort value. Numbers sort as numbers; missing values go last. */
  v?: string | number | null;
  /** What to show (defaults to v). */
  text?: string;
  tone?: Tone;
  badge?: boolean;
  img?: string | null;
  strike?: boolean;
  /** Small mark after the text, e.g. a warning sign, with its explanation. */
  flag?: string;
  flagTitle?: string;
};
export type GridCol = {
  id: string;
  label: string;
  align?: "end";
  /** 1 always shows, 2 needs a wider screen, 3 only on wide desktops. */
  priority?: 1 | 2 | 3;
  sort?: boolean;
  /** Place on a phone record (see .tbl-adaptive). */
  role?: "media" | "title" | "lead" | "sub" | "sub-end";
  /** Text before the value on a phone record, e.g. "Cost". */
  narrowPrefix?: string;
  num?: boolean;
  /** Editable in place on wide screens. */
  edit?: "money";
};
export type GridRow = { id: string; href?: string; group?: string; cells: Record<string, GridCell> };
export type GridResult = { ok: boolean; error?: string } | void;
export type GridAction = {
  id: string;
  label: string;
  danger?: boolean;
  /** Asked in a sheet before the action runs; "{n}" becomes the number of ticked rows. */
  confirm?: string;
  /** The button in that sheet, e.g. "Yes, delete them". Defaults to the action's label. */
  confirmLabel?: string;
  /** Toast after it worked; "{n}" becomes the number of rows. Defaults to "Saved". */
  done?: string;
  run: (ids: string[]) => Promise<GridResult>;
};
export type GridLabels = {
  filter: string;
  sort: string;
  sortDefault: string;
  asc: string;
  desc: string;
  columns: string;
  select: string;
  selectAll: string;
  selectRow: string;
  selected: string;
  clear: string;
  export: string;
  details: string;
  noMatch: string;
  showing: string;
  edit: string;
  save: string;
  cancel: string;
  saved: string;
  error: string;
  close: string;
  actions: string;
};

type Sort = { col: string; dir: 1 | -1 } | null;

const PRIORITY: Record<number, string> = { 1: "", 2: "hidden @4xl:table-cell", 3: "hidden @6xl:table-cell" };

function textOf(c?: GridCell) {
  if (!c) return "";
  return c.text ?? (c.v == null ? "" : String(c.v));
}
const read = <T,>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
const store = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

const toneText: Record<Tone, string> = {
  neutral: "text-bean-700",
  accent: "text-accent-ink",
  success: "text-success-ink",
  warning: "text-warning-ink",
  danger: "text-danger-ink",
  info: "text-info-ink",
};
const toneBadge: Record<Tone, string> = {
  neutral: "badge-neutral",
  accent: "badge-accent",
  success: "badge-success",
  warning: "badge-warning",
  danger: "badge-danger",
  info: "badge-info",
};

function CellView({ c, col }: { c?: GridCell; col: GridCol }) {
  if (!c) return <span className="text-bean-300">–</span>;
  if (c.img !== undefined) {
    return c.img ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={c.img} alt="" loading="lazy" decoding="async" className="h-10 w-10 rounded-md object-cover @3xl:h-8 @3xl:w-8" />
    ) : (
      <span className="block h-10 w-10 rounded-md bg-bean-100 @3xl:h-8 @3xl:w-8" />
    );
  }
  const text = textOf(c);
  if (!text) return <span className="text-bean-300">–</span>;
  if (c.badge) return <span className={toneBadge[c.tone ?? "neutral"]}>{text}</span>;
  return (
    <>
      {col.narrowPrefix && <span className="@3xl:hidden">{col.narrowPrefix} </span>}
      <span className={`${c.tone ? toneText[c.tone] : ""} ${c.strike ? "text-bean-500 line-through" : ""}`}>{text}</span>
      {c.flag && (
        <span className="ms-1 text-warning-ink" title={c.flagTitle} aria-label={c.flagTitle}>
          {c.flag}
        </span>
      )}
    </>
  );
}

function EditCell({ value, label, onSave, labels }: { value: string; label: string; onSave: (v: string) => Promise<boolean>; labels: GridLabels }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) ref.current?.select();
  }, [editing]);
  const save = async () => {
    if (draft.trim() === value.trim()) return setEditing(false);
    setBusy(true);
    const ok = await onSave(draft.trim());
    setBusy(false);
    if (ok) setEditing(false);
  };
  if (!editing)
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        className="group/edit relative z-1 -mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-hover"
        aria-label={`${labels.edit} ${label}`}
        data-tip={labels.edit}
      >
        {value || <span className="text-bean-300">–</span>}
        <svg viewBox="0 0 24 24" className="icon-xs text-bean-400 opacity-0 group-hover/edit:opacity-100 group-focus-visible/edit:opacity-100" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
          <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />
        </svg>
      </button>
    );
  return (
    <form
      className="relative z-1 -my-1 inline-flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        ref={ref}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        onBlur={() => !busy && void save()}
        inputMode="decimal"
        enterKeyHint="done"
        aria-label={label}
        className="input num min-h-8 w-24 px-2 text-end"
        disabled={busy}
      />
    </form>
  );
}

export default function DataGrid({
  id,
  cols,
  rows,
  labels,
  actions = [],
  onEdit,
  defaultSort = null,
  exportName,
  stickyTop = "calc(3.5rem + env(safe-area-inset-top))",
  toolbar,
}: {
  /** Remembers sort and columns per table on this device. */
  id: string;
  cols: GridCol[];
  rows: GridRow[];
  labels: GridLabels;
  actions?: GridAction[];
  onEdit?: (rowId: string, colId: string, value: string) => Promise<GridResult>;
  defaultSort?: Sort;
  exportName?: string;
  stickyTop?: string;
  /** Page-specific filters shown next to the search box. */
  toolbar?: React.ReactNode;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>(defaultSort);
  const [hidden, setHidden] = useState<string[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [sheet, setSheet] = useState<"sort" | "actions" | null>(null);
  const [ask, setAsk] = useState<GridAction | null>(null);
  const [colMenu, setColMenu] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const bulk = actions.length > 0 || !!exportName;

  useEffect(() => {
    setSort(read<Sort>(`cups-grid-sort-${id}`, defaultSort));
    setHidden(read<string[]>(`cups-grid-cols-${id}`, []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const changeSort = (s: Sort) => {
    setSort(s);
    store(`cups-grid-sort-${id}`, s);
  };
  const toggleCol = (c: string) => {
    const next = hidden.includes(c) ? hidden.filter((x) => x !== c) : [...hidden, c];
    setHidden(next);
    store(`cups-grid-cols-${id}`, next);
  };

  const visible = cols.filter((c) => !hidden.includes(c.id));
  const term = q.trim().toLowerCase();
  const shown = useMemo(() => {
    let out = term ? rows.filter((r) => cols.some((c) => textOf(r.cells[c.id]).toLowerCase().includes(term))) : rows;
    if (sort) {
      out = [...out].sort((a, b) => {
        const x = a.cells[sort.col]?.v ?? a.cells[sort.col]?.text ?? null;
        const y = b.cells[sort.col]?.v ?? b.cells[sort.col]?.text ?? null;
        if (x == null || x === "") return 1;
        if (y == null || y === "") return -1;
        const d = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" });
        return d * sort.dir;
      });
    }
    return out;
  }, [rows, cols, term, sort]);
  const grouped = !sort && rows.some((r) => r.group != null);
  const allOn = shown.length > 0 && shown.every((r) => sel.has(r.id));

  const toggle = (rid: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(rid)) n.delete(rid);
      else n.add(rid);
      haptic("tap");
      return n;
    });
  const toggleAll = () => setSel(allOn ? new Set() : new Set(shown.map((r) => r.id)));
  const clearSel = useCallback(() => {
    setSel(new Set());
    setSelecting(false);
  }, []);
  useEffect(() => {
    if (!sel.size) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sheet && clearSel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel.size, sheet, clearSel]);

  const run = (a: GridAction, confirmed = false) => {
    const ids = [...sel];
    setSheet(null);
    if (a.confirm && !confirmed) return setAsk(a);
    setAsk(null);
    start(async () => {
      const r = await a.run(ids);
      if (r && !r.ok) toast(r.error ?? labels.error, "error");
      else {
        toast(a.done ? a.done.replace("{n}", String(ids.length)) : labels.saved);
        clearSel();
        router.refresh();
      }
    });
  };
  const exportCsv = () => {
    const list = sel.size ? shown.filter((r) => sel.has(r.id)) : shown;
    const head = visible.filter((c) => c.label);
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const csv = [head.map((c) => esc(c.label)).join(","), ...list.map((r) => head.map((c) => esc(textOf(r.cells[c.id]))).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${exportName ?? id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const save = async (r: GridRow, c: GridCol, v: string) => {
    if (!onEdit) return false;
    const res = await onEdit(r.id, c.id, v);
    if (res && !res.ok) {
      toast(res.error ?? labels.error, "error");
      return false;
    }
    setEdits((e) => ({ ...e, [`${r.id}:${c.id}`]: v }));
    toast(labels.saved);
    router.refresh();
    return true;
  };

  const hasMore = cols.some((c) => (c.priority ?? 1) > 1) || hidden.length > 0;
  const colSpan = visible.length + (bulk ? 1 : 0) + (hasMore ? 1 : 0);
  const sortable = cols.filter((c) => c.sort);
  const titleCol = cols.find((c) => c.role === "title") ?? cols[0];

  const rowsOut: React.ReactNode[] = [];
  let lastGroup: string | undefined;
  for (const r of shown) {
    if (grouped && r.group && r.group !== lastGroup) {
      lastGroup = r.group;
      const n = shown.filter((x) => x.group === r.group).length;
      rowsOut.push(
        <tr key={`g:${r.group}`} data-group className="hover:bg-transparent">
          <th colSpan={colSpan} className="bg-sunken py-1.5 text-bean-700">
            {r.group} <span className="num font-normal text-bean-500">· {n}</span>
          </th>
        </tr>,
      );
    }
    const on = sel.has(r.id);
    const isOpen = open.has(r.id);
    rowsOut.push(
      <Fragment key={r.id}>
        <tr className={`relative ${on ? "bg-selected hover:bg-selected" : ""}`} aria-selected={bulk ? on : undefined}>
          {bulk && (
            <td data-cell="check" className="w-10">
              <input type="checkbox" checked={on} onChange={() => toggle(r.id)} aria-label={`${labels.selectRow}: ${textOf(r.cells[titleCol.id])}`} className="relative z-1 h-4 w-4 align-middle coarse:h-5 coarse:w-5" />
            </td>
          )}
          {visible.map((c) => {
            const cell = r.cells[c.id];
            const p = PRIORITY[c.priority ?? 1];
            const cls = `${c.align === "end" ? "text-end" : ""} ${c.num ? "num" : ""} ${c.role === "title" ? "font-medium" : ""} ${p}`;
            let body: React.ReactNode = <CellView c={cell} col={c} />;
            if (c.role === "title" && r.href)
              body = (
                <Link href={r.href} className="row-link">
                  {textOf(cell) || "…"}
                </Link>
              );
            else if (c.edit && onEdit) {
              const val = edits[`${r.id}:${c.id}`] ?? textOf(cell);
              body = (
                <>
                  <span className="@3xl:hidden">
                    <CellView c={cell} col={c} />
                  </span>
                  <span className="hidden @3xl:inline">
                    <EditCell value={val} label={`${c.label} · ${textOf(r.cells[titleCol.id])}`} onSave={(v) => save(r, c, v)} labels={labels} />
                  </span>
                </>
              );
            }
            return (
              <td key={c.id} data-cell={c.role} className={cls}>
                {body}
              </td>
            );
          })}
          {hasMore && (
            <td className={`w-10 pe-2 ${hidden.length ? "" : "@6xl:hidden"}`}>
              <button
                type="button"
                className="icon-btn relative z-1 -my-2 text-bean-500"
                aria-expanded={isOpen}
                aria-label={`${labels.details}: ${textOf(r.cells[titleCol.id])}`}
                data-tip={labels.details}
                onClick={() =>
                  setOpen((s) => {
                    const n = new Set(s);
                    if (n.has(r.id)) n.delete(r.id);
                    else n.add(r.id);
                    return n;
                  })
                }
              >
                <Icon name="chevron" size="sm" className={`transition-transform ${isOpen ? "rotate-90" : ""} rtl:rotate-180 ${isOpen ? "rtl:rotate-90" : ""}`} />
              </button>
            </td>
          )}
        </tr>
        {isOpen && (
          <tr data-detail className="hover:bg-transparent">
            <td colSpan={colSpan} className="bg-sunken">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 py-1 text-sm @2xl:grid-cols-3 @5xl:grid-cols-4">
                {cols
                  .filter((c) => c.label)
                  .map((c) => (
                    <div key={c.id} className="min-w-0">
                      <dt className="text-xs text-bean-600">{c.label}</dt>
                      <dd className={`truncate ${c.num ? "num" : ""}`}>
                        <CellView c={r.cells[c.id]} col={{ ...c, narrowPrefix: undefined }} />
                      </dd>
                    </div>
                  ))}
              </dl>
              {r.href && (
                <Link href={r.href} className="btn-secondary btn-sm mt-2">
                  {labels.details} <Icon name="chevron" size="xs" className="rtl:rotate-180" />
                </Link>
              )}
            </td>
          </tr>
        )}
      </Fragment>,
    );
  }

  return (
    <div className="stack gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 basis-full @xs:min-w-40 @xs:flex-1 @xs:basis-auto">
          <span className="sr-only">{labels.filter}</span>
          <Icon name="search" size="sm" className="pointer-events-none absolute inset-y-0 start-3 my-auto text-bean-500" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={labels.filter} className="input ps-9" enterKeyHint="search" autoComplete="off" />
        </label>
        {toolbar}
        {sortable.length > 0 && (
          <button type="button" className="btn-secondary flex-1 @xs:flex-none @3xl:hidden" onClick={() => setSheet("sort")} aria-haspopup="dialog">
            <SortIcon /> {labels.sort}
          </button>
        )}
        {bulk && (
          <button type="button" className={`btn-secondary flex-1 @xs:flex-none @3xl:hidden ${selecting ? "chip-on" : ""}`} aria-pressed={selecting} onClick={() => (selecting ? clearSel() : setSelecting(true))}>
            {labels.select}
          </button>
        )}
        {cols.some((c) => c.role !== "title") && (
          <div className="relative hidden @3xl:block">
            <button type="button" className="btn-secondary" aria-expanded={colMenu} aria-haspopup="true" onClick={() => setColMenu((o) => !o)}>
              <svg viewBox="0 0 24 24" className="icon-sm" fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden>
                <path d="M4 5h16v14H4zM9.5 5v14M14.5 5v14" />
              </svg>
              {labels.columns}
            </button>
            {colMenu && (
              <>
                <div className="fixed inset-0 z-(--z-sticky)" onClick={() => setColMenu(false)} aria-hidden />
                <div className="menu glass-panel glass-raised absolute end-0 top-full z-(--z-nav) mt-1 w-56" role="group" aria-label={labels.columns}>
                  {cols
                    .filter((c) => c.role !== "title" && c.label)
                    .map((c) => (
                      <label key={c.id} className="menu-item cursor-pointer">
                        <input type="checkbox" checked={!hidden.includes(c.id)} onChange={() => toggleCol(c.id)} className="h-4 w-4" />
                        {c.label}
                      </label>
                    ))}
                </div>
              </>
            )}
          </div>
        )}
        {exportName && !sel.size && (
          <button type="button" className="btn-secondary hidden @3xl:inline-flex" onClick={exportCsv}>
            <svg viewBox="0 0 24 24" className="icon-sm" fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden>
              <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
            </svg>
            {labels.export}
          </button>
        )}
      </div>

      <div className="overflow-clip rounded-card border border-line bg-surface shadow-card">
        <table className={`tbl tbl-adaptive ${selecting || sel.size ? "tbl-selecting" : ""}`} aria-busy={pending || undefined}>
          <thead>
            <tr>
              {bulk && (
                <th className="sticky z-(--z-sticky) w-10 bg-(--panel-solid)" style={{ top: stickyTop }}>
                  <input type="checkbox" checked={allOn} ref={(el) => { if (el) el.indeterminate = sel.size > 0 && !allOn; }} onChange={toggleAll} aria-label={labels.selectAll} className="h-4 w-4 align-middle" />
                </th>
              )}
              {visible.map((c) => {
                const dir = sort?.col === c.id ? sort.dir : 0;
                return (
                  // A column without a heading (the photo) is a plain cell, not an empty heading.
                  !c.label ? (
                    <td key={c.id} aria-hidden className={`sticky z-(--z-sticky) w-14 bg-(--panel-solid) ${PRIORITY[c.priority ?? 1]}`} style={{ top: stickyTop }} />
                  ) : (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={dir === 1 ? "ascending" : dir === -1 ? "descending" : c.sort ? "none" : undefined}
                    className={`sticky z-(--z-sticky) bg-(--panel-solid) ${c.align === "end" ? "text-end" : ""} ${c.role === "media" ? "w-14" : ""} ${PRIORITY[c.priority ?? 1]}`}
                    style={{ top: stickyTop }}
                  >
                    {c.sort ? (
                      <button
                        type="button"
                        className={`-mx-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 coarse:-my-3 coarse:min-h-11 hover:bg-hover hover:text-bean-900 ${dir ? "text-bean-900" : ""} ${c.align === "end" ? "flex-row-reverse" : ""}`}
                        onClick={() => changeSort(dir === 0 ? { col: c.id, dir: c.num ? -1 : 1 } : dir === (c.num ? -1 : 1) ? { col: c.id, dir: c.num ? 1 : -1 } : null)}
                      >
                        {c.label}
                        <SortIcon dir={dir} />
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                  )
                );
              })}
              {hasMore && <th className={`sticky z-(--z-sticky) w-10 bg-(--panel-solid) ${hidden.length ? "" : "@6xl:hidden"}`} style={{ top: stickyTop }}><span className="sr-only">{labels.details}</span></th>}
            </tr>
          </thead>
          <tbody>
            {rowsOut}
            {shown.length === 0 && (
              <tr className="hover:bg-transparent">
                <td colSpan={colSpan} className="py-10 text-center">
                  <p className="font-medium text-bean-800">{labels.noMatch}</p>
                  {q && (
                    <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => setQ("")}>
                      {labels.clear}
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="num px-1 text-xs text-bean-500" aria-live="polite">
        {labels.showing.replace("{n}", String(shown.length)).replace("{total}", String(rows.length))}
      </p>

      {/* Bulk actions: a bar that floats above the content (and the phone tab bar) while rows are ticked. */}
      {sel.size > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-(--z-nav) flex justify-center px-3 md:bottom-6" data-keyboard-hide>
          <div className="glass-panel flex max-w-full animate-pop-in items-center gap-1.5 rounded-menu p-1.5 ps-4" role="toolbar" aria-label={labels.actions}>
            <span className="num me-1 text-sm font-semibold whitespace-nowrap">{labels.selected.replace("{n}", String(sel.size))}</span>
            <div className="hidden items-center gap-1.5 sm:flex">
              {actions.map((a) => (
                <button key={a.id} type="button" disabled={pending} onClick={() => run(a)} className={a.danger ? "btn-danger btn-sm" : "btn-secondary btn-sm"}>
                  {a.label}
                </button>
              ))}
              {exportName && (
                <button type="button" className="btn-secondary btn-sm" onClick={exportCsv}>
                  {labels.export}
                </button>
              )}
            </div>
            <button type="button" className="btn-primary btn-sm sm:hidden" onClick={() => setSheet("actions")} aria-haspopup="dialog">
              {labels.actions}
            </button>
            <button type="button" className="icon-btn" onClick={clearSel} aria-label={labels.clear} data-tip={labels.clear}>
              <Icon name="x" size="sm" />
            </button>
          </div>
        </div>
      )}

      {sheet === "sort" && (
        <Sheet onClose={() => setSheet(null)} label={labels.sort} closeLabel={labels.close}>
          <h2 className="h2 mb-3 pe-10">{labels.sort}</h2>
          <div className="list" role="radiogroup" aria-label={labels.sort}>
            <SortOption on={!sort} onPick={() => (changeSort(null), setSheet(null))} label={labels.sortDefault} />
            {sortable.map((c) =>
              ([1, -1] as const).map((d) => (
                <SortOption
                  key={`${c.id}${d}`}
                  on={sort?.col === c.id && sort.dir === d}
                  onPick={() => (changeSort({ col: c.id, dir: d }), setSheet(null))}
                  label={`${c.label} · ${d === 1 ? labels.asc : labels.desc}`}
                />
              )),
            )}
          </div>
        </Sheet>
      )}
      {ask && (
        <Sheet onClose={() => setAsk(null)} label={ask.label} closeLabel={labels.close}>
          <h2 className="h2 mb-2 pe-10">{ask.label}</h2>
          <p className={`mb-4 text-sm ${ask.danger ? "text-danger-ink" : ""}`}>{ask.confirm?.replace("{n}", String(sel.size))}</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-secondary" onClick={() => setAsk(null)}>
              {labels.cancel}
            </button>
            <button type="button" className={ask.danger ? "btn-danger-solid" : "btn-primary"} disabled={pending} onClick={() => run(ask, true)}>
              {(ask.confirmLabel ?? ask.label).replace("{n}", String(sel.size))}
            </button>
          </div>
        </Sheet>
      )}
      {sheet === "actions" && (
        <Sheet onClose={() => setSheet(null)} label={labels.actions} closeLabel={labels.close}>
          <h2 className="h2 mb-3 pe-10">{labels.selected.replace("{n}", String(sel.size))}</h2>
          <div className="list">
            {actions.map((a) => (
              <button key={a.id} type="button" disabled={pending} onClick={() => run(a)} className={`menu-item rounded-none px-4 ${a.danger ? "text-danger-ink" : ""}`} style={{ minHeight: "var(--tap-comfort)" }}>
                {a.label}
              </button>
            ))}
            {exportName && (
              <button type="button" onClick={() => (exportCsv(), setSheet(null))} className="menu-item rounded-none px-4" style={{ minHeight: "var(--tap-comfort)" }}>
                {labels.export}
              </button>
            )}
            <button type="button" onClick={() => (toggleAll(), setSheet(null))} className="menu-item rounded-none px-4" style={{ minHeight: "var(--tap-comfort)" }}>
              {labels.selectAll}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function SortOption({ on, onPick, label }: { on: boolean; onPick: () => void; label: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className="menu-item justify-between rounded-none px-4" style={{ minHeight: "var(--tap-comfort)" }}>
      {label}
      {on && <Icon name="check" size="sm" className="text-accent-ink" />}
    </button>
  );
}

function SortIcon({ dir = 0 }: { dir?: 0 | 1 | -1 }) {
  return (
    <svg viewBox="0 0 24 24" className={`icon-xs shrink-0 ${dir ? "text-accent-ink" : "text-bean-400"}`} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      {dir === 1 ? <path d="M12 19V5M6 11l6-6 6 6" /> : dir === -1 ? <path d="M12 5v14M6 13l6 6 6-6" /> : <path d="M8 9l4-4 4 4M8 15l4 4 4-4" />}
    </svg>
  );
}
