/** The orders list while it loads. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl animate-fade-in" aria-busy="true">
      <div className="mb-4 flex items-center justify-between">
        <div className="skeleton h-10 w-36 rounded-lg" />
        <div className="skeleton h-10 w-40" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-bean-200 bg-surface shadow-card">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="flex items-center gap-4 border-b border-bean-100 px-4 py-3.5 last:border-0">
            <div className="skeleton h-5 w-10" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-32" />
              <div className="skeleton h-3 w-14" />
            </div>
            <div className="skeleton h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
