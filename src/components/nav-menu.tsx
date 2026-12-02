"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon, type IconName } from "./icons";
import type { NavGroup } from "@/lib/nav";

type Labels = { find: string; noMatch: string };

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

function filterGroups(groups: NavGroup[], q: string) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return words.length
    ? groups
        .map((g) => ({ ...g, links: g.links.filter((l) => words.every((w) => l.keywords.includes(w))) }))
        .filter((g) => g.links.length)
    : groups;
}

function SearchBox({ q, setQ, label, inputRef, onKeyDown }: {
  q: string;
  setQ: (v: string) => void;
  label: string;
  inputRef?: React.Ref<HTMLInputElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
}) {
  return (
    <label className="relative block">
      <span className="sr-only">{label}</span>
      <Icon name="search" className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-bean-500" />
      <input ref={inputRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} placeholder={label} className="input ps-9" />
    </label>
  );
}

/** The More page on phones: every page in groups, as plain grouped lists, with a search box on top. */
export function MoreMenu({ groups, labels }: { groups: NavGroup[]; labels: Labels }) {
  const [q, setQ] = useState("");
  const shown = filterGroups(groups, q);
  return (
    <>
      <SearchBox q={q} setQ={setQ} label={labels.find} />
      {shown.length === 0 && <p className="muted mt-4 px-1">{labels.noMatch}</p>}
      {shown.map((g) => (
        <section key={g.id} className="mt-5">
          <h2 className="eyebrow mb-1.5 px-1 text-bean-600">{g.label}</h2>
          <ul className="list">
            {g.links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="flex min-h-12 items-center gap-3 px-3.5 active:bg-bean-50">
                  <Icon name={l.icon} className="h-5 w-5 shrink-0 text-bean-600" />
                  <span className="flex-1 text-[15px]">{l.label}</span>
                  <Icon name="chevron" className="h-4 w-4 text-bean-300 rtl:rotate-180" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/**
 * Menu at the side on tablets and computers, in place of the phone's bottom bar.
 * - Tablet portrait and phone landscape (md): a narrow rail of icons. The top button opens the
 *   full menu over the page, which is what a finger needs; a mouse also gets a tooltip.
 * - Laptop, desktop and tablet landscape (lg and up): the full menu with names, always open.
 */
export function AppSidebar({
  groups,
  home,
  logo,
  profile,
  labels,
}: {
  groups: NavGroup[];
  home: string;
  logo: { name: string };
  profile: { name: string; role: string; more: string };
  labels: Labels & { main: string; show: string; hide: string; goTo: string; keys: string };
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  // Close the overlay after picking a page.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Swipe the open menu back toward its edge to close it (the X button does the same).
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swipeClose = {
    onTouchStart: (e: React.TouchEvent) => {
      swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s0 = swipe.current;
      swipe.current = null;
      if (!s0) return;
      const dx = e.changedTouches[0].clientX - s0.x;
      const dy = e.changedTouches[0].clientY - s0.y;
      const rtl = document.documentElement.dir === "rtl";
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && (rtl ? dx > 0 : dx < 0)) setOpen(false);
    },
  };

  // Labels show on lg screens, or on md when the overlay is open.
  const text = open ? "inline" : "hidden lg:inline";
  const item = (href: string, label: string, icon: IconName) => {
    const on = isActive(path, href);
    return (
      <Link
        href={href}
        aria-label={open ? undefined : label}
        data-tip={open ? undefined : label}
        data-tip-side="end"
        data-tip-rail=""
        aria-current={on ? "page" : undefined}
        className={`group/item relative flex items-center gap-2.5 rounded-md text-sm transition-[background-color,color] active:bg-bean-100 ${
          open ? "px-2.5 py-2" : "justify-center py-2.5 lg:justify-start lg:px-2.5 lg:py-1.5"
        } ${on ? "bg-accent-soft font-medium text-accent-ink" : "text-bean-700 hover:bg-bean-100 hover:text-bean-900"}`}
      >
        <Icon name={icon} className="h-[18px] w-[18px] shrink-0" />
        <span className={`min-w-0 truncate ${text}`}>{label}</span>
      </Link>
    );
  };
  const initial = profile.name.trim().charAt(0).toUpperCase();

  return (
    <>
      {open && <div className="fixed inset-0 z-40 animate-fade-in bg-black/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      {/* The outer box keeps the rail's room in the layout while the full menu floats over the page. */}
      <div className="hidden w-[calc(4.25rem+env(safe-area-inset-left))] shrink-0 md:block lg:w-[calc(15rem+env(safe-area-inset-left))]">
      <aside
        className={`flex h-dvh flex-col border-e border-bean-200 bg-surface pt-[env(safe-area-inset-top)] ps-[env(safe-area-inset-left)] ${
          open ? "fixed inset-y-0 start-0 z-50 w-72 animate-slide-in shadow-float" : "sticky top-0 w-full"
        }`}
        {...(open ? swipeClose : {})}
      >
        <div className={`flex h-14 shrink-0 items-center gap-2 ${open ? "px-3" : "justify-center lg:justify-start lg:px-4"}`}>
          <button
            type="button"
            className="icon-btn lg:hidden"
            aria-label={open ? labels.hide : labels.show}
            data-tip={open ? labels.hide : labels.show}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <Icon name={open ? "x" : "sidebar"} className="h-5 w-5" />
          </button>
          <Link href="/" className={`items-center gap-2 font-semibold tracking-tight text-bean-900 ${open ? "flex" : "hidden lg:flex"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-7 w-7 rounded-md" />
            {logo.name}
          </Link>
        </div>
        <div className={`pb-2 ${open ? "px-3" : "hidden px-3 lg:block"}`}>
          <PaletteButton label={labels.goTo} keys={labels.keys} />
        </div>
        <nav aria-label={labels.main} className={`min-h-0 flex-1 overflow-y-auto pb-4 ${open ? "px-3" : "px-2 lg:px-3"}`}>
          {item("/", home, "home")}
          {groups.map((g) => (
            <section key={g.id} className="mt-3 border-t border-bean-100 pt-2 lg:border-0 lg:pt-0">
              <h2 className={`px-2.5 pt-1 pb-1 text-xs font-medium text-bean-500 ${text}`}>{g.label}</h2>
              <ul>
                {g.links.map((l) => (
                  <li key={l.href}>{item(l.href, l.label, l.icon)}</li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        {/* Language, theme and sign out live on the More page. */}
        <Link
          href="/more"
          data-tip={open ? undefined : profile.name}
          data-tip-side="end"
          data-tip-rail=""
          className={`flex shrink-0 items-center gap-2.5 border-t border-bean-200 py-3 transition-colors hover:bg-bean-50 ${open ? "px-4" : "justify-center lg:justify-start lg:px-4"} pb-[max(0.75rem,env(safe-area-inset-bottom))]`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-on-accent">{initial}</span>
          <span className={`min-w-0 flex-1 ${text}`}>
            <span className="block truncate text-sm font-medium text-bean-900">{profile.name}</span>
            <span className="block truncate text-xs text-bean-600">{profile.role} · {profile.more}</span>
          </span>
        </Link>
      </aside>
      </div>
      <CommandPalette groups={groups} home={home} labels={labels} />
    </>
  );
}

/* ---------- Ctrl/⌘ K: jump to any page from the keyboard ---------- */

const OPEN_EVENT = "cups:palette";

/** Looks like a search box; opens the page finder. Shows the keyboard shortcut on computers. */
export function PaletteButton({ label, keys, compact }: { label: string; keys: string; compact?: boolean }) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  if (compact) {
    return (
      <button type="button" className="icon-btn" aria-label={label} data-tip={label} data-tip-keys={mac ? "⌘ K" : keys} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
        <Icon name="search" className="h-5 w-5" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className="flex min-h-10 w-full items-center gap-2 rounded-lg border border-bean-200 bg-bean-50 px-3 text-sm text-bean-500 transition-colors hover:border-bean-300 hover:text-bean-700 fine:min-h-8"
    >
      <Icon name="search" className="h-4 w-4 shrink-0" />
      <span className="flex-1 truncate text-start">{label}</span>
      <kbd className="hidden rounded border border-bean-200 bg-surface px-1.5 font-sans text-[11px] text-bean-500 fine:inline" dir="ltr">
        {mac ? "⌘ K" : keys}
      </kbd>
    </button>
  );
}

function CommandPalette({ groups, home, labels }: { groups: NavGroup[]; home: string; labels: Labels & { goTo: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const all = useMemo(
    () => [{ id: "home", label: "", links: [{ href: "/", label: home, icon: "home" as IconName, keywords: `home ${home}`.toLowerCase() }] }, ...groups],
    [groups, home],
  );
  const shown = filterGroups(all, q);
  const flat = shown.flatMap((g) => g.links);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setSel(0);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      // "/" jumps to the page's search box, or opens the page finder when there is none.
      const el = e.target as HTMLElement;
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !el.closest("input, textarea, select, [contenteditable=true]")) {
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
    if (open) requestAnimationFrame(() => input.current?.focus());
  }, [open]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!open) return null;

  const go = (href: string) => {
    close();
    router.push(href);
  };
  const onKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(s + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter" && flat[sel]) {
      e.preventDefault();
      go(flat[sel].href);
    } else if (e.key === "Escape") {
      close();
    }
  };

  let i = -1;
  return (
    <div className="fixed inset-0 z-[60] flex animate-fade-in items-start justify-center bg-black/30 px-4 pt-[max(1rem,12vh)]" onClick={close} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={labels.goTo}
        className="w-full max-w-lg animate-pop-in overflow-hidden rounded-2xl bg-surface shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-bean-100 p-2">
          <SearchBox q={q} setQ={setQ} label={labels.find} inputRef={input} onKeyDown={onKeyDown} />
        </div>
        <ul ref={listRef} className="max-h-[min(60vh,28rem)] overflow-y-auto p-1.5" role="listbox">
          {flat.length === 0 && <li className="muted px-3 py-6 text-center">{labels.noMatch}</li>}
          {shown.map((g) => (
            <li key={g.id} role="presentation">
              {g.label && <div className="px-2.5 pt-2.5 pb-1 text-xs font-medium text-bean-500">{g.label}</div>}
              <ul role="presentation">
                {g.links.map((l) => {
                  i += 1;
                  const n = i;
                  return (
                    <li key={l.href} role="option" aria-selected={n === sel} data-i={n}>
                      <button
                        type="button"
                        onMouseMove={() => setSel(n)}
                        onClick={() => go(l.href)}
                        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-sm ${n === sel ? "bg-bean-100 text-bean-900" : "text-bean-700"}`}
                      >
                        <Icon name={l.icon} className="h-4 w-4 shrink-0 text-bean-500" />
                        <span className="flex-1 truncate">{l.label}</span>
                        {n === sel && <Icon name="chevron" className="h-4 w-4 text-bean-300 rtl:rotate-180" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
