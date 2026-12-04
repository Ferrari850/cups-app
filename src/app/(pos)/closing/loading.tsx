/** The daily income while it loads. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-4xl animate-fade-in" aria-busy="true">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="skeleton h-8 w-44" />
          <div className="skeleton h-4 w-28" />
        </div>
        <div className="skeleton h-10 w-48" />
      </div>
      <div className="skeleton mb-4 h-24 w-full rounded-card" />
      <div className="grid gap-4 @2xl:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="card space-y-3">
            <div className="skeleton h-4 w-24" />
            {[0, 1, 2, 3].map((j) => (
              <div key={j} className="flex justify-between">
                <div className="skeleton h-4 w-28" />
                <div className="skeleton h-4 w-20" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
