"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
import type { NavGroup } from "@/lib/nav";
import { OPEN_EVENT } from "./command-palette";
import { mq, atLeast } from "@/lib/design-tokens";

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
      <Icon size="sm" name="search" className="pointer-events-none absolute inset-y-0 start-3 my-auto text-bean-500" />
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
                  <Icon name={l.icon} className="shrink-0 text-bean-600" />
                  <span className="flex-1 text-md">{l.label}</span>
                  <Icon size="sm" name="chevron" className="text-bean-300 rtl:rotate-180" />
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
 * - Laptop, desktop and tablet landscape (lg and up): the full menu with names and foldable
 *   groups, or a compact icon rail if the person collapses it (remembered on this device).
 * Keyboard: arrows move between items, [ collapses or opens it, Ctrl/⌘ K finds any page.
 * Folded groups and compact mode survive resizing and turning the device; the group of the open
 * page is always unfolded.
 */
export function AppSidebar({
  groups,
  home,
  logo,
  profile,
  labels,
  initialCompact = false,
}: {
  groups: NavGroup[];
  home: string;
  logo: { name: string };
  profile: { name: string; role: string; more: string };
  labels: Labels & { main: string; show: string; hide: string; goTo: string; keys: string; compact: string; expand: string };
  initialCompact?: boolean;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [compact, setCompactState] = useState(initialCompact);
  const [folded, setFolded] = useState<Record<string, boolean>>(() => Object.fromEntries(groups.filter((g) => g.folded).map((g) => [g.id, true])));

  // Folded groups are remembered on this device.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("cups-nav-folded") ?? "null");
      if (saved && typeof saved === "object") setFolded(saved);
    } catch {}
  }, []);
  const toggleGroup = (id: string) =>
    setFolded((f) => {
      const next = { ...f, [id]: !f[id] };
      try {
        localStorage.setItem("cups-nav-folded", JSON.stringify(next));
      } catch {}
      return next;
    });
  const setCompact = useCallback((v: boolean) => {
    setCompactState(v);
    document.cookie = `nav=${v ? "compact" : "full"}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  // Close the overlay after picking a page, and when the screen grows past tablet width.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const lg = window.matchMedia(mq("lg"));
    const onChange = () => lg.matches && setOpen(false);
    lg.addEventListener("change", onChange);
    return () => lg.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) return setOpen(false);
      const el = e.target as HTMLElement;
      if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey || el.closest?.("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      if (atLeast("lg")) setCompact(!compact);
      else if (atLeast("md")) setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, compact, setCompact]);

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

  // Arrow keys move between the menu's links and group headings.
  const onNavKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("a[href], button")].filter((x) => x.offsetParent !== null);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : e.key === "ArrowDown" ? Math.min(i + 1, items.length - 1) : Math.max(i - 1, 0);
    items[next]?.focus();
    e.preventDefault();
  };

  // Names show on lg screens (unless compact), or whenever the overlay is open.
  const full = open ? "" : compact ? "hidden" : "hidden lg:block";
  const fullFlex = open ? "flex" : compact ? "hidden" : "hidden lg:flex";
  const railOnly = open ? "hidden" : compact ? "" : "lg:hidden";
  const item = (href: string, label: string, icon: IconName) => {
    const on = isActive(path, href);
    return (
      <Link
        href={href}
        aria-label={label}
        data-tip={label}
        data-tip-side="end"
        data-tip-auto=""
        aria-current={on ? "page" : undefined}
        className={`group/item relative flex min-h-10 items-center gap-2.5 rounded-control text-sm transition-[background-color,color] active:bg-pressed coarse:min-h-11 ${
          open ? "px-2.5" : compact ? "justify-center" : "justify-center lg:justify-start lg:px-2.5 lg:min-h-8 coarse:lg:min-h-10"
        } ${on ? "bg-selected font-medium text-accent-ink shadow-picked" : "text-bean-700 hover:bg-hover hover:text-bean-900"}`}
      >
        {on && <span className={`absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-accent ${open ? "hidden" : compact ? "" : "lg:hidden"}`} aria-hidden />}
        <Icon name={icon} className="h-[18px] w-[18px] shrink-0" />
        <span data-nav-label className={`min-w-0 truncate ${full}`}>{label}</span>
      </Link>
    );
  };
  const initial = profile.name.trim().charAt(0).toUpperCase();
  const width = compact ? "lg:w-[calc(4.25rem+var(--safe-start))]" : "lg:w-[calc(15rem+var(--safe-start))]";

  return (
    <>
      {open && <div className="scrim z-(--z-sheet) animate-fade-in lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      {/* The outer box keeps the rail's room in the layout while the full menu floats over the page. */}
      <div className={`hidden w-[calc(4.25rem+var(--safe-start))] shrink-0 transition-[width] duration-(--duration-base) md:block ${width}`}>
      <aside
        aria-label={labels.main}
        className={`flex h-dvh flex-col pt-[env(safe-area-inset-top)] ps-(--safe-start) ${
          open ? "glass-panel fixed inset-y-0 start-0 z-(--z-drawer) w-72 animate-slide-in" : "glass-side sticky top-0 w-full lg:top-2 lg:ms-2 lg:h-[calc(100dvh-1rem)] lg:w-[calc(100%-0.75rem)] lg:rounded-side"
        }`}
        {...(open ? swipeClose : {})}
      >
        <div className={`flex h-14 shrink-0 items-center gap-1.5 ${open ? "px-3" : compact ? "justify-center" : "justify-center lg:justify-between lg:px-3"}`}>
          {/* Tablet: open or close the menu over the page. */}
          <button
            type="button"
            className="icon-btn lg:hidden"
            aria-label={open ? labels.hide : labels.show}
            data-tip={open ? labels.hide : labels.show}
            data-tip-keys="["
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <Icon name={open ? "x" : "sidebar"} />
          </button>
          <Link href="/" className={`min-h-11 items-center gap-2 px-1 font-semibold tracking-tight text-bean-900 ${fullFlex}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-7 w-7 rounded-md" />
            {logo.name}
          </Link>
          {/* Computer: switch between full names and a compact icon rail. */}
          <button
            type="button"
            className="icon-btn hidden text-bean-500 lg:inline-flex"
            aria-label={compact ? labels.expand : labels.compact}
            aria-pressed={compact}
            data-tip={compact ? labels.expand : labels.compact}
            data-tip-side={compact ? "end" : undefined}
            data-tip-keys="["
            onClick={() => setCompact(!compact)}
          >
            <Icon name="sidebar" className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div className={`pb-2 ${open ? "px-3" : compact ? "hidden" : "hidden px-3 lg:block"}`}>
          <PaletteButton label={labels.goTo} keys={labels.keys} />
        </div>
        <div className={`flex justify-center pb-1 ${open ? "hidden" : compact ? "" : "hidden"}`}>
          <PaletteButton label={labels.goTo} keys={labels.keys} compact />
        </div>
        <nav aria-label={labels.main} onKeyDown={onNavKey} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4 ${open ? "px-3" : compact ? "px-2" : "px-2 lg:px-3"}`}>
          {item("/", home, "home")}
          {groups.map((g) => {
            const hasActive = g.links.some((l) => isActive(path, l.href));
            const isFolded = !!folded[g.id] && !hasActive;
            return (
              <section key={g.id} className="mt-2">
                {/* Rail: a thin line between groups. Full menu: a heading that folds the group. */}
                <div className={`mx-2 mb-2 border-t border-line-soft ${railOnly}`} aria-hidden />
                <button
                  type="button"
                  onClick={() => toggleGroup(g.id)}
                  aria-expanded={!isFolded}
                  className={`group/h w-full items-center justify-between rounded-md px-2.5 pt-2 pb-1 text-start text-xs font-medium text-bean-500 transition-colors hover:text-bean-800 coarse:min-h-10 ${fullFlex}`}
                >
                  {g.label}
                  <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 opacity-0 transition-[transform,opacity] group-hover/h:opacity-100 group-focus-visible/h:opacity-100 coarse:opacity-60 ${isFolded ? "-rotate-90 rtl:rotate-90 opacity-60" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <ul className={isFolded ? (open ? "hidden" : compact ? "" : "lg:hidden") : ""}>
                  {g.links.map((l) => (
                    <li key={l.href}>{item(l.href, l.label, l.icon)}</li>
                  ))}
                </ul>
              </section>
            );
          })}
        </nav>
        {/* Language, theme and sign out live on the More page. */}
        <Link
          href="/more"
          data-tip={profile.name}
          data-tip-side="end"
          data-tip-auto=""
          className={`flex shrink-0 items-center gap-2.5 border-t border-line py-3 transition-colors hover:bg-hover ${open ? "px-4" : compact ? "justify-center" : "justify-center lg:justify-start lg:px-4"} pb-[max(0.75rem,env(safe-area-inset-bottom))]`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-on-accent">{initial}</span>
          <span data-nav-label className={`min-w-0 flex-1 ${full}`}>
            <span className="block truncate text-sm font-medium text-bean-900">{profile.name}</span>
            <span className="block truncate text-xs text-bean-600">{profile.role} · {profile.more}</span>
          </span>
        </Link>
      </aside>
      </div>
    </>
  );
}

/**
 * Where you are, at the top of tablets and computers: group › page › this record. The last part is
 * the page's own title, read from its heading. Phones show the back button and title instead.
 */
export function Breadcrumbs({ groups, home, label }: { groups: NavGroup[]; home: string; label: string }) {
  const path = usePathname();
  const [title, setTitle] = useState<string | null>(null);
  const match = useMemo(() => findPage(groups, path), [groups, path]);
  useEffect(() => {
    setTitle(null);
    if (!match || path === match.link.href) return;
    const read = () => {
      const h = document.querySelector("main h1")?.textContent?.trim();
      if (h) setTitle(h);
      return !!h;
    };
    if (read()) return;
    const main = document.querySelector("main");
    if (!main) return;
    const mo = new MutationObserver(() => read() && mo.disconnect());
    mo.observe(main, { childList: true, subtree: true });
    const stop = window.setTimeout(() => mo.disconnect(), 4000);
    return () => {
      mo.disconnect();
      window.clearTimeout(stop);
    };
  }, [path, match]);

  if (path === "/") return <div />;
  const crumbs: { label: string; href?: string }[] = [];
  if (match) {
    crumbs.push({ label: match.group.label });
    crumbs.push({ label: match.link.label, href: path === match.link.href ? undefined : match.link.href });
    if (path !== match.link.href && title && title !== match.link.label) crumbs.push({ label: title });
  }
  return (
    <nav aria-label={label} className="hidden min-w-0 md:block">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm text-bean-500">
        <li className="shrink-0">
          <Link href="/" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded transition-colors hover:text-bean-900" aria-label={home}>
            <Icon size="sm" name="home" />
          </Link>
        </li>
        {crumbs.map((c, i) => (
          <li key={i} className={`flex min-w-0 items-center gap-1.5 ${i === 0 ? "hidden shrink-0 lg:flex" : ""}`}>
            <Icon size="xs" name="chevron" className="shrink-0 text-bean-300 rtl:rotate-180" />
            {c.href ? (
              <Link href={c.href} className="flex min-h-11 min-w-0 items-center rounded px-1 transition-colors hover:text-bean-900"><span className="truncate">{c.label}</span></Link>
            ) : (
              <span className={`truncate px-1 ${i === crumbs.length - 1 ? "font-medium text-bean-800" : ""}`} aria-current={i === crumbs.length - 1 ? "page" : undefined}>{c.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function findPage(groups: NavGroup[], path: string) {
  let best: { group: NavGroup; link: NavGroup["links"][number] } | null = null;
  for (const g of groups)
    for (const l of g.links)
      if (isActive(path, l.href) && (!best || l.href.length > best.link.href.length)) best = { group: g, link: l };
  return best;
}

/**
 * Phone top bar, left side. On a main tab: the Cups logo. Anywhere deeper: a back button named
 * after where it goes (like iPhone apps), and the page title appears in the bar once the big
 * title has scrolled away. The page's own back arrow is hidden on phones so there is only one.
 */
export function PhoneTopNav({ groups, tabs, logo, labels }: { groups: NavGroup[]; tabs: string[]; logo: string; labels: { back: string; more: string; home: string } }) {
  const path = usePathname();
  const isTab = tabs.some((h) => (h === "/" ? path === "/" : path === h));
  const parts = path.split("/").filter(Boolean);
  const parent = isTab ? null : parts.length > 1 ? `/${parts.slice(0, -1).join("/")}` : "/more";
  const parentLabel = !parent
    ? ""
    : parent === "/more"
      ? labels.more
      : (findPage(groups, parent)?.link.label ?? (parent === "/" ? labels.home : labels.back));
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    setTitle(null);
    let io: IntersectionObserver | null = null;
    const attach = () => {
      const h = document.querySelector<HTMLElement>("main h1");
      if (!h) return false;
      io = new IntersectionObserver(([e]) => setTitle(e.isIntersecting ? null : (h.textContent?.trim() ?? null)), { rootMargin: "-56px 0px 0px 0px" });
      io.observe(h);
      return true;
    };
    const t = window.setTimeout(() => attach(), 50);
    return () => {
      window.clearTimeout(t);
      io?.disconnect();
    };
  }, [path]);

  if (!parent)
    return (
      <Link href="/" className="flex min-h-11 min-w-0 items-center gap-2 font-semibold tracking-tight text-bean-900 md:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" className="h-7 w-7 rounded-md" />
        <span className="truncate">{logo}</span>
      </Link>
    );
  return (
    <div className="flex min-w-0 flex-1 items-center md:hidden">
      <Link href={parent} className="-ms-2 flex min-h-11 shrink-0 items-center gap-0.5 rounded-lg pe-2 text-md font-medium text-accent-ink active:opacity-60">
        <Icon size="lg" name="chevron" className="rotate-180 rtl:rotate-0" />
        <span className="max-w-[7.5rem] truncate">{parentLabel}</span>
      </Link>
      <span className={`min-w-0 flex-1 truncate px-1 text-center text-md font-semibold text-bean-900 transition-opacity duration-(--duration-fast) ${title ? "opacity-100" : "opacity-0"}`} aria-hidden={!title}>
        {title}
      </span>
    </div>
  );
}

/* ---------- Ctrl/⌘ K: jump to any page from the keyboard ---------- */


/** Looks like a search box; opens the page finder. Shows the keyboard shortcut on computers. */
export function PaletteButton({ label, keys, compact }: { label: string; keys: string; compact?: boolean }) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  if (compact) {
    return (
      <button type="button" className="icon-btn" aria-label={label} data-tip={label} data-tip-keys={mac ? "⌘ K" : keys} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
        <Icon name="search" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className="flex min-h-10 w-full items-center gap-2 rounded-field border border-(--glass-btn-edge) bg-(--glass-btn-hover) px-3 text-sm text-bean-500 shadow-(--btn-shadow) transition-colors hover:text-bean-700 fine:min-h-8"
    >
      <Icon size="sm" name="search" className="shrink-0" />
      <span className="flex-1 truncate text-start">{label}</span>
      <kbd className="hidden rounded border border-line bg-surface px-1.5 font-sans text-2xs text-bean-500 fine:inline" dir="ltr">
        {mac ? "⌘ K" : keys}
      </kbd>
    </button>
  );
}
