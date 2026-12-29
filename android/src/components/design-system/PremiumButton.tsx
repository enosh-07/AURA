import React from 'react';

export interface PremiumButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'accent' | 'glass' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  className?: string;
}

export const PremiumButton: React.FC<PremiumButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  className = '',
  disabled,
  ...props
}) => {
  const baseStyles =
    'inline-flex items-center justify-center font-medium rounded-full transition-all duration-200 select-none active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none disabled:active:scale-100';

  const sizeStyles = {
    sm: 'text-xs px-3.5 py-1.5 gap-1.5',
    md: 'text-sm px-5 py-2.5 gap-2',
    lg: 'text-base px-6 py-3.5 gap-2.5 font-semibold',
    icon: 'p-2.5 w-10 h-10',
  };

  const variantStyles = {
    primary:
      'bg-white text-black hover:bg-slate-100 active:bg-slate-200 shadow-md font-semibold',
    secondary:
      'bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/[0.1] active:bg-white/[0.2]',
    accent:
      'bg-gradient-to-r from-violet-600 to-cyan-500 text-white font-semibold shadow-[0_0_20px_-3px_rgba(139,92,246,0.5)] hover:shadow-[0_0_25px_-2px_rgba(6,182,212,0.6)] border border-white/20',
    glass:
      'bg-white/[0.06] backdrop-blur-md text-white border border-white/[0.12] hover:bg-white/[0.12] active:bg-white/[0.18]',
    ghost:
      'bg-transparent text-slate-300 hover:text-white hover:bg-white/[0.06] active:bg-white/[0.1]',
    danger:
      'bg-rose-500/20 text-rose-400 border border-rose-500/30 hover:bg-rose-500/30 active:bg-rose-500/40',
  };

  return (
    <button
      className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
      ) : (
        <>
          {leftIcon && <span className="shrink-0">{leftIcon}</span>}
          {children}
          {rightIcon && <span className="shrink-0">{rightIcon}</span>}
        </>
      )}
    </button>
  );
};
