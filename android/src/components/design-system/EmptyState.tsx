import React from 'react';
import { Music2 } from 'lucide-react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  className = '',
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center p-8 rounded-3xl bg-[#12131a]/60 border border-white/[0.06] backdrop-blur-md ${className}`}
    >
      <div className="w-14 h-14 rounded-2xl bg-violet-500/10 border border-violet-500/20 text-violet-400 flex items-center justify-center mb-4 shadow-[0_0_25px_-5px_rgba(139,92,246,0.3)]">
        {icon || <Music2 className="w-7 h-7" />}
      </div>
      <h3 className="text-base font-bold text-white tracking-tight">{title}</h3>
      {description && (
        <p className="text-xs text-slate-400 font-normal max-w-xs mt-1.5 leading-relaxed">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-5 px-5 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-slate-100 active:scale-95 transition-all shadow-md"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
