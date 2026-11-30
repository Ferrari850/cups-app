"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";
import type { NavGroup } from "@/lib/nav";

type Labels = { find: string; noMatch: string };

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

function useFilter(groups: NavGroup[]) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length
    ? groups
        .map((g) => ({ ...g, links: g.links.filter((l) => words.every((w) => l.keywords.includes(w))) }))
        .filter((g) => g.links.length)
    : groups;
  return { q, setQ, shown };
}

function SearchBox({ q, setQ, label, compact }: { q: string; setQ: (v: string) => void; label: string; compact?: boolean }) {
  return (
    <label className="relative block">
      <span className="sr-only">{label}</span>
      <Icon name="search" className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4.5 w-4.5 text-bean-500" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={label}
        className={`input ps-10 ${compact ? "min-h-10 text-sm" : ""}`}
      />
    </label>
  );
}

/** The More page on phones: every page in groups, each with its own icon, and a search box on top. */
export function MoreMenu({ groups, labels }: { groups: NavGroup[]; labels: Labels }) {
  const { q, setQ, shown } = useFilter(groups);
  return (
    <>
      <SearchBox q={q} setQ={setQ} label={labels.find} />
      {shown.length === 0 && <p className="muted mt-4 px-1">{labels.noMatch}</p>}
      {shown.map((g) => (
        <section key={g.id} className="mt-5">
          <h2 className="eyebrow mb-2 px-1">{g.label}</h2>
          <ul className="card divide-y divide-bean-100 px-2 py-1">
            {g.links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="flex items-center gap-3 px-2 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bean-50 text-bean-700">
                    <Icon name={l.icon} className="h-5 w-5" />
                  </span>
                  <span className="flex-1 font-medium">{l.label}</span>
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

/** Side menu on tablets and computers, in place of the phone's bottom menu. */
export function SideMenu({ home, groups, labels }: { home: { label: string }; groups: NavGroup[]; labels: Labels & { main: string } }) {
  const path = usePathname();
  const { q, setQ, shown } = useFilter(groups);
  const item = (href: string, label: string, icon: Parameters<typeof Icon>[0]["name"]) => {
    const on = isActive(path, href);
    return (
      <Link
        href={href}
        aria-current={on ? "page" : undefined}
        className={`flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition ${
          on ? "bg-accent-soft font-semibold text-accent-ink" : "text-bean-700 hover:bg-bean-50 hover:text-bean-900"
        }`}
      >
        <Icon name={icon} className="h-[18px] w-[18px] shrink-0" />
        <span className="min-w-0 truncate">{label}</span>
      </Link>
    );
  };
  return (
    <nav aria-label={labels.main} className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pb-2">
        <SearchBox q={q} setQ={setQ} label={labels.find} compact />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        {!q && <div className="mb-1">{item("/", home.label, "home")}</div>}
        {shown.length === 0 && <p className="muted px-2.5 py-2">{labels.noMatch}</p>}
        {shown.map((g) => (
          <section key={g.id} className="mt-3">
            <h2 className="eyebrow px-2.5 pb-1">{g.label}</h2>
            <ul>
              {g.links.map((l) => (
                <li key={l.href}>{item(l.href, l.label, l.icon)}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </nav>
  );
}
