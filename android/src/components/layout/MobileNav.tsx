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
        backgroundColor: 'rgba(7, 7, 10, 0.94)',
        borderColor: 'var(--aura-border, rgba(255, 255, 255, 0.06))',
      }}
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-2xl border-t select-none transition-all"
    >
      <div className="flex items-center justify-around h-14 px-4 max-w-md mx-auto">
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
