import React from 'react';

export interface PremiumCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  variant?: 'default' | 'elevated' | 'glass' | 'highlight';
  interactive?: boolean;
  className?: string;
  badge?: string;
  badgeColor?: 'violet' | 'cyan' | 'amber';
}

export const PremiumCard: React.FC<PremiumCardProps> = ({
  children,
  variant = 'default',
  interactive = true,
  className = '',
  badge,
  badgeColor = 'violet',
  ...props
}) => {
  const variantStyles = {
    default: 'aura-premium-card',
    elevated: 'bg-[#151720] border border-white/[0.08] shadow-[0_16px_36px_-10px_rgba(0,0,0,0.75)] rounded-2xl',
    glass: 'aura-glass-surface rounded-2xl shadow-xl',
    highlight: 'bg-gradient-to-br from-violet-950/40 via-[#13141c] to-[#0c0d12] border border-violet-500/30 shadow-[0_0_25px_-5px_rgba(139,92,246,0.25)] rounded-2xl',
  };

  const badgeBadgeColors = {
    violet: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
    cyan: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    amber: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  };

  return (
    <div
      className={`relative overflow-hidden transition-all duration-200 ${variantStyles[variant]} ${
        interactive ? 'cursor-pointer active:scale-[0.98] hover:border-white/[0.14]' : ''
      } ${className}`}
      {...props}
    >
      {badge && (
        <div className="absolute top-2.5 right-2.5 z-10">
          <span
            className={`px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase rounded-full border backdrop-blur-md ${badgeBadgeColors[badgeColor]}`}
          >
            {badge}
          </span>
        </div>
      )}
      {children}
    </div>
  );
};
