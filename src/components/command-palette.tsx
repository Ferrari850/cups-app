"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Icon, type IconName } from "./icons";
import type { NavGroup, QuickAction } from "@/lib/nav";
import { searchRecords, type SearchHit, type SearchKind } from "@/lib/search";
import { applyTheme, isDarkNow } from "./theme";
import { setLocale, signOut } from "@/lib/actions";
import { useBackClose } from "@/lib/use-back-close";
import { atLeast } from "@/lib/design-tokens";

export const OPEN_EVENT = "cups:palette";

export type PaletteLabels = {
  goTo: string;
  placeholder: string;
  pages: string;
  actions: string;
  recent: string;
  visited: string;
  loading: string;
  none: string;
  noneHint: string;
  start: string;
  clear: string;
  cancel: string;
  keysMove: string;
  keysOpen: string;
  keysClose: string;
  kinds: Record<SearchKind, string>;
};

const KIND_ICON: Record<SearchKind, IconName> = {
  orders: "clipboard",
  customers: "heart",
  staff: "user",
  products: "calculator",
  ingredients: "leaf",
  invoices: "receipt",
  events: "star",
};
const KIND_ORDER: SearchKind[] = ["orders", "customers", "staff", "products", "ingredients", "invoices", "events"];

type Row = { key: string; label: string; sub?: string; icon: IconName; run: () => void };
type Section = { id: string; title: string; rows: Row[]; aside?: React.ReactNode };

const RECENT_Q = "cups-recent-searches";
const RECENT_P = "cups-recent-pages";
const read = <T,>(k: string): T[] => {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

function matches(text: string, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((w) => text.includes(w));
}

/**
 * Search everything from anywhere: pages, quick actions and records (orders, customers, team,
 * menu items, ingredients, invoices, events). Opens with ⌘K on a Mac, Ctrl K on Windows, "/" or
 * the search button.
 * - Computer and tablet: a centered panel; arrows move, Enter opens, Esc closes.
 * - Phone: full screen, the box focused at once, big rows, and the list stays above the keyboard.
 * Records come from the server as the signed-in person, so the database's access rules decide
 * what can be found; staff never search manager-only lists.
 */
export default function CommandPalette({
  groups,
  home,
  actions,
  labels,
  locale,
}: {
  groups: NavGroup[];
  home: string;
  actions: QuickAction[];
  labels: PaletteLabels;
  locale: "en" | "ar";
}) {
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState(0);
  const [recentQ, setRecentQ] = useState<string[]>([]);
  const [recentP, setRecentP] = useState<{ href: string; label: string }[]>([]);
  const [mac, setMac] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const cache = useRef(new Map<string, SearchHit[]>());

  const pages = useMemo(
    () => [{ href: "/", label: home, icon: "home" as IconName, keywords: `home ${home}`.toLowerCase(), group: "" }, ...groups.flatMap((g) => g.links.map((l) => ({ ...l, group: g.label })))],
    [groups, home],
  );

  // Remember the pages this person opens (only pages they can open, since they just did).
  useEffect(() => {
    const page = [...pages].sort((a, b) => b.href.length - a.href.length).find((p) => (p.href === "/" ? path === "/" : path === p.href || path.startsWith(`${p.href}/`)));
    if (!page) return;
    const t = window.setTimeout(() => {
      const deeper = path !== page.href;
      const h1 = deeper ? document.querySelector("main h1")?.textContent?.trim() : null;
      const entry = { href: path, label: h1 ? `${h1} · ${page.label}` : page.label };
      const list = [entry, ...read<{ href: string; label: string }>(RECENT_P).filter((x) => x.href !== path)].slice(0, 6);
      write(RECENT_P, list);
    }, 600);
    return () => window.clearTimeout(t);
  }, [path, pages]);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setHits([]);
    setSel(0);
  }, []);

  // Open: ⌘K / Ctrl K anywhere, "/" when not typing and the page has no search box of its own.
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      const el = e.target as HTMLElement;
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !el.closest?.("input, textarea, select, [contenteditable=true]")) {
        e.preventDefault();
        const search = document.querySelector<HTMLInputElement>("main input[type=search]");
        if (search) search.focus();
        else setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setRecentQ(read<string>(RECENT_Q));
    setRecentP(read<{ href: string; label: string }>(RECENT_P).filter((x) => x.href !== path));
    requestAnimationFrame(() => input.current?.focus());
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Phones: keep the panel inside the part of the screen the keyboard leaves visible.
    const vv = window.visualViewport;
    const fit = () => {
      if (!panel.current || !vv || atLeast("sm")) return;
      panel.current.style.height = `${vv.height}px`;
    };
    fit();
    vv?.addEventListener("resize", fit);
    return () => {
      document.body.style.overflow = overflow;
      vv?.removeEventListener("resize", fit);
    };
  }, [open, path]);

  // Records: wait for a pause in typing, then ask the server; answers to old questions are dropped.
  const asked = useRef(0);
  useEffect(() => {
    const term = q.trim();
    setSel(0);
    if (term.length < 2) {
      setHits([]);
      setLoading(false);
      return;
    }
    const cached = cache.current.get(term.toLowerCase());
    if (cached) {
      setHits(cached);
      setLoading(false);
      return;
    }
    setLoading(true);
    const id = ++asked.current;
    const t = window.setTimeout(() => {
      searchRecords(term)
        .then((r) => {
          cache.current.set(term.toLowerCase(), r);
          if (id === asked.current) setHits(r);
        })
        .catch(() => id === asked.current && setHits([]))
        .finally(() => id === asked.current && setLoading(false));
    }, 200);
    return () => window.clearTimeout(t);
  }, [q]);

  // Back closes the search like a native app; a chosen page takes the search's place in history.
  const layer = useBackClose(open, close);
  const remember = useCallback(() => {
    const term = q.trim();
    if (term.length < 2) return;
    write(RECENT_Q, [term, ...read<string>(RECENT_Q).filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 5));
  }, [q]);
  const go = useCallback(
    (href: string) => {
      remember();
      const top = layer.consume();
      close();
      if (top) router.replace(href);
      else router.push(href);
    },
    [close, layer, remember, router],
  );
  const runAction = useCallback(
    (a: QuickAction) => {
      remember();
      const top = a.href || a.run === "signout" ? layer.consume() : false;
      close();
      if (a.href) {
        if (top) router.replace(a.href);
        else router.push(a.href);
      }
      else if (a.run === "theme") applyTheme(isDarkNow() ? "light" : "dark");
      else if (a.run === "lang") void setLocale(locale === "ar" ? "en" : "ar");
      else if (a.run === "signout") void signOut();
    },
    [close, layer, locale, remember, router],
  );

  const term = q.trim();
  const sections: Section[] = useMemo(() => {
    const actionRow = (a: QuickAction): Row => ({ key: `a:${a.id}`, label: a.label, icon: a.icon, run: () => runAction(a) });
    if (!term) {
      const out: Section[] = [];
      if (recentQ.length)
        out.push({
          id: "rq",
          title: labels.recent,
          rows: recentQ.map((r) => ({ key: `rq:${r}`, label: r, icon: "search", run: () => setQ(r) })),
          aside: (
            <button
              type="button"
              className="rounded px-1.5 text-xs font-medium text-bean-500 hover:text-bean-800"
              onClick={() => {
                write(RECENT_Q, []);
                setRecentQ([]);
                input.current?.focus();
              }}
            >
              {labels.clear}
            </button>
          ),
        });
      if (recentP.length)
        out.push({
          id: "rp",
          title: labels.visited,
          rows: recentP
            .filter((p) => pages.some((x) => (x.href === "/" ? p.href === "/" : p.href === x.href || p.href.startsWith(`${x.href}/`))))
            .map((p) => {
              const base = [...pages].sort((a, b) => b.href.length - a.href.length).find((x) => (x.href === "/" ? p.href === "/" : p.href === x.href || p.href.startsWith(`${x.href}/`)));
              return { key: `rp:${p.href}`, label: p.label, icon: base?.icon ?? "chevron", run: () => go(p.href) };
            }),
        });
      out.push({ id: "qa", title: labels.actions, rows: actions.filter((a) => a.href).slice(0, 5).map(actionRow) });
      return out.filter((s) => s.rows.length);
    }
    const out: Section[] = [];
    const pageRows = pages.filter((p) => matches(p.keywords, term)).slice(0, 6);
    if (pageRows.length) out.push({ id: "pages", title: labels.pages, rows: pageRows.map((p) => ({ key: `p:${p.href}`, label: p.label, sub: p.group || undefined, icon: p.icon, run: () => go(p.href) })) });
    const acts = actions.filter((a) => matches(a.keywords, term));
    if (acts.length) out.push({ id: "qa", title: labels.actions, rows: acts.map(actionRow) });
    for (const k of KIND_ORDER) {
      const rows = hits.filter((h) => h.kind === k);
      if (rows.length) out.push({ id: k, title: labels.kinds[k], rows: rows.map((h) => ({ key: `${k}:${h.id}`, label: h.title, sub: h.sub, icon: KIND_ICON[k], run: () => go(h.href) })) });
    }
    return out;
  }, [term, recentQ, recentP, actions, pages, hits, labels, go, runAction]);

  const flat = sections.flatMap((s) => s.rows);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!open) return null;

  const onKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => (flat.length ? (s + 1) % flat.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => (flat.length ? (s - 1 + flat.length) % flat.length : 0));
    } else if (e.key === "PageDown" || (e.key === "End" && e.ctrlKey)) {
      e.preventDefault();
      setSel(Math.max(flat.length - 1, 0));
    } else if (e.key === "PageUp" || (e.key === "Home" && e.ctrlKey)) {
      e.preventDefault();
      setSel(0);
    } else if (e.key === "Enter" && flat[sel]) {
      e.preventDefault();
      flat[sel].run();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  let i = -1;
  const empty = !!term && !loading && flat.length === 0;
  return (
    <div className="scrim fixed inset-0 z-(--z-overlay) flex animate-fade-in items-start justify-center sm:px-4 sm:pt-[max(1rem,10dvh)]" onClick={close} role="presentation">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={labels.goTo}
        className="flex h-dvh w-full animate-fade-in flex-col overflow-hidden bg-page pt-[env(safe-area-inset-top)] sm:glass-panel sm:h-auto sm:max-h-[min(36rem,80dvh)] sm:max-w-xl sm:animate-pop-in sm:rounded-panel sm:pt-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-line/80 px-3 py-2 sm:px-2">
          <label className="relative block flex-1">
            <span className="sr-only">{labels.goTo}</span>
            <Icon size="sm" name="search" className="pointer-events-none absolute inset-y-0 start-3 my-auto text-bean-500" />
            <input
              ref={input}
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-activedescendant={flat[sel] ? `palette-${sel}` : undefined}
              aria-autocomplete="list"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={labels.placeholder}
              className="input min-h-11 border-transparent bg-bean-100/70 ps-9 pe-9 [&::-webkit-search-cancel-button]:hidden focus:bg-surface sm:border-transparent sm:bg-transparent sm:shadow-none sm:ring-0 sm:focus:ring-0"
            />
            {loading && <span className="absolute inset-y-0 end-3 my-auto h-4 w-4 animate-spin rounded-full border-2 border-bean-300 border-t-accent" aria-hidden />}
          </label>
          <button type="button" onClick={close} className="min-h-11 shrink-0 px-2 text-md font-medium text-accent-ink sm:hidden">
            {labels.cancel}
          </button>
          <kbd className="hidden shrink-0 rounded border border-line bg-surface px-1.5 py-0.5 font-sans text-2xs text-bean-500 fine:sm:inline" dir="ltr">
            Esc
          </kbd>
        </div>

        <div ref={listRef} id="palette-list" role="listbox" aria-label={labels.goTo} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {!term && sections.length === 0 && <p className="muted px-3 py-8 text-center">{labels.start}</p>}
          {sections.map((s) => (
            <div key={s.id} role="group" aria-label={s.title} className="mb-1">
              <div className="flex items-center justify-between px-2.5 pt-2.5 pb-1">
                <span className="text-xs font-medium text-bean-500">{s.title}</span>
                {s.aside}
              </div>
              {s.rows.map((r) => {
                i += 1;
                const n = i;
                const on = n === sel;
                return (
                  <div
                    key={r.key}
                    id={`palette-${n}`}
                    role="option"
                    aria-selected={on}
                    data-i={n}
                    onMouseMove={() => sel !== n && setSel(n)}
                    onClick={r.run}
                    className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors fine:min-h-10 fine:py-1.5 ${on ? "bg-selected text-bean-900" : "text-bean-800 active:bg-pressed"}`}
                  >
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md fine:h-7 fine:w-7 ${on ? "bg-surface text-accent-ink" : "bg-bean-100/70 text-bean-600"}`}>
                      <Icon size="sm" name={r.icon} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-md fine:text-sm">{r.label}</span>
                      {r.sub && <span className="num block truncate text-xs text-bean-500">{r.sub}</span>}
                    </span>
                    {on && <Icon size="sm" name="chevron" className="hidden shrink-0 text-bean-400 fine:block rtl:rotate-180" />}
                  </div>
                );
              })}
            </div>
          ))}
          {term && loading && (
            <div className="space-y-2 px-2.5 py-2" aria-live="polite">
              <span className="sr-only">{labels.loading}</span>
              {[0, 1].map((k) => (
                <div key={k} className="flex items-center gap-3">
                  <div className="skeleton h-7 w-7 rounded-md" />
                  <div className="flex-1 space-y-1.5">
                    <div className="skeleton h-3.5 w-2/5" />
                    <div className="skeleton h-3 w-1/4" />
                  </div>
                </div>
              ))}
            </div>
          )}
          {empty && (
            <div className="px-4 py-10 text-center" role="status">
              <Icon size="xl" name="search" className="mx-auto mb-3 text-bean-300" />
              <p className="font-medium text-bean-800">
                {labels.none} “{term}”
              </p>
              <p className="muted mx-auto mt-1 max-w-xs">{labels.noneHint}</p>
            </div>
          )}
        </div>

        <div className="hidden shrink-0 items-center gap-4 border-t border-line/80 px-4 py-2 text-xs text-bean-500 fine:sm:flex">
          <span><kbd className="font-sans">↑↓</kbd> {labels.keysMove}</span>
          <span><kbd className="font-sans">↵</kbd> {labels.keysOpen}</span>
          <span><kbd className="font-sans">Esc</kbd> {labels.keysClose}</span>
          <span className="ms-auto" dir="ltr">{mac ? "⌘ K" : "Ctrl K"}</span>
        </div>
      </div>
    </div>
  );
}
