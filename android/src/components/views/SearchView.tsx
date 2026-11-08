import React, { useState, useEffect, useRef } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { apiClient } from '../../services/apiClient';
import { Track, Artist, Album } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { useSearchHistoryStore } from '../../stores/useSearchHistoryStore';
import { recommendationEventsService } from '../../services/recommendationEvents.service';
import {
  Search,
  Disc,
  Users,
  Music,
  Play,
  BadgeCheck,
  Languages,
  ArrowRight,
  TrendingUp,
  X,
  AlertCircle,
  Loader2,
  Clock,
  RefreshCw,
} from 'lucide-react';

const LANGUAGES = ['All', 'Tamil', 'Hindi', 'Telugu', 'English', 'Punjabi', 'Malayalam'] as const;

const POPULAR_SEARCH_CHIPS = [
  'Anirudh Ravichander',
  'A.R. Rahman',
  'Leo Soundtrack',
  'Thalapathy Vijay',
  'Arijit Singh',
  'Jailer',
  'The Weeknd',
];

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export const SearchView: React.FC = () => {
  const searchQuery = useUIStore((state) => state.searchQuery);
  const setSearchQuery = useUIStore((state) => state.setSearchQuery);
  const selectedLanguage = useUIStore((state) => state.selectedLanguage);
  const setSelectedLanguage = useUIStore((state) => state.setSelectedLanguage);
  const openArtistView = useUIStore((state) => state.openArtistView);
  const openAlbumView = useUIStore((state) => state.openAlbumView);
  const playTrack = useAudioStore((state) => state.playTrack);

  const searchHistory = useSearchHistoryStore((state) => state.history);
  const addQuery = useSearchHistoryStore((state) => state.addQuery);
  const removeQuery = useSearchHistoryStore((state) => state.removeQuery);
  const clearHistory = useSearchHistoryStore((state) => state.clearHistory);

  const [activeTab, setActiveTab] = useState<'all' | 'songs' | 'albums' | 'artists'>('all');
  const [onlineTracks, setOnlineTracks] = useState<Track[]>([]);
  const [onlineArtists, setOnlineArtists] = useState<Artist[]>([]);
  const [onlineAlbums, setOnlineAlbums] = useState<Album[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryTrigger, setRetryTrigger] = useState(0);

  const searchSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const query = searchQuery.trim();

  useEffect(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (!query) {
      setOnlineTracks([]);
      setOnlineArtists([]);
      setOnlineAlbums([]);
      setIsSearchingOnline(false);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const currentSeq = ++searchSeqRef.current;
    setIsSearchingOnline(true);
    setSearchError(null);

    const timer = setTimeout(() => {
      apiClient
        .searchOnlineCatalog(query, selectedLanguage, 30, controller.signal)
        .then((res) => {
          if (currentSeq !== searchSeqRef.current) return;
          setOnlineTracks(dedupeById(res.tracks || []));
          setOnlineArtists(dedupeById(res.artists || []));
          setOnlineAlbums(dedupeById(res.albums || []));
          if (res.tracks && res.tracks.length > 0) {
            recommendationEventsService.onSearchQuery(query, 'track');
          }
        })
        .catch((err) => {
          if (err.name === 'AbortError' || currentSeq !== searchSeqRef.current) return;
          console.error('[SearchView] Online catalog search error:', err);
          setSearchError('Could not reach music server. Please check your network connection.');
        })
        .finally(() => {
          if (currentSeq === searchSeqRef.current) {
            setIsSearchingOnline(false);
          }
        });
    }, 280);

    return () => {
      clearTimeout(timer);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [query, selectedLanguage, retryTrigger]);

  const topArtist = onlineArtists[0];
  const topAlbum = onlineAlbums[0];

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-5 animate-in fade-in duration-300">
      {/* Search Header */}
      <div className="flex flex-col gap-3 pt-1">
        <h1 className="text-2xl font-bold text-white tracking-tight">Search</h1>

        {/* Prominent Search Bar */}
        <div className="relative w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                addQuery(searchQuery.trim());
              }
            }}
            placeholder="Songs, artists, albums, soundtracks..."
            className="w-full bg-[#0e0f15] border border-white/10 focus:border-[var(--aura-accent,#00e5ff)]/50 rounded-2xl pl-11 pr-10 py-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-[var(--aura-accent,#00e5ff)]/30 transition-all shadow-xl"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Language Filter Chips */}
        <div className="w-full max-w-full min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
          <Languages className="w-3.5 h-3.5 text-slate-400 mr-1 shrink-0" />
          {LANGUAGES.map((lang) => {
            const isSelected = selectedLanguage === lang;
            return (
              <button
                key={lang}
                onClick={() => setSelectedLanguage(lang)}
                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-95 ${
                  isSelected
                    ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-black shadow-[0_0_12px_rgba(0,229,255,0.35)]'
                    : 'bg-white/[0.05] hover:bg-white/[0.09] text-slate-300 border border-white/[0.06]'
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>
      </div>

      {/* When Search is Empty: Recent Searches & Quick Queries */}
      {!query && (
        <div className="flex flex-col gap-5 pt-2">
          {/* Persistent Search History */}
          {searchHistory.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" /> Recent Searches
                </span>
                <button
                  onClick={() => clearHistory()}
                  className="text-xs text-slate-500 hover:text-rose-400 transition-colors"
                >
                  Clear all
                </button>
              </div>

              <div className="flex flex-col rounded-2xl bg-[#121319] border border-white/[0.08] divide-y divide-white/[0.04] overflow-hidden shadow-md">
                {searchHistory.slice(0, 10).map((item) => (
                  <div
                    key={item}
                    className="flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.04] transition-colors group cursor-pointer"
                    onClick={() => {
                      setSearchQuery(item);
                      addQuery(item);
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0 group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors" />
                      <span className="text-xs text-slate-200 group-hover:text-white truncate font-medium">
                        {item}
                      </span>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeQuery(item);
                      }}
                      className="p-1 text-slate-500 hover:text-white rounded-md transition-colors"
                      title="Remove from history"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Trending Searches */}
          <div className="flex flex-col gap-2.5">
            <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" /> Trending Searches
            </span>
            <div className="flex flex-wrap gap-2">
              {POPULAR_SEARCH_CHIPS.map((chip) => (
                <button
                  key={chip}
                  onClick={() => {
                    setSearchQuery(chip);
                    addQuery(chip);
                  }}
                  className="px-3.5 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-xs font-medium text-slate-300 hover:text-white transition-all active:scale-95"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Category Tabs: All, Songs, Albums, Artists */}
      {query && (
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {(
              [
                { id: 'all', label: 'All', count: undefined },
                { id: 'songs', label: 'Songs', count: onlineTracks.length },
                { id: 'albums', label: 'Albums', count: onlineAlbums.length },
                { id: 'artists', label: 'Artists', count: onlineArtists.length },
              ] as const
            ).map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                    isSelected
                      ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-black shadow-[0_0_12px_rgba(0,229,255,0.3)]'
                      : 'bg-white/[0.05] text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && !isSearchingOnline && (
                    <span className="text-[10px] opacity-70">({tab.count})</span>
                  )}
                </button>
              );
            })}
          </div>

          {isSearchingOnline && (
            <div className="flex items-center gap-1.5 text-xs text-[#00e5ff] font-mono shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span className="text-[11px] hidden sm:inline">Searching...</span>
            </div>
          )}
        </div>
      )}

      {/* Error Message with Retry */}
      {searchError && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span className="truncate">{searchError}</span>
          </div>
          <button
            onClick={() => setRetryTrigger((r) => r + 1)}
            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-[11px] font-semibold transition-all shrink-0 flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {/* Results View: All */}
      {query && activeTab === 'all' && (
        <div className="flex flex-col gap-6">
          {/* Top Artist or Album Spotlight */}
          {/* Top Artist Overview Spotlight (Required Experience A) */}
          {topArtist && (
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#181a24] to-[#0c0d12] border border-white/10 p-5 sm:p-6 shadow-2xl">
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5">
                <div
                  onClick={() => {
                    addQuery(searchQuery.trim() || topArtist.name);
                    openArtistView(topArtist.id);
                  }}
                  className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden shrink-0 bg-[#0c0d12] border-2 border-[var(--aura-accent,#00e5ff)]/40 shadow-[0_0_25px_rgba(0,229,255,0.25)] cursor-pointer group active:scale-95 transition-all"
                >
                  <img src={topArtist.avatar} alt={topArtist.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                </div>

                <div className="flex flex-col items-center sm:items-start text-center sm:text-left flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap justify-center sm:justify-start">
                    <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 text-[var(--aura-accent,#00e5ff)] text-[10px] font-bold uppercase tracking-wider border border-[var(--aura-accent,#00e5ff)]/30">
                      <BadgeCheck className="w-3 h-3 text-[var(--aura-accent,#00e5ff)]" /> Verified Artist
                    </span>
                    <span className="text-xs font-medium text-slate-400">{topArtist.genre || 'Soundtrack'}</span>
                  </div>

                  <h2
                    onClick={() => {
                      addQuery(searchQuery.trim() || topArtist.name);
                      openArtistView(topArtist.id);
                    }}
                    className="text-xl sm:text-2xl font-black text-white mt-1 cursor-pointer hover:text-[var(--aura-accent,#00e5ff)] transition-colors truncate max-w-full"
                  >
                    {topArtist.name}
                  </h2>

                  <p className="text-xs text-slate-400 mt-1 line-clamp-2 max-w-lg">
                    Internationally recognized recording artist with extensive catalogue spanning studio albums, soundtracks, hit singles, and featured appearances.
                  </p>

                  <div className="flex items-center gap-2.5 mt-3 flex-wrap justify-center sm:justify-start">
                    {onlineTracks.length > 0 && (
                      <button
                        onClick={() => {
                          const playTrack = useAudioStore.getState().playTrack;
                          playTrack(onlineTracks[0], onlineTracks);
                        }}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black font-black text-xs shadow-md shadow-[0_0_15px_rgba(0,229,255,0.35)] hover:scale-105 active:scale-95 transition-all"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play Top Songs</span>
                      </button>
                    )}

                    <button
                      onClick={() => {
                        addQuery(searchQuery.trim() || topArtist.name);
                        openArtistView(topArtist.id);
                      }}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white border border-white/10 font-semibold text-xs active:scale-95 transition-all"
                    >
                      <Disc className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" />
                      <span>View Full Discography</span>
                      <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Top Album Spotlight (if no artist or distinct album) */}
          {!topArtist && topAlbum && (
            <div
              onClick={() => {
                addQuery(searchQuery.trim() || topAlbum.title);
                openAlbumView(topAlbum.id, topAlbum);
              }}
              className="p-3.5 rounded-2xl bg-[#121319] hover:bg-[#181a24] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/30 cursor-pointer flex items-center gap-3.5 group active:scale-[0.98] transition-all shadow-md"
            >
              <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-[#0c0d12] border border-white/10 shadow-md">
                <img src={topAlbum.artwork} alt={topAlbum.title} className="w-full h-full object-cover" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-mono uppercase text-[var(--aura-accent,#00e5ff)] font-semibold">Album</span>
                <h3 className="text-sm font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                  {topAlbum.title}
                </h3>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">{topAlbum.artist}</p>
              </div>
            </div>
          )}

          {/* Top Songs Preview */}
          {onlineTracks.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Music className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Top Songs
                </h3>
                {onlineTracks.length > 5 && (
                  <button
                    onClick={() => setActiveTab('songs')}
                    className="text-xs text-[var(--aura-accent,#00e5ff)] font-semibold hover:underline flex items-center gap-0.5"
                  >
                    <span>See all ({onlineTracks.length})</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-1 rounded-2xl bg-[#121319] p-2.5 border border-white/[0.08]">
                {onlineTracks.slice(0, 5).map((track, idx) => (
                  <TrackRow key={track.id} track={track} index={idx} playlistContext={onlineTracks} />
                ))}
              </div>
            </div>
          )}

          {/* Top Albums & Discography Releases Preview (No 4-album ceiling) */}
          {onlineAlbums.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Disc className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Top Albums & Releases
                </h3>
                {topArtist ? (
                  <button
                    onClick={() => openArtistView(topArtist.id)}
                    className="text-xs text-[var(--aura-accent,#00e5ff)] font-semibold hover:underline flex items-center gap-0.5"
                  >
                    <span>View full discography ({onlineAlbums.length}+ releases)</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                ) : (
                  onlineAlbums.length > 4 && (
                    <button
                      onClick={() => setActiveTab('albums')}
                      className="text-xs text-[var(--aura-accent,#00e5ff)] font-semibold hover:underline flex items-center gap-0.5"
                    >
                      <span>See all ({onlineAlbums.length})</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {onlineAlbums.slice(0, 8).map((alb) => (
                  <div
                    key={alb.id}
                    onClick={() => openAlbumView(alb.id, alb)}
                    className="flex flex-col p-2.5 rounded-2xl bg-[#121319] hover:bg-[#181a24] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer group active:scale-[0.98] transition-all shadow-md"
                  >
                    <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12] mb-2 shadow-sm relative">
                      <img src={alb.artwork} alt={alb.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <div className="w-9 h-9 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg shadow-[0_0_12px_rgba(0,229,255,0.4)]">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">{alb.title}</span>
                    <span className="text-[10px] text-slate-400 truncate mt-0.5">{alb.artist}</span>
                    <span className="text-[9px] text-slate-500 mt-0.5">{alb.year || 2024} • {alb.trackCount || 6} tracks</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty State when no results found */}
          {!isSearchingOnline && !topArtist && !topAlbum && onlineTracks.length === 0 && onlineAlbums.length === 0 && (
            <div className="flex flex-col items-center justify-center p-12 text-center rounded-2xl bg-white/[0.02] border border-white/[0.04]">
              <Search className="w-10 h-10 text-slate-500 mb-3 opacity-60" />
              <h4 className="text-sm font-semibold text-white mb-1">No results found for &ldquo;{query}&rdquo;</h4>
              <p className="text-xs text-slate-400 max-w-xs mb-4">
                Try checking the spelling, searching by another artist, or selecting &ldquo;All&rdquo; languages.
              </p>
              <button
                onClick={() => setRetryTrigger((r) => r + 1)}
                className="px-4 py-2 rounded-full bg-[#00e5ff]/10 hover:bg-[#00e5ff]/20 text-[#00e5ff] text-xs font-semibold border border-[#00e5ff]/30 transition-all active:scale-95 flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Search
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab: Songs */}
      {query && activeTab === 'songs' && (
        <div className="flex flex-col gap-1 rounded-2xl bg-white/[0.02] p-2 border border-white/[0.04]">
          {onlineTracks.length > 0 ? (
            onlineTracks.map((track, idx) => (
              <TrackRow key={track.id} track={track} index={idx} playlistContext={onlineTracks} />
            ))
          ) : !isSearchingOnline ? (
            <div className="p-8 text-center text-slate-400 text-xs">No matching tracks found.</div>
          ) : null}
        </div>
      )}

      {/* Tab: Albums */}
      {query && activeTab === 'albums' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {onlineAlbums.map((alb) => (
            <div
              key={alb.id}
              onClick={() => openAlbumView(alb.id, alb)}
              className="flex flex-col p-2.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] cursor-pointer group active:scale-[0.98] transition-all"
            >
              <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#141520] mb-2 shadow-sm">
                <img src={alb.artwork} alt={alb.title} className="w-full h-full object-cover" />
              </div>
              <span className="text-xs font-bold text-white truncate">{alb.title}</span>
              <span className="text-[10px] text-slate-400 truncate mt-0.5">{alb.artist}</span>
            </div>
          ))}
        </div>
      )}

      {/* Tab: Artists */}
      {query && activeTab === 'artists' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {onlineArtists.map((art) => (
            <div
              key={art.id}
              onClick={() => openArtistView(art.id)}
              className="flex flex-col items-center p-3.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] cursor-pointer group active:scale-[0.98] transition-all text-center"
            >
              <div className="w-18 h-18 rounded-full overflow-hidden bg-[#141520] mb-2 shadow-sm border border-white/10">
                <img src={art.avatar} alt={art.name} className="w-full h-full object-cover" />
              </div>
              <span className="text-xs font-bold text-white truncate w-full">{art.name}</span>
              <span className="text-[10px] text-slate-400 truncate mt-0.5">{art.genre || 'Artist'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
