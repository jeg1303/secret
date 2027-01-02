import React from 'react';

export function ShimmerRows({ count = 5 }: { count?: number }) {
  return (
    <div className="px-2 py-2 space-y-2" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2.5 rounded-2xl bg-white/[0.06] animate-pulse">
          <div className="w-10 h-10 rounded-full bg-white/15 flex-shrink-0" />
          <div className="flex-1 space-y-2 min-w-0">
            <div className="h-3 w-2/3 rounded-full bg-white/15" />
            <div className="h-2.5 w-4/5 rounded-full bg-white/10" />
          </div>
        </div>
      ))}
    </div>
  );
}
