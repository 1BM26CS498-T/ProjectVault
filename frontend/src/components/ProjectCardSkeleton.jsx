export default function ProjectCardSkeleton({ count = 3, layout = 'grid' }) {
  const items = Array.from({ length: count });

  if (layout === 'list') {
    return (
      <div className="space-y-4" role="status" aria-label="Loading content">
        {items.map((_, index) => (
          <div key={index} className="pv-card p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="pv-shimmer h-5 w-2/5 rounded-lg" />
                <div className="pv-shimmer h-3.5 w-1/4 rounded-lg" />
              </div>
              <div className="pv-shimmer h-7 w-28 rounded-full" />
            </div>
            <div className="mt-4 space-y-2">
              <div className="pv-shimmer h-3.5 w-full rounded-lg" />
              <div className="pv-shimmer h-3.5 w-4/5 rounded-lg" />
            </div>
            <div className="mt-4 flex gap-2">
              <div className="pv-shimmer h-6 w-20 rounded-full" />
              <div className="pv-shimmer h-6 w-24 rounded-full" />
              <div className="pv-shimmer h-6 w-16 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading projects">
      {items.map((_, index) => (
        <div key={index} className="pv-card overflow-hidden">
          <div className="pv-shimmer h-44 w-full" />
          <div className="space-y-3 p-5">
            <div className="pv-shimmer h-5 w-3/4 rounded-lg" />
            <div className="pv-shimmer h-3.5 w-1/2 rounded-lg" />
            <div className="space-y-2 pt-1">
              <div className="pv-shimmer h-3 w-full rounded" />
              <div className="pv-shimmer h-3 w-5/6 rounded" />
            </div>
            <div className="flex gap-2 pt-2">
              <div className="pv-shimmer h-6 w-16 rounded-full" />
              <div className="pv-shimmer h-6 w-20 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
