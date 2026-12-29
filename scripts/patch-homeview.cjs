const fs = require('fs');

const homePath = 'C:/Users/benos/Desktop/AURA-Mobile/src/components/views/HomeView.tsx';
let home = fs.readFileSync(homePath, 'utf8');

// 1. Add listeningRecommendations state and effect
const stateTarget = 'const [isRefreshing, setIsRefreshing] = useState(false);';
const stateCode = `const [isRefreshing, setIsRefreshing] = useState(false);
  const [listeningRecommendations, setListeningRecommendations] = useState<Track[]>([]);
  const [isLoadingListeningRecs, setIsLoadingListeningRecs] = useState(false);

  useEffect(() => {
    if (!currentTrack) {
      setListeningRecommendations([]);
      return;
    }
    let isCancelled = false;
    setIsLoadingListeningRecs(true);
    apiClient
      .getSimilarTracks(currentTrack.id, 8, currentTrack)
      .then((recs) => {
        if (!isCancelled) {
          setListeningRecommendations(recs);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!isCancelled) setIsLoadingListeningRecs(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [currentTrack?.id]);`;

if (home.includes(stateTarget) && !home.includes('listeningRecommendations')) {
  home = home.replace(stateTarget, stateCode);
}

// 2. Add Recommended Section JSX right after Top Greeting Bar
const sectionTarget = `{/* Section 1: Recently Played (if available) */}`;
const sectionCode = `{/* Recommended Section Based on What We Are Listening To */}
      {currentTrack && listeningRecommendations.length > 0 && (
        <section className="flex flex-col gap-3 p-4 rounded-3xl bg-gradient-to-r from-[var(--aura-accent-glow,rgba(0,229,255,0.12))] via-purple-500/5 to-transparent border border-[var(--aura-accent,#00e5ff)]/20 shadow-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
                style={{
                  backgroundColor: 'rgba(var(--aura-accent-rgb, 0, 229, 255), 0.2)',
                  color: 'var(--aura-accent, #00e5ff)',
                }}
              >
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="flex flex-col min-w-0">
                <h2 className="text-sm font-bold text-white tracking-tight flex items-center gap-1.5">
                  <span>Recommended For You</span>
                </h2>
                <span className="text-[11px] text-slate-300 truncate">
                  Based on &ldquo;{currentTrack.title}&rdquo; &bull; {currentTrack.artist}
                </span>
              </div>
            </div>

            <button
              onClick={() => {
                useAudioStore.getState().setFullPlayerTab('recommended');
                useUIStore.getState().setFullscreenPlayerOpen(true);
              }}
              className="text-xs font-semibold text-[var(--aura-accent,#00e5ff)] hover:underline flex items-center gap-0.5 shrink-0"
            >
              <span>Explore</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1 -mx-2 px-2 scrollbar-none">
            {listeningRecommendations.map((track) => (
              <div
                key={track.id}
                onClick={() => playTrack(track, listeningRecommendations)}
                className="w-32 sm:w-36 flex flex-col shrink-0 cursor-pointer group active:scale-95 transition-transform"
              >
                <div className="relative aspect-square rounded-2xl overflow-hidden bg-[#141520] border border-white/[0.08] shadow-md mb-2">
                  <TrackArtwork
                    artworkUrl={track.artwork}
                    title={track.title}
                    artist={track.artist}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg transition-all opacity-0 group-hover:opacity-100 group-hover:scale-100 scale-90">
                    <Play className="w-3.5 h-3.5 fill-current translate-x-0.5 stroke-[2]" />
                  </div>
                </div>
                <span className="text-xs font-semibold text-white truncate">{track.title}</span>
                <span className="text-[11px] text-slate-400 truncate mt-0.5">{track.artist}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 1: Recently Played (if available) */}`;

if (home.includes(sectionTarget) && !home.includes('Recommended Section Based on What We Are Listening To')) {
  home = home.replace(sectionTarget, sectionCode);
}

fs.writeFileSync(homePath, home, 'utf8');
console.log('Successfully updated HomeView.tsx with Recommended based on what we are listening to');
