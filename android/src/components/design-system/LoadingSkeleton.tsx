import React from 'react';

export const CardSkeleton: React.FC<{ className?: string }> = ({ className = 'w-36 sm:w-44' }) => (
  <div className={`shrink-0 space-y-2.5 ${className}`}>
    <div className="w-full aspect-square aura-skeleton rounded-2xl" />
    <div className="h-3.5 w-3/4 aura-skeleton rounded-md" />
    <div className="h-3 w-1/2 aura-skeleton rounded-md opacity-70" />
  </div>
);

export const RowSkeleton: React.FC = () => (
  <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.02]">
    <div className="w-11 h-11 aura-skeleton rounded-lg shrink-0" />
    <div className="flex-1 space-y-2">
      <div className="h-3.5 w-2/5 aura-skeleton rounded" />
      <div className="h-3 w-1/4 aura-skeleton rounded opacity-60" />
    </div>
    <div className="w-8 h-3 aura-skeleton rounded opacity-50 shrink-0" />
  </div>
);

export const HeroSkeleton: React.FC = () => (
  <div className="w-full h-48 sm:h-56 aura-skeleton rounded-3xl mb-6" />
);

export const DiscographyGridSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="space-y-2.5">
        <div className="w-full aspect-square aura-skeleton rounded-2xl" />
        <div className="h-3.5 w-3/4 aura-skeleton rounded" />
        <div className="h-3 w-1/2 aura-skeleton rounded opacity-60" />
      </div>
    ))}
  </div>
);
