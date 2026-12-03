/**
 * Loading shape for a list page: title, the table's toolbar, then rows. On a phone the rows take
 * the two-line record shape; on a wider screen they line up as table columns. Matches DataGrid,
 * so nothing jumps when the real rows arrive.
 */
export function TableSkeleton({ rows = 8, media = false }: { rows?: number; media?: boolean }) {
  return (
    <div className="animate-fade-in" aria-busy="true" aria-live="polite">
      <span className="sr-only">…</span>
      <div className="mb-5 space-y-2">
        <div className="skeleton h-7 w-40" />
        <div className="skeleton h-4 w-56" />
      </div>
      <div className="mb-3 flex gap-2">
        <div className="skeleton h-10 flex-1 @3xl:max-w-xs" />
        <div className="skeleton h-10 w-24" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="hidden gap-4 border-b border-line px-4 py-3 @3xl:flex">
          {[30, 14, 12, 12, 10].map((w, i) => (
            <div key={i} className="skeleton h-3" style={{ width: `${w}%` }} />
          ))}
        </div>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-line-soft px-4 py-3 last:border-0">
            {media && <div className="skeleton h-10 w-10 shrink-0 @3xl:h-8 @3xl:w-8" />}
            <div className="min-w-0 flex-1 space-y-2 @3xl:flex @3xl:items-center @3xl:gap-4 @3xl:space-y-0">
              <div className="skeleton h-4 @3xl:w-[30%]" style={{ width: `${70 - (i % 4) * 10}%` }} />
              <div className="skeleton h-3 w-24 @3xl:w-[14%]" />
              <div className="skeleton hidden h-3 @3xl:block @3xl:w-[12%]" />
            </div>
            <div className="skeleton h-4 w-14 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
