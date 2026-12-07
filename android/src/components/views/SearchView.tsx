import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { apiClient } from '../../services/apiClient';
import { Track, Artist, Album, Playlist } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { useSearchHistoryStore } from '../../stores/useSearchHistoryStore';
import { recommendationEventsService } from '../../services/recommendationEvents.service';
import { trackIntelligenceService } from '../../services/trackIntelligence.service';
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
  Flame,
  Sparkles,
  Headphones,
  Compass,
  Radio,
  ChevronRight,
  ListMusic,
} from 'lucide-react';

const LANGUAGES = ['All', 'Tamil', 'Hindi', 'Telugu', 'English', 'Punjabi', 'Malayalam'] as const;

interface BrowseCategory {
  id: string;
  title: string;
  subtitle: string;
  query: string;
  language?: typeof LANGUAGES[number];
  gradient: string;
  icon: React.FC<{ className?: string }>;
}

const BROWSE_CATEGORIES: BrowseCategory[] = [
  {
    id: 'tamil_hits',
    title: 'Tamil Cinema Hits',
    subtitle: 'Kollywood blockbusters & chartbusters',
    query: 'Tamil Hits',
    language: 'Tamil',
    gradient: 'from-emerald-600/80 via-teal-700/60 to-slate-900',
    icon: Flame,
  },
  {
    id: 'bollywood_gold',
    title: 'Bollywood & Hindi Pop',
    subtitle: 'Trending romances & party tracks',
    query: 'Bollywood Hits',
    language: 'Hindi',
    gradient: 'from-rose-600/80 via-pink-700/60 to-slate-900',
    icon: Sparkles,
  },
  {
    id: 'south_beats',
    title: 'Telugu & South Vibes',
    subtitle: 'Mass beats & acoustic melodies',
    query: 'Telugu Hits',
    language: 'Telugu',
    gradient: 'from-violet-600/80 via-purple-700/60 to-slate-900',
    icon: Radio,
  },
  {
    id: 'global_hiphop',
    title: 'Hip-Hop & Drill',
    subtitle: 'Global anthems, heavy bass & bars',
    query: 'Hip Hop',
    language: 'English',
    gradient: 'from-amber-600/80 via-orange-700/60 to-slate-900',
    icon: Headphones,
  },
  {
    id: 'chill_lofi',
    title: 'Chill & Lo-Fi Lounge',
    subtitle: 'Smooth study beats & nocturnal vibes',
    query: 'Lo-Fi Chill',
    language: 'All',
    gradient: 'from-cyan-600/80 via-blue-700/60 to-slate-900',
    icon: Compass,
  },
  {
    id: 'punjabi_energy',
    title: 'Punjabi Wave',
    subtitle: 'High-octane club & bhangra beats',
    query: 'Punjabi Hits',
    language: 'Punjabi',
    gradient: 'from-yellow-600/80 via-amber-700/60 to-slate-900',
    icon: Flame,
  },
  {
    id: 'malayalam_indie',
    title: 'Malayalam & Indie',
    subtitle: 'Soulful melodies & coastal cinema',
    query: 'Malayalam Hits',
    language: 'Malayalam',
    gradient: 'from-teal-600/80 via-emerald-800/60 to-slate-900',
    icon: Music,
  },
  {
    id: 'global_top',
    title: 'Global Top 50',
    subtitle: 'International streaming chart toppers',
    query: 'Top Hits',
    language: 'English',
    gradient: 'from-indigo-600/80 via-blue-800/60 to-slate-900',
    icon: Disc,
  },
];

// ⚡ Real-Time Global Lossless Radar Data (Top 10 Live Master Streams)
export interface LosslessRadarItem {
  id: string;
  rank: number;
  title: string;
  artist: string;
  album: string;
  artwork: string;
  streamUrl?: string;
  duration: number;
  badge: '24-bit Hi-Res' | 'Lossless FLAC' | 'Dolby Atmos' | 'Master Audio';
  category: string;
  growth: string;
  year: number;
}

const TRENDING_LOSSLESS_RADAR: LosslessRadarItem[] = [
  {
    id: 'radar-1',
    rank: 1,
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    album: 'After Hours',
    artwork: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300',
    duration: 200,
    badge: '24-bit Hi-Res',
    category: '💎 Global #1',
    growth: '+248% today',
    year: 2020,
  },
  {
    id: 'radar-2',
    rank: 2,
    title: 'Die With A Smile',
    artist: 'Lady Gaga, Bruno Mars',
    album: 'Die With A Smile - Single',
    artwork: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300',
    duration: 251,
    badge: 'Dolby Atmos',
    category: '🔥 Viral Hit',
    growth: '+215% today',
    year: 2024,
  },
  {
    id: 'radar-3',
    rank: 3,
    title: 'Espresso',
    artist: 'Sabrina Carpenter',
    album: "Short n' Sweet",
    artwork: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=300',
    duration: 175,
    badge: '24-bit Hi-Res',
    category: '✨ Pop Anthem',
    growth: '+192% today',
    year: 2024,
  },
  {
    id: 'radar-4',
    rank: 4,
    title: 'Birds of a Feather',
    artist: 'Billie Eilish',
    album: 'HIT ME HARD AND SOFT',
    artwork: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=300',
    duration: 196,
    badge: 'Lossless FLAC',
    category: '🌟 Chart Leader',
    growth: '+178% today',
    year: 2024,
  },
  {
    id: 'radar-5',
    rank: 5,
    title: 'Kesariya',
    artist: 'Pritam, Arijit Singh',
    album: 'Brahmastra',
    artwork: 'https://images.unsplash.com/photo-1465847899084-d164df4dedc6?w=300',
    duration: 268,
    badge: 'Dolby Atmos',
    category: '✨ Romantic Gold',
    growth: '+155% today',
    year: 2022,
  },
  {
    id: 'radar-6',
    rank: 6,
    title: 'Starboy',
    artist: 'The Weeknd, Daft Punk',
    album: 'Starboy',
    artwork: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=300',
    duration: 230,
    badge: 'Master Audio',
    category: '💎 Audiophile Pick',
    growth: '+142% today',
    year: 2016,
  },
  {
    id: 'radar-7',
    rank: 7,
    title: 'As It Was',
    artist: 'Harry Styles',
    album: "Harry's House",
    artwork: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?w=300',
    duration: 167,
    badge: '24-bit Hi-Res',
    category: '⚡ Global Gold',
    growth: '+125% today',
    year: 2022,
  },
  {
    id: 'radar-8',
    rank: 8,
    title: 'Levitating',
    artist: 'Dua Lipa',
    album: 'Future Nostalgia',
    artwork: 'https://images.unsplash.com/photo-1498038432885-c6f3f1b912ee?w=300',
    duration: 203,
    badge: 'Dolby Atmos',
    category: '🔥 Dance Club',
    growth: '+110% today',
    year: 2020,
  },
  {
    id: 'radar-9',
    rank: 9,
    title: 'Sunflower',
    artist: 'Post Malone, Swae Lee',
    album: 'Spider-Man: Into the Spider-Verse',
    artwork: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=300',
    duration: 158,
    badge: 'Lossless FLAC',
    category: '🎬 Blockbuster OST',
    growth: '+95% today',
    year: 2018,
  },
  {
    id: 'radar-10',
    rank: 10,
    title: 'Stay',
    artist: 'The Kid LAROI, Justin Bieber',
    album: 'F*CK LOVE 3+: OVER YOU',
    artwork: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300',
    duration: 141,
    badge: 'Master Audio',
    category: '⚡ Viral Pop',
    growth: '+88% today',
    year: 2021,
  },
];

const POPULAR_SEARCH_CHIPS = [
  { rank: 1, label: "Today's Top Hits", tag: 'Global' },
  { rank: 2, label: 'Viral 50 Global', tag: 'Trending' },
  { rank: 3, label: 'Cinematic Soundtracks', tag: 'OST' },
  { rank: 4, label: 'Acoustic Chill', tag: 'Melody' },
  { rank: 5, label: 'Hip-Hop Essentials', tag: 'Popular' },
  { rank: 6, label: 'Lo-Fi Midnight Beats', tag: 'Chill' },
  { rank: 7, label: 'Billboard Hot 100', tag: 'Charts' },
  { rank: 8, label: 'Electronic & Dance', tag: 'EDM' },
  { rank: 9, label: 'Soul & R&B Classics', tag: 'Vibe' },
  { rank: 10, label: 'Indie Discoveries', tag: 'New' },
];

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

const isComposerArtist = (artist: Artist): boolean => {
  const genreLower = (artist.genre || '').toLowerCase();
  const nameLower = (artist.name || '').toLowerCase();
  return (
    genreLower.includes('soundtrack') ||
    genreLower.includes('score') ||
    genreLower.includes('composer') ||
    nameLower.includes('anirudh') ||
    nameLower.includes('rahman') ||
    nameLower.includes('pritam') ||
    nameLower.includes('zimmer') ||
    nameLower.includes('harris') ||
    nameLower.includes('santhosh') ||
    nameLower.includes('yuvan') ||
    nameLower.includes('thaman') ||
    nameLower.includes('dsp') ||
    nameLower.includes('devi sri prasad') ||
    nameLower.includes('sai abhyankar') ||
    nameLower.includes('abhyankar') ||
    nameLower.includes('g.v. prakash') ||
    nameLower.includes('gv prakash') ||
    nameLower.includes('morricone') ||
    nameLower.includes('williams')
  );
};

export interface DisplayPlaylist extends Playlist {
  tracks?: Track[];
}

export type SearchTab = 'all' | 'songs' | 'albums' | 'artists' | 'playlists';

export const SearchView: React.FC = () => {
  const searchQuery = useUIStore((state) => state.searchQuery);
  const setSearchQuery = useUIStore((state) => state.setSearchQuery);
  const selectedLanguage = useUIStore((state) => state.selectedLanguage);
  const setSelectedLanguage = useUIStore((state) => state.setSelectedLanguage);
  const openArtistView = useUIStore((state) => state.openArtistView);
  const openAlbumView = useUIStore((state) => state.openAlbumView);
  const openPlaylistView = useUIStore((state) => state.openPlaylistView);
  const setActiveView = useUIStore((state) => state.setActiveView);
  const playTrack = useAudioStore((state) => state.playTrack);
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);

  const libraryPlaylists = useLibraryStore((state) => state.playlists);
  const searchHistory = useSearchHistoryStore((state) => state.history);
  const addQuery = useSearchHistoryStore((state) => state.addQuery);
  const removeQuery = useSearchHistoryStore((state) => state.removeQuery);
  const clearHistory = useSearchHistoryStore((state) => state.clearHistory);

  const [activeTab, setActiveTab] = useState<SearchTab>('all');
  const [onlineTracks, setOnlineTracks] = useState<Track[]>([]);
  const [onlineArtists, setOnlineArtists] = useState<Artist[]>([]);
  const [onlineAlbums, setOnlineAlbums] = useState<Album[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryTrigger, setRetryTrigger] = useState(0);

  const searchSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const query = searchQuery.trim();

  // Curated themed soundtrack mixes matching the active query (only when real tracks exist)
  const curatedMixes: DisplayPlaylist[] = useMemo(() => {
    if (!query || onlineTracks.length === 0) return [];
    const cleanQ = query.trim();
    const primaryTracks = onlineTracks.slice(0, 12);
    const secondaryTracks =
      onlineTracks.length > 6
        ? [...onlineTracks.slice(3, 15)]
        : [...onlineTracks].reverse().slice(0, 10);
    return [
      {
        id: `curated-mix-1-${cleanQ}`,
        title: `${cleanQ} • Official Soundtrack & Score`,
        description: `Complete tracks, soundtracks, and themes for "${cleanQ}".`,
        tracks: primaryTracks,
        trackIds: primaryTracks.map((t) => t.id),
        coverUrl:
          onlineAlbums[0]?.artwork ||
          primaryTracks[0]?.artwork ||
          'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300',
        createdAt: new Date().toISOString(),
        isCustom: false,
      },
      {
        id: `curated-mix-2-${cleanQ}`,
        title: `${cleanQ} • Essential Hits & Singles`,
        description: `Top streamed hits and collaborations matching "${cleanQ}".`,
        tracks: secondaryTracks,
        trackIds: secondaryTracks.map((t) => t.id),
        coverUrl:
          onlineArtists[0]?.avatar ||
          secondaryTracks[0]?.artwork ||
          'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=300',
        createdAt: new Date().toISOString(),
        isCustom: false,
      },
    ];
  }, [query, onlineTracks, onlineAlbums, onlineArtists]);

  // Matching user playlists from library
  const matchingUserPlaylists: DisplayPlaylist[] = useMemo(() => {
    if (!query) return [];
    const qLower = query.toLowerCase();
    return libraryPlaylists.filter(
      (p) =>
        p.title.toLowerCase().includes(qLower) ||
        (p.description && p.description.toLowerCase().includes(qLower))
    );
  }, [query, libraryPlaylists]);

  const allDisplayPlaylists: DisplayPlaylist[] = useMemo(() => {
    return [...matchingUserPlaylists, ...curatedMixes];
  }, [matchingUserPlaylists, curatedMixes]);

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

  const topArtist = useMemo(() => {
    if (!onlineArtists || onlineArtists.length === 0) return null;
    if (!query) return onlineArtists[0] || null;

    const normQ = query.toLowerCase().replace(/[^a-z0-9]/g, '');
    const canonicalName = trackIntelligenceService.resolveArtistAlias(query);
    const normCanonical = canonicalName.toLowerCase().replace(/[^a-z0-9]/g, '');

    // 1. Exact match with canonical alias or query with numeric verified ID
    const exactNumeric = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return (aNorm === normCanonical || aNorm === normQ) && a.id && /_\d{3,}__/.test(a.id);
    });
    if (exactNumeric) return exactNumeric;

    // 2. Exact match with canonical alias or query
    const exact = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return aNorm === normCanonical || aNorm === normQ;
    });
    if (exact) return exact;

    // 2. Starts with canonical or query
    const startsWith = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return aNorm.startsWith(normCanonical) || aNorm.startsWith(normQ);
    });
    if (startsWith) return startsWith;

    // 3. Query starts with artist name
    const queryStartsWith = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return aNorm.length >= 4 && (normQ.startsWith(aNorm) || normCanonical.startsWith(aNorm));
    });
    if (queryStartsWith) return queryStartsWith;

    // 4. Contains query or canonical
    const contains = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return (aNorm.includes(normQ) || aNorm.includes(normCanonical)) && aNorm.length >= normQ.length;
    });
    if (contains) return contains;

    return onlineArtists[0] || null;
  }, [onlineArtists, query]);

  const topAlbum = onlineAlbums[0];
  const topSong = onlineTracks[0];

  // Decide intelligently whether Top Result should spotlight Artist, Album, or Song
  const topResultKind: 'artist' | 'album' | 'song' = useMemo(() => {
    const normQ = query.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!normQ) return topArtist ? 'artist' : topAlbum ? 'album' : 'song';

    const normA = (topArtist?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const canonicalName = trackIntelligenceService.resolveArtistAlias(query);
    const normCanonical = canonicalName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normAlb = (topAlbum?.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const normSong = (topSong?.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    const artistExactOrPrefix =
      !!topArtist &&
      (normA === normCanonical ||
        normA === normQ ||
        normA.startsWith(normCanonical) ||
        normA.startsWith(normQ) ||
        (normA.length >= 4 && (normQ.startsWith(normA) || normCanonical.startsWith(normA))));

    if (artistExactOrPrefix) return 'artist';

    const albumStrongMatch =
      !!topAlbum && (normAlb === normQ || normAlb.startsWith(normQ) || normAlb.includes(normQ));
    const songExactMatch = !!topSong && (normSong === normQ || normSong.startsWith(normQ));

    if (albumStrongMatch && !songExactMatch) return 'album';
    if (songExactMatch) return 'song';
    if (topAlbum && normAlb.length > 0 && !topArtist) return 'album';
    if (topSong) return 'song';
    return topArtist ? 'artist' : 'album';
  }, [topArtist, topAlbum, topSong, query]);

  const handleSelectCategory = (cat: BrowseCategory) => {
    if (cat.language) {
      setSelectedLanguage(cat.language);
    }
    setSearchQuery(cat.query);
    addQuery(cat.query);
  };

  const handlePlayRadarItem = async (item: LosslessRadarItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const lookupQuery = `${item.title} ${item.artist}`;
    setSearchQuery(item.title);
    addQuery(item.title);
    try {
      const res = await apiClient.searchOnlineCatalog(lookupQuery, undefined, 10);
      if (res.tracks && res.tracks.length > 0) {
        playTrack(res.tracks[0], res.tracks);
        recommendationEventsService.onPlayStarted(res.tracks[0], 'search_suggestions');
      }
    } catch {}
  };

  const handlePlayPlaylist = (playlist: DisplayPlaylist, e: React.MouseEvent) => {
    e.stopPropagation();
    if (playlist.tracks && playlist.tracks.length > 0) {
      playTrack(playlist.tracks[0], playlist.tracks);
      recommendationEventsService.onPlayStarted(playlist.tracks[0], 'search_suggestions');
    } else {
      openPlaylistView(playlist.id, playlist);
    }
  };

  const TABS = [
    { id: 'all', label: 'Top Results', icon: Sparkles, count: undefined },
    { id: 'songs', label: 'Songs', icon: Music, count: onlineTracks.length },
    { id: 'albums', label: 'Albums & OSTs', icon: Disc, count: onlineAlbums.length },
    { id: 'artists', label: 'Artists & Composers', icon: Users, count: onlineArtists.length },
    { id: 'playlists', label: 'Playlists & Mixes', icon: ListMusic, count: allDisplayPlaylists.length },
  ] as const;

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-28 animate-in fade-in duration-300">
      {/* ── Apple Music-Style Large Title & Frosted Glass Search Bar ── */}
      <div className="flex flex-col gap-3.5 pt-1">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-black text-white tracking-tight">Search</h1>
          {query && (
            <button
              onClick={() => setSearchQuery('')}
              className="text-xs font-semibold text-[var(--aura-accent,#00e5ff)] hover:underline active:scale-95 transition-all"
            >
              Cancel
            </button>
          )}
        </div>

        {/* Native-feel Search Input */}
        <div className="relative w-full group">
          <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-[var(--aura-accent,#00e5ff)]/20 to-purple-500/10 opacity-0 group-focus-within:opacity-100 transition-opacity blur-md -z-10 pointer-events-none" />
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 group-focus-within:text-[var(--aura-accent,#00e5ff)] transition-colors pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            enterKeyHint="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                addQuery(searchQuery.trim());
                setRetryTrigger((r) => r + 1);
                searchInputRef.current?.blur();
              }
            }}
            placeholder="Songs, albums, artists, composers..."
            className="w-full bg-[#13151e]/95 backdrop-blur-xl border border-white/[0.1] focus:border-[var(--aura-accent,#00e5ff)]/60 rounded-2xl pl-11 pr-11 py-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[var(--aura-accent,#00e5ff)]/25 transition-all shadow-lg"
          />
          {searchQuery && (
            <button
              onClick={() => {
                setSearchQuery('');
                searchInputRef.current?.focus();
              }}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white flex items-center justify-center transition-all active:scale-90"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Language Filter Chips */}
        <div className="w-full max-w-full min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
          <Languages className="w-3.5 h-3.5 text-zinc-400 mr-1 shrink-0" />
          {LANGUAGES.map((lang) => {
            const isSelected = selectedLanguage === lang;
            return (
              <button
                key={lang}
                onClick={() => setSelectedLanguage(lang)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-95 ${
                  isSelected
                    ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-black shadow-[0_0_12px_rgba(0,229,255,0.35)]'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border border-white/[0.06]'
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Empty State: Quick Recent Searches, Live Radar, Trending & Genre Cards ── */}
      {!query && (
        <div className="flex flex-col gap-6 pt-1">
          {/* ⚡ Quick Recent Searches right at top for 1-tap resume */}
          {searchHistory.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" /> Recent Searches
                </span>
                <button
                  onClick={() => clearHistory()}
                  className="text-xs text-zinc-500 hover:text-rose-400 transition-colors font-medium"
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {searchHistory.slice(0, 6).map((item) => (
                  <div
                    key={item}
                    onClick={() => {
                      setSearchQuery(item);
                      addQuery(item);
                    }}
                    className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200 cursor-pointer active:scale-95 transition-all"
                  >
                    <Clock className="w-3 h-3 text-zinc-500 shrink-0" />
                    <span className="max-w-[160px] truncate font-medium">{item}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeQuery(item);
                      }}
                      className="p-0.5 text-zinc-500 hover:text-white rounded-full"
                      title="Remove"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ⚡ 1. REAL-TIME GLOBAL LOSSLESS RADAR (Feature 4) */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="relative flex items-center justify-center w-3 h-3">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  Live Radar • 24-bit Lossless Trending
                </span>
              </div>
              <span className="text-[10px] text-zinc-500 font-medium">Real-time Global Top 10</span>
            </div>

            <div className="w-full max-w-full min-w-0 flex items-stretch gap-3.5 overflow-x-auto pb-2 -mx-3.5 px-3.5 sm:-mx-6 sm:px-6 scrollbar-none aura-horizontal-carousel">
              {TRENDING_LOSSLESS_RADAR.map((item) => {
                const isItemPlaying = isPlaying && currentTrack?.title === item.title;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSearchQuery(item.title);
                      addQuery(item.title);
                    }}
                    className="w-[185px] sm:w-[200px] flex-shrink-0 group flex flex-col justify-between p-3 rounded-2xl bg-gradient-to-br from-[#161824] via-[#10121a] to-[#0c0d12] border border-white/[0.08] hover:border-[var(--aura-accent,#00e5ff)]/40 shadow-lg hover:shadow-2xl transition-all duration-300 cursor-pointer active:scale-[0.98]"
                  >
                    <div>
                      {/* Top Rank + Category Tag */}
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className={`text-xs font-black px-2 py-0.5 rounded-md ${
                            item.rank === 1
                              ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                              : item.rank === 2
                              ? 'bg-slate-300/20 text-slate-200 border border-slate-300/40'
                              : item.rank === 3
                              ? 'bg-amber-600/20 text-amber-500 border border-amber-600/40'
                              : 'bg-white/10 text-zinc-400 border border-white/10'
                          }`}
                        >
                          #{item.rank}
                        </span>
                        <span className="text-[9px] font-bold text-zinc-400 uppercase tracking-wider truncate max-w-[100px]">
                          {item.category}
                        </span>
                      </div>

                      {/* Artwork with Play Action Overlay */}
                      <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12] mb-2.5 shadow-md border border-white/5">
                        <img
                          src={item.artwork}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity backdrop-blur-[1px]">
                          <button
                            onClick={(e) => handlePlayRadarItem(item, e)}
                            className="w-10 h-10 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg shadow-[var(--aura-accent-glow,rgba(0,229,255,0.4))] transform group-hover:scale-105 transition-transform"
                            title="Play Now in Lossless"
                          >
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </button>
                        </div>
                        {isItemPlaying && (
                          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-emerald-500 text-black text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-md">
                            <span className="w-1.5 h-1.5 rounded-full bg-black animate-pulse" />
                            Live
                          </div>
                        )}
                      </div>

                      {/* Title & Artist */}
                      <h4 className="text-xs font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                        {item.title}
                      </h4>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">{item.artist}</p>
                    </div>

                    {/* Lossless Spec Pill + Surge Metric */}
                    <div className="mt-2.5 pt-2 border-t border-white/[0.06] flex items-center justify-between">
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[var(--aura-accent,#00e5ff)]/15 text-[var(--aura-accent,#00e5ff)] border border-[var(--aura-accent,#00e5ff)]/25">
                        {item.badge}
                      </span>
                      <span className="text-[9px] font-semibold text-emerald-400 flex items-center gap-0.5">
                        <TrendingUp className="w-2.5 h-2.5" />
                        {item.growth}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ⚡ 2. TRENDING SEARCH CHIPS WITH RANKS (Feature 4) */}
          <div className="flex flex-col gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-400" /> Trending Right Now Across AURA
            </span>
            <div className="flex flex-wrap gap-2">
              {POPULAR_SEARCH_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  onClick={() => {
                    setSearchQuery(chip.label);
                    addQuery(chip.label);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-[var(--aura-accent,#00e5ff)]/30 text-xs font-medium text-zinc-200 hover:text-white transition-all active:scale-95 shadow-sm group"
                >
                  <span className="text-[10px] font-mono font-bold text-zinc-500 group-hover:text-[var(--aura-accent,#00e5ff)]">
                    #{chip.rank}
                  </span>
                  <span>{chip.label}</span>
                  {chip.tag && (
                    <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-white/5 text-zinc-400">
                      {chip.tag}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* ⚡ 3. BROWSE CATEGORIES (Apple Music 2-Column Vibrant Tile Grid) */}
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-[var(--aura-accent,#00e5ff)]" /> Browse Categories & Genres
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {BROWSE_CATEGORIES.map((cat) => {
                const IconComponent = cat.icon;
                return (
                  <div
                    key={cat.id}
                    onClick={() => handleSelectCategory(cat)}
                    className={`relative overflow-hidden rounded-2xl p-4 bg-gradient-to-br ${cat.gradient} border border-white/10 hover:border-white/25 cursor-pointer shadow-lg hover:shadow-2xl transition-all duration-300 group active:scale-[0.98] min-h-[105px] flex flex-col justify-between`}
                  >
                    {/* Background Graphic Watermark */}
                    <IconComponent className="absolute -right-3 -bottom-3 w-20 h-20 text-white/10 group-hover:scale-115 group-hover:rotate-6 transition-all duration-500 pointer-events-none" />

                    <div className="relative z-10 flex flex-col gap-1 min-w-0 pr-6">
                      <span className="text-sm font-black text-white tracking-tight drop-shadow-sm leading-snug">
                        {cat.title}
                      </span>
                      <span className="text-[10px] text-white/70 line-clamp-1 font-medium">
                        {cat.subtitle}
                      </span>
                    </div>

                    <div className="relative z-10 flex items-center gap-1 text-[11px] font-bold text-white/90 group-hover:text-white transition-colors mt-2">
                      <span>Explore</span>
                      <ChevronRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── ⚡ MULTI-SOURCE SEGMENTED RESULT TABS (Feature 3) ── */}
      {query && (
        <div className="sticky top-0 z-20 -mx-3.5 px-3.5 sm:-mx-6 sm:px-6 py-2.5 backdrop-blur-xl bg-[#0a0b0e]/90 border-b border-white/[0.08] shadow-lg flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none aura-horizontal-carousel">
            {TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              const IconComponent = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as SearchTab)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-95 ${
                    isSelected
                      ? 'bg-[var(--aura-accent,#00e5ff)] text-black font-black shadow-[0_0_14px_rgba(0,229,255,0.4)]'
                      : 'bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white border border-white/[0.05]'
                  }`}
                >
                  <IconComponent className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && !isSearchingOnline && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        isSelected ? 'bg-black/20 text-black font-black' : 'bg-white/10 text-zinc-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {isSearchingOnline && (
            <div className="flex items-center gap-1.5 text-xs text-[var(--aura-accent,#00e5ff)] font-mono shrink-0">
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

      {/* ── ⚡ TAB 1: "all" — TOP RESULTS STRUCTURED SPOTLIGHT ── */}
      {query && activeTab === 'all' && (
        <div className="flex flex-col gap-6">
          {/* Active Language Bias Indicator */}
          {selectedLanguage !== 'All' && (
            <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs">
              <span className="text-zinc-300">
                Prioritizing <strong className="text-white">{selectedLanguage}</strong> tracks
              </span>
              <button
                onClick={() => setSelectedLanguage('All')}
                className="text-[var(--aura-accent,#00e5ff)] font-semibold hover:underline"
              >
                Show All Languages
              </button>
            </div>
          )}

          {/* Shimmer Skeleton while initial search results load */}
          {isSearchingOnline &&
            onlineTracks.length === 0 &&
            onlineAlbums.length === 0 &&
            onlineArtists.length === 0 && (
              <div className="flex flex-col gap-3">
                <div className="h-24 rounded-3xl bg-white/[0.04] border border-white/[0.06] animate-pulse" />
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-14 rounded-2xl bg-white/[0.03] border border-white/[0.05] animate-pulse"
                  />
                ))}
              </div>
            )}

          {/* Top Result Card Spotlight */}
          {topResultKind === 'artist' && topArtist ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Top Result</span>
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#161824] via-[#10121a] to-[#0c0d12] border border-white/10 p-5 shadow-2xl group">
                <div className="flex items-center gap-4">
                  {/* Artist Avatar */}
                  <div
                    onClick={() => {
                      addQuery(searchQuery.trim() || topArtist.name);
                      openArtistView(topArtist.id);
                    }}
                    className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden shrink-0 bg-[#0c0d12] border-2 border-[var(--aura-accent,#00e5ff)]/40 shadow-[0_0_20px_rgba(0,229,255,0.25)] cursor-pointer group-hover:scale-102 transition-transform duration-300"
                  >
                    <img src={topArtist.avatar} alt={topArtist.name} className="w-full h-full object-cover" />
                  </div>

                  <div className="flex flex-col flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 text-[var(--aura-accent,#00e5ff)] text-[10px] font-bold uppercase tracking-wider border border-[var(--aura-accent,#00e5ff)]/30">
                        <BadgeCheck className="w-3 h-3 text-[var(--aura-accent,#00e5ff)]" />
                        {isComposerArtist(topArtist) ? 'Composer & Music Director' : 'Artist'}
                      </span>
                      {topArtist.genre && (
                        <span className="text-[11px] text-zinc-400 font-medium truncate">{topArtist.genre}</span>
                      )}
                    </div>

                    <h2
                      onClick={() => {
                        addQuery(searchQuery.trim() || topArtist.name);
                        openArtistView(topArtist.id);
                      }}
                      className="text-xl sm:text-2xl font-black text-white mt-1 cursor-pointer hover:text-[var(--aura-accent,#00e5ff)] transition-colors truncate"
                    >
                      {topArtist.name}
                    </h2>

                    <p className="text-xs text-zinc-400 mt-0.5">
                      {topArtist.monthlyListeners && topArtist.monthlyListeners > 1000
                        ? `${topArtist.monthlyListeners >= 1000000 ? (topArtist.monthlyListeners / 1000000).toFixed(1) + 'M' : Math.round(topArtist.monthlyListeners / 1000) + 'K'} monthly listeners`
                        : 'Verified Artist'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      {onlineTracks.length > 0 && (
                        <button
                          onClick={() => {
                            playTrack(onlineTracks[0], onlineTracks);
                          }}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black font-black text-xs shadow-md shadow-[0_0_12px_rgba(0,229,255,0.3)] hover:scale-105 active:scale-95 transition-all"
                        >
                          <Play className="w-3 h-3 fill-current ml-0.5" />
                          <span>Play</span>
                        </button>
                      )}
                      <button
                        onClick={() => {
                          addQuery(searchQuery.trim() || topArtist.name);
                          openArtistView(topArtist.id);
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/10 font-semibold text-xs active:scale-95 transition-all"
                      >
                        <span>View Discography</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : topResultKind === 'album' && topAlbum ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Top Result</span>
              <div
                onClick={() => openAlbumView(topAlbum.id, topAlbum)}
                className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#161824] via-[#10121a] to-[#0c0d12] border border-white/10 p-4 shadow-2xl flex items-center justify-between gap-3 cursor-pointer group active:scale-[0.99] transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden shrink-0 bg-[#0c0d12] shadow-md border border-white/10">
                    <img
                      src={topAlbum.artwork}
                      alt={topAlbum.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--aura-accent,#00e5ff)]">
                      Album • {topAlbum.year || 2024}
                    </span>
                    <h3 className="text-base sm:text-lg font-extrabold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                      {topAlbum.title}
                    </h3>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {topAlbum.artist} {topAlbum.trackCount ? `• ${topAlbum.trackCount} tracks` : ''}
                    </p>
                  </div>
                </div>
                <span className="px-3 py-2 rounded-full bg-white/[0.08] border border-white/10 text-xs font-semibold text-white shrink-0 flex items-center gap-1 group-hover:bg-[var(--aura-accent,#00e5ff)] group-hover:text-black transition-all">
                  <span>Open</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          ) : topSong ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Top Result</span>
              <div
                onClick={() => playTrack(topSong, onlineTracks)}
                className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#161824] via-[#10121a] to-[#0c0d12] border border-white/10 p-4 shadow-xl flex items-center justify-between cursor-pointer group active:scale-[0.99] transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 bg-[#0c0d12] shadow-md relative">
                    <img
                      src={topSong.artwork}
                      alt={topSong.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <Play className="w-5 h-5 text-white fill-current" />
                    </div>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--aura-accent,#00e5ff)]">
                      Song
                    </span>
                    <h3 className="text-base font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                      {topSong.title}
                    </h3>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">{topSong.artist}</p>
                  </div>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    playTrack(topSong, onlineTracks);
                  }}
                  className="w-11 h-11 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shrink-0 shadow-lg shadow-[0_0_15px_rgba(0,229,255,0.4)] hover:scale-105 active:scale-95 transition-all ml-3"
                  title="Play"
                >
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </button>
              </div>
            </div>
          ) : null}

          {/* Songs Section (Top 5) */}
          {onlineTracks.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Music className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Songs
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

              <div className="flex flex-col rounded-2xl bg-[#121319]/90 border border-white/[0.06] overflow-hidden p-1.5 shadow-md">
                {onlineTracks.slice(0, 5).map((track, idx) => (
                  <TrackRow key={track.id} track={track} index={idx} playlistContext={onlineTracks} />
                ))}
              </div>
            </div>
          )}

          {/* Artists Horizontal Carousel */}
          {onlineArtists.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Artists & Composers
                </h3>
                {onlineArtists.length > 4 && (
                  <button
                    onClick={() => setActiveTab('artists')}
                    className="text-xs text-[var(--aura-accent,#00e5ff)] font-semibold hover:underline flex items-center gap-0.5"
                  >
                    <span>See all ({onlineArtists.length})</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="w-full max-w-full min-w-0 flex items-center gap-3.5 overflow-x-auto pb-2 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
                {onlineArtists.slice(0, 8).map((art) => (
                  <div
                    key={art.id}
                    onClick={() => {
                      addQuery(searchQuery.trim() || art.name);
                      openArtistView(art.id);
                    }}
                    className="flex flex-col items-center gap-2 shrink-0 cursor-pointer group active:scale-95 transition-all text-center w-24"
                  >
                    <div className="w-20 h-20 rounded-full overflow-hidden bg-[#0c0d12] border-2 border-white/10 group-hover:border-[var(--aura-accent,#00e5ff)]/50 shadow-md group-hover:shadow-[0_0_15px_rgba(0,229,255,0.2)] transition-all">
                      <img
                        src={art.avatar}
                        alt={art.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <span className="text-xs font-semibold text-zinc-200 group-hover:text-white truncate w-full">
                      {art.name}
                    </span>
                    <span className="text-[10px] text-zinc-500 truncate w-full -mt-1">
                      {isComposerArtist(art) ? 'Composer' : art.genre || 'Artist'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Albums & Soundtracks Grid */}
          {onlineAlbums.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Disc className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Albums & Soundtracks
                </h3>
                {onlineAlbums.length > 4 && (
                  <button
                    onClick={() => setActiveTab('albums')}
                    className="text-xs text-[var(--aura-accent,#00e5ff)] font-semibold hover:underline flex items-center gap-0.5"
                  >
                    <span>See all ({onlineAlbums.length})</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {onlineAlbums.slice(0, 4).map((alb) => (
                  <div
                    key={alb.id}
                    onClick={() => openAlbumView(alb.id, alb)}
                    className="flex flex-col p-2.5 rounded-2xl bg-[#121319]/80 hover:bg-[#181a24] border border-white/[0.06] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer group active:scale-[0.98] transition-all shadow-md"
                  >
                    <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12] mb-2 shadow-sm relative">
                      <img
                        src={alb.artwork}
                        alt={alb.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <div className="w-9 h-9 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg shadow-[0_0_12px_rgba(0,229,255,0.4)]">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                      {alb.title}
                    </span>
                    <span className="text-[10px] text-zinc-400 truncate mt-0.5">{alb.artist}</span>
                    <span className="text-[9px] text-zinc-500 mt-0.5 font-medium">
                      {alb.year || 2024} • {alb.trackCount || 6} tracks
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Playlists & Soundtracks Mixes */}
          {allDisplayPlaylists.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ListMusic className="w-4 h-4 text-[var(--aura-accent,#00e5ff)]" /> Playlists & Soundtracks
                </h3>
                {allDisplayPlaylists.length > 2 && (
                  <button
                    onClick={() => setActiveTab('playlists')}
                    className="text-xs text-[var(--aura-accent,#00e5ff)] font-semibold hover:underline flex items-center gap-0.5"
                  >
                    <span>See all ({allDisplayPlaylists.length})</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {allDisplayPlaylists.slice(0, 2).map((pl) => (
                  <div
                    key={pl.id}
                    onClick={() => openPlaylistView(pl.id, pl)}
                    className="flex items-center justify-between p-3 rounded-2xl bg-[#121319]/80 hover:bg-[#181a24] border border-white/[0.06] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer group active:scale-[0.98] transition-all shadow-md"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-[#0c0d12] shadow-sm relative">
                        <img
                          src={
                            pl.coverUrl ||
                            'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300'
                          }
                          alt={pl.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                        </div>
                      </div>
                      <div className="flex flex-col min-w-0">
                        <h4 className="text-xs font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                          {pl.title}
                        </h4>
                        <p className="text-[10px] text-zinc-400 line-clamp-1 mt-0.5">
                          {pl.description || 'Curated Sound Mix'}
                        </p>
                        <span className="text-[9px] text-zinc-500 mt-0.5">
                          {pl.trackIds?.length || pl.tracks?.length || 8} tracks
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={(e) => handlePlayPlaylist(pl, e)}
                      className="w-9 h-9 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 hover:bg-[var(--aura-accent,#00e5ff)] text-[var(--aura-accent,#00e5ff)] hover:text-black flex items-center justify-center shrink-0 border border-[var(--aura-accent,#00e5ff)]/30 transition-all ml-2"
                      title="Play Playlist"
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty State when no results found */}
          {!isSearchingOnline &&
            !topArtist &&
            !topAlbum &&
            onlineTracks.length === 0 &&
            onlineAlbums.length === 0 && (
              <div className="flex flex-col items-center justify-center p-12 text-center rounded-2xl bg-white/[0.02] border border-white/[0.04]">
                <Search className="w-10 h-10 text-zinc-500 mb-3 opacity-60" />
                <h4 className="text-sm font-semibold text-white mb-1">
                  No results found for &ldquo;{query}&rdquo;
                </h4>
                <p className="text-xs text-zinc-400 max-w-xs mb-4">
                  Try checking the spelling, searching by another artist or soundtrack, or selecting &ldquo;All&rdquo;
                  languages.
                </p>
                <button
                  onClick={() => setRetryTrigger((r) => r + 1)}
                  className="px-4 py-2 rounded-full bg-[var(--aura-accent,#00e5ff)]/10 hover:bg-[var(--aura-accent,#00e5ff)]/20 text-[var(--aura-accent,#00e5ff)] text-xs font-semibold border border-[var(--aura-accent,#00e5ff)]/30 transition-all active:scale-95 flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry Search
                </button>
              </div>
            )}
        </div>
      )}

      {/* ── ⚡ TAB 2: "songs" — ALL MATCHING TRACKS ── */}
      {query && activeTab === 'songs' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
            <span>{onlineTracks.length} tracks matching &ldquo;{query}&rdquo;</span>
            <span className="text-[10px] uppercase font-bold text-[var(--aura-accent,#00e5ff)]">Lossless Audio</span>
          </div>
          <div className="flex flex-col gap-1 rounded-2xl bg-[#121319]/80 p-2 border border-white/[0.06] shadow-md">
            {onlineTracks.length > 0 ? (
              onlineTracks.map((track, idx) => (
                <TrackRow key={track.id} track={track} index={idx} playlistContext={onlineTracks} />
              ))
            ) : !isSearchingOnline ? (
              <div className="p-8 text-center text-zinc-400 text-xs">No matching tracks found.</div>
            ) : null}
          </div>
        </div>
      )}

      {/* ── ⚡ TAB 3: "albums" — ALL MATCHING ALBUMS & SOUNDTRACKS ── */}
      {query && activeTab === 'albums' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
            <span>{onlineAlbums.length} albums & soundtracks matching &ldquo;{query}&rdquo;</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {onlineAlbums.length > 0 ? (
              onlineAlbums.map((alb) => (
                <div
                  key={alb.id}
                  onClick={() => openAlbumView(alb.id, alb)}
                  className="flex flex-col p-2.5 rounded-2xl bg-[#121319]/80 hover:bg-[#181a24] border border-white/[0.06] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer group active:scale-[0.98] transition-all shadow-md"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#0c0d12] mb-2 shadow-sm relative">
                    <img
                      src={alb.artwork}
                      alt={alb.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <div className="w-9 h-9 rounded-full bg-[var(--aura-accent,#00e5ff)] text-black flex items-center justify-center shadow-lg shadow-[0_0_12px_rgba(0,229,255,0.4)]">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                    {alb.title}
                  </span>
                  <span className="text-[10px] text-zinc-400 truncate mt-0.5">{alb.artist}</span>
                  <span className="text-[9px] text-zinc-500 mt-0.5 font-medium">
                    {alb.year || 2024} • {alb.trackCount || 6} tracks
                  </span>
                </div>
              ))
            ) : !isSearchingOnline ? (
              <div className="col-span-full p-8 text-center text-zinc-400 text-xs">No matching albums found.</div>
            ) : null}
          </div>
        </div>
      )}

      {/* ── ⚡ TAB 4: "artists" — ARTISTS & COMPOSERS ── */}
      {query && activeTab === 'artists' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
            <span>{onlineArtists.length} artists & music directors</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            {onlineArtists.length > 0 ? (
              onlineArtists.map((art) => {
                const isComposer = isComposerArtist(art);
                return (
                  <div
                    key={art.id}
                    onClick={() => {
                      addQuery(searchQuery.trim() || art.name);
                      openArtistView(art.id);
                    }}
                    className="flex flex-col items-center p-4 rounded-2xl bg-[#121319]/80 hover:bg-[#181a24] border border-white/[0.06] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer group active:scale-[0.98] transition-all text-center shadow-md"
                  >
                    <div className="w-20 h-20 rounded-full overflow-hidden bg-[#0c0d12] mb-2.5 shadow-md border-2 border-white/10 group-hover:border-[var(--aura-accent,#00e5ff)]/50 group-hover:shadow-[0_0_15px_rgba(0,229,255,0.2)] transition-all">
                      <img
                        src={art.avatar}
                        alt={art.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <span className="text-xs font-bold text-white truncate w-full group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                      {art.name}
                    </span>
                    <span
                      className={`text-[9px] font-bold px-2 py-0.5 rounded-full mt-1 ${
                        isComposer
                          ? 'bg-[var(--aura-accent,#00e5ff)]/15 text-[var(--aura-accent,#00e5ff)] border border-[var(--aura-accent,#00e5ff)]/25'
                          : 'bg-white/5 text-zinc-400'
                      }`}
                    >
                      {isComposer ? 'Composer & Director' : art.genre || 'Artist'}
                    </span>
                    <span className="text-[9px] text-zinc-500 mt-1">
                      {art.monthlyListeners && art.monthlyListeners > 1000
                        ? `${art.monthlyListeners >= 1000000 ? (art.monthlyListeners / 1000000).toFixed(1) + 'M' : Math.round(art.monthlyListeners / 1000) + 'K'} listeners`
                        : 'Verified'}
                    </span>
                  </div>
                );
              })
            ) : !isSearchingOnline ? (
              <div className="col-span-full p-8 text-center text-zinc-400 text-xs">No matching artists found.</div>
            ) : null}
          </div>
        </div>
      )}

      {/* ── ⚡ TAB 5: "playlists" — PLAYLISTS & SOUNDTRACK MIXES ── */}
      {query && activeTab === 'playlists' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
            <span>{allDisplayPlaylists.length} playlists and soundtracks</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {allDisplayPlaylists.length > 0 ? (
              allDisplayPlaylists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() => openPlaylistView(pl.id, pl)}
                  className="flex items-center justify-between p-3.5 rounded-2xl bg-[#121319]/80 hover:bg-[#181a24] border border-white/[0.06] hover:border-[var(--aura-accent,#00e5ff)]/35 cursor-pointer group active:scale-[0.98] transition-all shadow-md"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-[#0c0d12] shadow-sm relative">
                      <img
                        src={
                          pl.coverUrl ||
                          'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300'
                        }
                        alt={pl.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                      </div>
                    </div>
                    <div className="flex flex-col min-w-0">
                      <h4 className="text-xs font-bold text-white truncate group-hover:text-[var(--aura-accent,#00e5ff)] transition-colors">
                        {pl.title}
                      </h4>
                      <p className="text-[10px] text-zinc-400 line-clamp-1 mt-0.5">
                        {pl.description || 'Curated Sound Mix'}
                      </p>
                      <span className="text-[9px] text-zinc-500 mt-0.5 font-medium">
                        {pl.trackIds?.length || pl.tracks?.length || 8} tracks • Lossless
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={(e) => handlePlayPlaylist(pl, e)}
                    className="w-9 h-9 rounded-full bg-[var(--aura-accent,#00e5ff)]/15 hover:bg-[var(--aura-accent,#00e5ff)] text-[var(--aura-accent,#00e5ff)] hover:text-black flex items-center justify-center shrink-0 border border-[var(--aura-accent,#00e5ff)]/30 transition-all ml-2"
                    title="Play Playlist"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
              ))
            ) : !isSearchingOnline ? (
              <div className="col-span-full p-8 text-center text-zinc-400 text-xs">No matching playlists found.</div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
