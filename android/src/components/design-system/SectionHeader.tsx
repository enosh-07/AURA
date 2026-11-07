import React from 'react';
import { ChevronRight } from 'lucide-react';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeColor?: 'violet' | 'cyan' | 'amber' | 'emerald';
  badgeVariant?: 'violet' | 'cyan' | 'amber' | 'emerald' | string;
  onSeeAll?: () => void;
  seeAllLabel?: string;
  rightAction?: React.ReactNode;
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  badge,
  badgeColor = 'violet',
  badgeVariant,
  onSeeAll,
  seeAllLabel = 'See all',
  rightAction,
  className = '',
}) => {
  const badgeClasses: Record<string, string> = {
    violet: 'bg-violet-500/15 text-violet-300 border-violet-500/25',
    cyan: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
    amber: 'bg-amber-500/15 text-amber-300 border-amber-500/25',
    emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
  };
  const activeBadgeClass = badgeClasses[badgeVariant || badgeColor] || badgeClasses.violet;

  return (
    <div className={`flex items-end justify-between mb-3 px-1 ${className}`}>
      <div className="space-y-0.5">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold tracking-tight text-white">{title}</h2>
          {badge && (
            <span
              className={`text-[9px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded-full border ${activeBadgeClass}`}
            >
              {badge}
            </span>
          )}
        </div>
        {subtitle && <p className="text-xs text-slate-400 font-normal line-clamp-1">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {rightAction}
        {onSeeAll && (
          <button
            onClick={onSeeAll}
            className="flex items-center gap-0.5 text-xs font-semibold text-slate-400 hover:text-white active:scale-95 transition-colors group py-1"
          >
            <span>{seeAllLabel}</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-white transition-transform group-hover:translate-x-0.5" />
          </button>
        )}
      </div>
    </div>
  );
};
