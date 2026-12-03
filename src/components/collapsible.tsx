"use client";

import { useEffect, useRef } from "react";
import { atLeast } from "@/lib/design-tokens";

/**
 * A panel that is open on tablets and computers and folded on phones, so a phone shows the
 * important part first and the rest is one tap away. Nothing is hidden: the title always shows.
 */
export default function Collapsible({
  title,
  aside,
  children,
  className = "",
  mobileOpen = false,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  mobileOpen?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!mobileOpen && ref.current && !atLeast("md")) ref.current.open = false;
  }, [mobileOpen]);
  // The aside (a count or a "See all" link) sits beside the heading, not inside it, so a link
  // there opens its page instead of folding the panel, and screen readers get two clear controls.
  return (
    <div className={`relative min-w-0 ${className}`}>
      <details ref={ref} open className="group card min-w-0 p-0">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <h2 className="eyebrow">{title}</h2>
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-bean-500 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <div className="px-4 pb-4">{children}</div>
      </details>
      {aside && <div className="absolute end-11 top-0 flex h-12 items-center text-xs text-bean-600 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:px-1">{aside}</div>}
    </div>
  );
}
