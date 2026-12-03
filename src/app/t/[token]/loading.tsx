/** While the table menu loads: the header, the section strip and a grid of item cards. */
export default function Loading() {
  return (
    <main className="@container mx-auto min-h-dvh max-w-3xl animate-fade-in ps-[max(1rem,var(--safe-start))] pe-[max(1rem,var(--safe-end))] pt-[max(1rem,env(safe-area-inset-top))]" aria-busy="true" aria-live="polite">
      <span className="sr-only">…</span>
      <div className="mb-4 space-y-2">
        <div className="skeleton h-3 w-16" />
        <div className="skeleton h-7 w-32" />
        <div className="skeleton h-4 w-64 max-w-full" />
      </div>
      <div className="mb-4 flex gap-2 overflow-hidden">
        {[20, 24, 16, 28].map((w, i) => (
          <div key={i} className="skeleton h-9 shrink-0" style={{ width: `${w}%` }} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 @lg:grid-cols-3 @3xl:grid-cols-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="skeleton aspect-square w-full rounded-none" />
            <div className="space-y-2 p-3">
              <div className="skeleton h-4 w-3/4" />
              <div className="skeleton h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
