import React from 'react';
import { useUIStore, MainView } from '../../stores/useUIStore';
import { Home, Search, Library } from 'lucide-react';

export const MobileNav: React.FC = () => {
  const activeView = useUIStore((state) => state.activeView);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const isFullscreenPlayerOpen = useUIStore((state) => state.isFullscreenPlayerOpen);

  if (isFullscreenPlayerOpen) return null;

  const navItems: { id: MainView; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'library', label: 'Library', icon: Library },
  ];

  return (
    <nav
      style={{
        paddingBottom: 'var(--safe-area-bottom, 0px)',
      }}
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-2 pt-3 pb-1 bg-gradient-to-t from-[var(--aura-bg,#07070a)] via-[var(--aura-bg,#07070a)]/95 to-transparent pointer-events-none select-none transition-all"
    >
      <div
        style={{
          backgroundColor: 'rgba(10, 12, 18, 0.85)',
          borderColor: 'rgba(255, 255, 255, 0.1)',
        }}
        className="pointer-events-auto flex items-center justify-around h-14 px-3 max-w-md mx-auto rounded-2xl backdrop-blur-2xl border shadow-[0_14px_40px_rgba(0,0,0,0.85)]"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeView === item.id ||
            (item.id === 'library' && (activeView === 'downloads' || activeView === 'playlist' || activeView === 'studio'));

          return (
            <button
              key={item.id}
              onClick={() => setActiveView(item.id)}
              className={`relative flex flex-col items-center justify-center flex-1 h-full py-1 rounded-2xl transition-all duration-200 active:scale-90 ${
                isActive ? '' : 'text-slate-400 hover:text-slate-200'
              }`}
              style={isActive ? { color: 'var(--aura-accent, #00e5ff)' } : undefined}
            >
              <div className="relative flex items-center justify-center">
                <Icon
                  className={`w-5 h-5 transition-transform duration-200 ${
                    isActive ? 'scale-110 stroke-[2.25]' : 'stroke-[1.75]'
                  }`}
                />
              </div>
              <span
                className={`text-[11px] tracking-tight mt-1 transition-colors ${
                  isActive ? 'font-semibold text-white' : 'font-normal text-slate-400'
                }`}
              >
                {item.label}
              </span>
              {isActive && (
                <span
                  className="absolute bottom-1 w-1 h-1 rounded-full shadow-sm"
                  style={{
                    backgroundColor: 'var(--aura-accent, #00e5ff)',
                    boxShadow: '0 0 8px var(--aura-accent-glow, rgba(0, 229, 255, 0.6))',
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
