/**
 * Shown the moment a page is opened, while its data loads: the shape of a typical page (title,
 * figures, list) so the switch to the real content doesn't jump. Screen readers hear "loading".
 */
export default function Loading() {
  return (
    <div className="animate-fade-in" aria-busy="true" aria-live="polite">
      <span className="sr-only">…</span>
      <div className="mb-5 space-y-2">
        <div className="skeleton h-7 w-44" />
        <div className="skeleton h-4 w-28" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-bean-200 bg-bean-200 @2xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2 bg-surface px-4 py-3">
            <div className="skeleton h-3 w-16" />
            <div className="skeleton h-6 w-24" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-bean-200 bg-surface shadow-card">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-3 border-b border-bean-100 px-4 py-3.5 last:border-0">
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4" style={{ width: `${55 - i * 5}%` }} />
              <div className="skeleton h-3 w-24" />
            </div>
            <div className="skeleton h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
