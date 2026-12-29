import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { apiClient } from '../../services/apiClient';
import { Track, Artist, Album, Playlist } from '../../types/audio';
import { TrackRow } from '../common/TrackRow';
import { useSearchHistoryStore } from '../../stores/useSearchHistoryStore';
import { rankAndFilterAlbums, rankAndFilterTracks } from '../../utils/searchRanking';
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
  ArrowUpLeft,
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
  ChevronLeft,
  ListMusic,
  Heart,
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
    title: 'Tamil Cinema',
    subtitle: 'Kollywood OST & hits',
    query: 'Tamil Hits',
    language: 'Tamil',
    gradient: 'from-emerald-700/90 via-teal-800/80 to-[#0e1a18]',
    icon: Flame,
  },
  {
    id: 'bollywood_gold',
    title: 'Bollywood & Hindi',
    subtitle: 'Chartbusters & romance',
    query: 'Bollywood Hits',
    language: 'Hindi',
    gradient: 'from-rose-700/90 via-pink-800/80 to-[#1a0d14]',
    icon: Sparkles,
  },
  {
    id: 'south_beats',
    title: 'Telugu & South',
    subtitle: 'Mass beats & melodies',
    query: 'Telugu Hits',
    language: 'Telugu',
    gradient: 'from-violet-700/90 via-purple-800/80 to-[#140e1e]',
    icon: Radio,
  },
  {
    id: 'global_hiphop',
    title: 'Hip-Hop & Drill',
    subtitle: 'Heavy bass & bars',
    query: 'Hip Hop',
    language: 'English',
    gradient: 'from-amber-700/90 via-orange-800/80 to-[#1c130a]',
    icon: Headphones,
  },
  {
    id: 'chill_lofi',
    title: 'Chill & Lo-Fi',
    subtitle: 'Nocturnal study beats',
    query: 'Lo-Fi Chill',
    language: 'All',
    gradient: 'from-sky-700/90 via-blue-800/80 to-[#0c1420]',
    icon: Compass,
  },
  {
    id: 'punjabi_energy',
    title: 'Punjabi Wave',
    subtitle: 'Club & bhangra energy',
    query: 'Punjabi Hits',
    language: 'Punjabi',
    gradient: 'from-yellow-700/90 via-amber-800/80 to-[#1c1609]',
    icon: Flame,
  },
  {
    id: 'malayalam_indie',
    title: 'Malayalam & Indie',
    subtitle: 'Acoustic & coastal OST',
    query: 'Malayalam Hits',
    language: 'Malayalam',
    gradient: 'from-teal-700/90 via-emerald-800/80 to-[#0b1915]',
    icon: Music,
  },
  {
    id: 'global_top',
    title: 'Global Charts',
    subtitle: 'International top 50',
    query: 'Top Hits',
    language: 'English',
    gradient: 'from-indigo-700/90 via-slate-800/80 to-[#0d101c]',
    icon: Disc,
  },
];

export interface LosslessRadarItem {
  id: string;
  rank: number;
  title: string;
  artist: string;
  album: string;
  artwork: string;
  streamUrl?: string;
  duration: number;
  badge:
    | '320 kbps AAC'
    | '160 kbps AAC'
    | 'Adaptive Auto'
    | '90 kbps AAC'
    | '24-bit Hi-Res'
    | 'Lossless FLAC'
    | 'Dolby Atmos'
    | 'Master Audio';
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
    badge: '320 kbps AAC',
    category: 'Global #1',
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
    badge: '320 kbps AAC',
    category: 'Viral Hit',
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
    badge: '320 kbps AAC',
    category: 'Pop Anthem',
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
    badge: '320 kbps AAC',
    category: 'Chart Leader',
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
    badge: '320 kbps AAC',
    category: 'Romantic Gold',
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
    badge: '320 kbps AAC',
    category: 'Audiophile Pick',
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
    badge: '320 kbps AAC',
    category: 'Global Gold',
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
    badge: '320 kbps AAC',
    category: 'Dance Club',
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
    badge: '320 kbps AAC',
    category: 'Blockbuster OST',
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
    badge: '320 kbps AAC',
    category: 'Viral Pop',
    growth: '+88% today',
    year: 2021,
  },
];

const POPULAR_SEARCH_CHIPS = [
  'Anirudh Ravichander',
  'Jailer 2',
  'Arijit Singh',
  'A.R. Rahman',
  'The Weeknd',
  'Tamil Soundtracks',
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

/** Highlight matching prefix/substring cleanly inside predictive query rows. */
const HighlightedQueryText: React.FC<{ text: string; query: string }> = ({ text, query }) => {
  const q = query.trim();
  if (!q) return <span>{text}</span>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <span>{text}</span>;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + q.length);
  const after = text.slice(idx + q.length);
  return (
    <span>
      <span className="text-zinc-400 font-normal">{before}</span>
      <span className="text-zinc-300 font-medium">{match}</span>
      <span className="text-white font-semibold">{after}</span>
    </span>
  );
};

export interface DisplayPlaylist extends Playlist {
  tracks?: Track[];
}

export type SearchTab = 'all' | 'songs' | 'albums' | 'artists' | 'playlists';

interface LiveSuggestionsState {
  queries: string[];
  songs: Track[];
  albums: Album[];
  artists: Artist[];
}

export const SearchView: React.FC = () => {
  const searchQuery = useUIStore((state) => state.searchQuery);
  const setSearchQuery = useUIStore((state) => state.setSearchQuery);
  const selectedLanguage = useUIStore((state) => state.selectedLanguage);
  const setSelectedLanguage = useUIStore((state) => state.setSelectedLanguage);
  const openArtistView = useUIStore((state) => state.openArtistView);
  const openAlbumView = useUIStore((state) => state.openAlbumView);
  const openPlaylistView = useUIStore((state) => state.openPlaylistView);
  const playTrack = useAudioStore((state) => state.playTrack);
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isPlaying = useAudioStore((state) => state.isPlaying);

  const libraryPlaylists = useLibraryStore((state) => state.playlists);
  const likedTracks = useLibraryStore((state) => state.likedTracks);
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

  // Predictive Typeahead State
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [isSuggestLoading, setIsSuggestLoading] = useState(false);
  const [showAllCharts, setShowAllCharts] = useState(false);
  const [suggestions, setSuggestions] = useState<LiveSuggestionsState>({
    queries: [],
    songs: [],
    albums: [],
    artists: [],
  });

  const searchSeqRef = useRef(0);
  const suggestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const query = searchQuery.trim();

  // Instant 0ms local matches (Recent History + Liked Songs) while typing
  const matchingRecentQueries = useMemo(() => {
    if (!query) return searchHistory.slice(0, 6);
    const qLower = query.toLowerCase();
    return searchHistory.filter((item) => item.toLowerCase().includes(qLower)).slice(0, 4);
  }, [query, searchHistory]);

  const matchingLikedTracks = useMemo(() => {
    if (!query || likedTracks.length === 0) return [];
    const qLower = query.toLowerCase();
    return likedTracks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(qLower) ||
          t.artist.toLowerCase().includes(qLower) ||
          (t.album && t.album.toLowerCase().includes(qLower))
      )
      .slice(0, 3);
  }, [query, likedTracks]);

  // Curated themed soundtrack mixes matching the active query (only when real tracks exist)
  const curatedMixes: DisplayPlaylist[] = useMemo(() => {
    if (!query || onlineTracks.length === 0) return [];
    const cleanQ = query.trim();
    const primaryTracks = onlineTracks.slice(0, 14);
    const secondaryTracks =
      onlineTracks.length > 6
        ? [...onlineTracks.slice(3, 16)]
        : [...onlineTracks].reverse().slice(0, 10);
    return [
      {
        id: `curated-mix-1-${cleanQ}`,
        title: `${cleanQ} • Complete Soundtrack`,
        description: `All tracks, OST singles & themes matching "${cleanQ}"`,
        tracks: primaryTracks,
        trackIds: primaryTracks.map((t) => t.id),
        coverUrl: onlineAlbums[0]?.artwork || primaryTracks[0]?.artwork || '',
        createdAt: new Date().toISOString(),
        isCustom: false,
      },
      {
        id: `curated-mix-2-${cleanQ}`,
        title: `${cleanQ} • Essential Mix`,
        description: `Top streamed hits & collaborations for "${cleanQ}"`,
        tracks: secondaryTracks,
        trackIds: secondaryTracks.map((t) => t.id),
        coverUrl: onlineArtists[0]?.avatar || secondaryTracks[0]?.artwork || '',
        createdAt: new Date().toISOString(),
        isCustom: false,
      },
    ];
  }, [query, onlineTracks, onlineAlbums, onlineArtists]);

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

  // Fast 120ms Live Predictive Typeahead Suggestions Effect
  useEffect(() => {
    if (suggestAbortRef.current) {
      suggestAbortRef.current.abort();
      suggestAbortRef.current = null;
    }

    if (!query || !isSuggesting) {
      setIsSuggestLoading(false);
      if (!query) {
        setSuggestions({ queries: [], songs: [], albums: [], artists: [] });
      }
      return;
    }

    const controller = new AbortController();
    suggestAbortRef.current = controller;
    const seq = ++suggestSeqRef.current;
    setIsSuggestLoading(true);

    const timer = setTimeout(() => {
      apiClient
        .getSearchSuggestions(query, controller.signal)
        .then((res) => {
          if (seq !== suggestSeqRef.current) return;
          setSuggestions({
            queries: res.queries || [],
            songs: rankAndFilterTracks(res.songs || [], query),
            albums: rankAndFilterAlbums(res.albums || [], query),
            artists: res.artists || [],
          });
        })
        .catch(() => {})
        .finally(() => {
          if (seq === suggestSeqRef.current) {
            setIsSuggestLoading(false);
          }
        });
    }, 120);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, isSuggesting]);

  // Full Catalog Search Effect (pre-warms results smoothly even while typing)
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
        .searchOnlineCatalog(query, selectedLanguage, 45, controller.signal)
        .then((res) => {
          if (currentSeq !== searchSeqRef.current) return;
          setOnlineTracks(rankAndFilterTracks(dedupeById(res.tracks || []), query));
          setOnlineArtists(dedupeById(res.artists || []));
          setOnlineAlbums(rankAndFilterAlbums(dedupeById(res.albums || []), query));
          if (res.tracks && res.tracks.length > 0) {
            recommendationEventsService.onSearchQuery(query, 'track');
          }
        })
        .catch((err) => {
          if (err.name === 'AbortError' || currentSeq !== searchSeqRef.current) return;
          console.error('[SearchView] Online catalog search error:', err);
          setSearchError('Could not reach music catalog. Check your network and retry.');
        })
        .finally(() => {
          if (currentSeq === searchSeqRef.current) {
            setIsSearchingOnline(false);
          }
        });
    }, 320);

    return () => {
      clearTimeout(timer);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [query, selectedLanguage, retryTrigger]);

  const commitSearch = (targetQuery: string) => {
    const clean = targetQuery.trim();
    if (!clean) return;
    setSearchQuery(clean);
    setIsSuggesting(false);
    setActiveTab('all');
    addQuery(clean);
    searchInputRef.current?.blur();
  };

  const topArtist = useMemo(() => {
    if (!onlineArtists || onlineArtists.length === 0) return null;
    if (!query) return onlineArtists[0] || null;

    const normQ = query.toLowerCase().replace(/[^a-z0-9]/g, '');
    const canonicalName = trackIntelligenceService.resolveArtistAlias(query);
    const normCanonical = canonicalName.toLowerCase().replace(/[^a-z0-9]/g, '');

    const exactNumeric = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return (aNorm === normCanonical || aNorm === normQ) && a.id && /_\d{3,}__/.test(a.id);
    });
    if (exactNumeric) return exactNumeric;

    const exact = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return aNorm === normCanonical || aNorm === normQ;
    });
    if (exact) return exact;

    const startsWith = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return aNorm.startsWith(normCanonical) || aNorm.startsWith(normQ);
    });
    if (startsWith) return startsWith;

    const queryStartsWith = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return aNorm.length >= 4 && (normQ.startsWith(aNorm) || normCanonical.startsWith(aNorm));
    });
    if (queryStartsWith) return queryStartsWith;

    const contains = onlineArtists.find((a) => {
      const aNorm = a.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return (aNorm.includes(normQ) || aNorm.includes(normCanonical)) && aNorm.length >= normQ.length;
    });
    if (contains) return contains;

    return onlineArtists[0] || null;
  }, [onlineArtists, query]);

  const topAlbum = onlineAlbums[0];
  const topSong = onlineTracks[0];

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
    commitSearch(cat.query);
  };

  const handlePlayRadarItem = async (item: LosslessRadarItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const lookupQuery = `${item.title} ${item.artist}`;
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

  // Unique predicted text completion chips / rows combining history + live autocomplete
  const predictedQueryLines = useMemo(() => {
    if (!query) return [];
    const seen = new Set<string>();
    const combined: Array<{ text: string; fromHistory: boolean }> = [];

    for (const h of matchingRecentQueries) {
      const key = h.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push({ text: h, fromHistory: true });
      }
    }
    for (const q of suggestions.queries) {
      const key = q.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push({ text: q, fromHistory: false });
      }
    }
    return combined.slice(0, 5);
  }, [query, matchingRecentQueries, suggestions.queries]);

  const TABS = [
    { id: 'all', label: 'All' },
    { id: 'songs', label: 'Songs' },
    { id: 'albums', label: 'Albums' },
    { id: 'artists', label: 'Artists' },
    { id: 'playlists', label: 'Playlists' },
  ] as const;

  const showPredictiveOverlay = query.length > 0 && isSuggesting;
  const showResultsView = query.length > 0 && !isSuggesting;

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-5 pb-28 animate-in fade-in duration-300">
      {/* ── Sticky Obsidian Search Header (Spotify / Apple Music Style) ── */}
      <div className="sticky top-0 z-30 -mx-3.5 px-3.5 sm:-mx-6 sm:px-6 pt-2 pb-2.5 bg-[#07070a]/95 backdrop-blur-xl border-b border-white/[0.05] flex flex-col gap-2.5">
        {!query && !isSuggesting && (
          <div className="flex items-center justify-between pt-1">
            <h1 className="text-[28px] font-extrabold text-white tracking-tight leading-none">
              Search
            </h1>
          </div>
        )}

        {/* Input Row */}
        <div className="flex items-center gap-2.5 w-full">
          {(query || isSuggesting) && (
            <button
              type="button"
              onClick={() => {
                if (isSuggesting && onlineTracks.length > 0) {
                  setIsSuggesting(false);
                  searchInputRef.current?.blur();
                } else {
                  setSearchQuery('');
                  setIsSuggesting(false);
                  searchInputRef.current?.blur();
                }
              }}
              className="w-9 h-9 rounded-full bg-[#16161c] hover:bg-[#1f1f27] border border-white/[0.06] flex items-center justify-center text-zinc-200 shrink-0 active:scale-90 transition-all"
              title="Back"
            >
              <ChevronLeft className="w-4.5 h-4.5" />
            </button>
          )}

          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              enterKeyHint="search"
              value={searchQuery}
              onFocus={() => {
                if (searchQuery.trim().length > 0) {
                  setIsSuggesting(true);
                }
              }}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                setIsSuggesting(val.trim().length > 0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  commitSearch(searchQuery);
                  setRetryTrigger((r) => r + 1);
                } else if (e.key === 'Escape') {
                  setIsSuggesting(false);
                  searchInputRef.current?.blur();
                }
              }}
              placeholder="What do you want to listen to?"
              className="w-full bg-[#16161c] focus:bg-[#1b1b22] border border-white/[0.08] focus:border-white/25 rounded-xl pl-10 pr-10 py-3 text-[14px] text-white placeholder-zinc-400 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setIsSuggesting(false);
                  searchInputRef.current?.focus();
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white flex items-center justify-center transition-all active:scale-90"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {query && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setIsSuggesting(false);
                searchInputRef.current?.blur();
              }}
              className="text-xs font-semibold text-zinc-300 hover:text-white px-1 shrink-0 active:scale-95 transition-all"
            >
              Cancel
            </button>
          )}
        </div>

        {/* Segmented Result Tabs + Language Filter (Visible on Results Screen) */}
        {showResultsView && (
          <div className="flex flex-col gap-2">
            <div className="w-full max-w-full min-w-0 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none aura-horizontal-carousel py-0.5">
                {TABS.map((tab) => {
                  const isSelected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as SearchTab)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-95 ${
                        isSelected
                          ? 'bg-white text-black'
                          : 'bg-[#16161c] hover:bg-[#1f1f27] text-zinc-300 border border-white/[0.06]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {isSearchingOnline && (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-400 shrink-0" />
              )}
            </div>

            {/* Compact Language Scope Bar */}
            <div className="w-full max-w-full min-w-0 flex items-center gap-1.5 overflow-x-auto scrollbar-none aura-horizontal-carousel">
              <Languages className="w-3.5 h-3.5 text-zinc-500 mr-0.5 shrink-0" />
              {LANGUAGES.map((lang) => {
                const isSelected = selectedLanguage === lang;
                return (
                  <button
                    key={lang}
                    onClick={() => setSelectedLanguage(lang)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all active:scale-95 ${
                      isSelected
                        ? 'bg-[#f4c2c2] text-black font-semibold'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── ⚡ MODE 1: LIVE PREDICTIVE TYPEAHEAD SUGGESTIONS (While Typing) ── */}
      {showPredictiveOverlay && (
        <div className="flex flex-col gap-3 animate-in fade-in duration-150">
          {/* Predicted Text Completions & History */}
          {predictedQueryLines.length > 0 && (
            <div className="flex flex-col">
              {predictedQueryLines.map((item) => (
                <div
                  key={item.text}
                  className="flex items-center justify-between gap-2 py-2.5 px-1.5 rounded-xl hover:bg-white/[0.04] transition-colors cursor-pointer group"
                  onClick={() => commitSearch(item.text)}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-8 h-8 rounded-full bg-white/[0.05] flex items-center justify-center shrink-0 text-zinc-400">
                      {item.fromHistory ? (
                        <Clock className="w-4 h-4" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                    </div>
                    <div className="text-[14px] truncate">
                      <HighlightedQueryText text={item.text} query={query} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSearchQuery(item.text);
                      searchInputRef.current?.focus();
                    }}
                    className="p-1.5 text-zinc-500 hover:text-white rounded-lg shrink-0"
                    title="Fill search bar"
                  >
                    <ArrowUpLeft className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Direct Local Liked Matches (Instant 0ms) */}
          {matchingLikedTracks.length > 0 && (
            <div className="flex flex-col gap-1 pt-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 px-1.5">
                In Your Liked Songs
              </span>
              {matchingLikedTracks.map((t) => (
                <div
                  key={`liked_${t.id}`}
                  onClick={() => {
                    playTrack(t, likedTracks);
                    addQuery(t.title);
                  }}
                  className="flex items-center justify-between gap-3 py-2 px-1.5 rounded-xl hover:bg-white/[0.05] cursor-pointer active:scale-[0.99] transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#16161c] shrink-0">
                      {t.artwork ? (
                        <img src={t.artwork} alt={t.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Music className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[14px] font-semibold text-white truncate">{t.title}</span>
                      <span className="text-xs text-zinc-400 truncate flex items-center gap-1">
                        <Heart className="w-3 h-3 text-[#f4c2c2] fill-[#f4c2c2] shrink-0" />
                        Liked · {t.artist}
                      </span>
                    </div>
                  </div>
                  <Play className="w-4 h-4 text-zinc-300 shrink-0 mr-1" />
                </div>
              ))}
            </div>
          )}

          {/* Instant Entity Quick-Jumps (Artists, Albums & Songs from Live Autocomplete) */}
          {(suggestions.artists.length > 0 ||
            suggestions.albums.length > 0 ||
            suggestions.songs.length > 0) && (
            <div className="flex flex-col gap-1 pt-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 px-1.5 flex items-center justify-between">
                <span>Top Matches</span>
                {isSuggestLoading && <Loader2 className="w-3 h-3 animate-spin" />}
              </span>

              {/* Instant Artists */}
              {suggestions.artists.slice(0, 2).map((art) => (
                <div
                  key={`sug_art_${art.id}`}
                  onClick={() => {
                    addQuery(art.name);
                    setIsSuggesting(false);
                    openArtistView(art.id);
                  }}
                  className="flex items-center justify-between gap-3 py-2 px-1.5 rounded-xl hover:bg-white/[0.05] cursor-pointer active:scale-[0.99] transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full overflow-hidden bg-[#16161c] shrink-0">
                      {art.avatar ? (
                        <img src={art.avatar} alt={art.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Users className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[14px] font-semibold text-white truncate flex items-center gap-1">
                        {art.name}
                        {art.verified && <BadgeCheck className="w-3.5 h-3.5 text-[#f4c2c2] shrink-0" />}
                      </span>
                      <span className="text-xs text-zinc-400">Artist</span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                </div>
              ))}

              {/* Instant Albums */}
              {suggestions.albums.slice(0, 3).map((alb) => (
                <div
                  key={`sug_alb_${alb.id}`}
                  onClick={() => {
                    addQuery(alb.title);
                    setIsSuggesting(false);
                    openAlbumView(alb.id, alb);
                  }}
                  className="flex items-center justify-between gap-3 py-2 px-1.5 rounded-xl hover:bg-white/[0.05] cursor-pointer active:scale-[0.99] transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#16161c] shrink-0">
                      {alb.artwork ? (
                        <img src={alb.artwork} alt={alb.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Disc className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[14px] font-semibold text-white truncate">{alb.title}</span>
                      <span className="text-xs text-zinc-400 truncate">
                        Album · {alb.artist} {alb.year ? `· ${alb.year}` : ''}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                </div>
              ))}

              {/* Instant Songs */}
              {suggestions.songs.slice(0, 4).map((song) => (
                <div
                  key={`sug_song_${song.id}`}
                  onClick={() => {
                    playTrack(song, suggestions.songs);
                    addQuery(song.title);
                    recommendationEventsService.onPlayStarted(song, 'search_suggestions');
                  }}
                  className="flex items-center justify-between gap-3 py-2 px-1.5 rounded-xl hover:bg-white/[0.05] cursor-pointer active:scale-[0.99] transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#16161c] shrink-0">
                      {song.artwork ? (
                        <img src={song.artwork} alt={song.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Music className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[14px] font-semibold text-white truncate">{song.title}</span>
                      <span className="text-xs text-zinc-400 truncate">Song · {song.artist}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      playTrack(song, suggestions.songs);
                      addQuery(song.title);
                    }}
                    className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white text-white hover:text-black flex items-center justify-center shrink-0 transition-all"
                    title="Play"
                  >
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Full Results Action Button */}
          <button
            type="button"
            onClick={() => commitSearch(query)}
            className="mt-2 w-full py-3.5 px-4 rounded-xl bg-white text-black font-bold text-sm flex items-center justify-center gap-2 hover:bg-zinc-200 active:scale-[0.99] transition-all"
          >
            <Search className="w-4 h-4" />
            <span className="truncate">See all results for &ldquo;{query}&rdquo;</span>
          </button>
        </div>
      )}

      {/* ── ⚡ MODE 2: IDLE BROWSE & DISCOVERY HUB (Empty Query) ── */}
      {!query && (
        <div className="flex flex-col gap-6 pt-0.5">
          {/* Quick Popular Chips */}
          <div className="w-full max-w-full min-w-0 flex items-center gap-2 overflow-x-auto scrollbar-none aura-horizontal-carousel -mx-3.5 px-3.5">
            {POPULAR_SEARCH_CHIPS.map((label) => (
              <button
                key={label}
                onClick={() => commitSearch(label)}
                className="px-3.5 py-2 rounded-full bg-[#15151a] hover:bg-[#1d1d24] border border-white/[0.06] text-xs font-medium text-zinc-200 whitespace-nowrap active:scale-95 transition-all shrink-0"
              >
                {label}
              </button>
            ))}
          </div>

          {/* Recent Searches List */}
          {searchHistory.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-white tracking-tight">Recent searches</h2>
                <button
                  onClick={() => clearHistory()}
                  className="text-xs font-medium text-zinc-400 hover:text-white transition-colors"
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-col">
                {searchHistory.slice(0, 5).map((item) => (
                  <div
                    key={item}
                    onClick={() => commitSearch(item)}
                    className="flex items-center justify-between py-2.5 px-1 rounded-xl hover:bg-white/[0.04] cursor-pointer active:scale-[0.99] transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[#15151a] border border-white/[0.06] flex items-center justify-center text-zinc-400 shrink-0">
                        <Clock className="w-4 h-4" />
                      </div>
                      <span className="text-[14px] font-medium text-zinc-100 truncate">{item}</span>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeQuery(item);
                      }}
                      className="p-2 text-zinc-500 hover:text-white shrink-0"
                      title="Remove"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Trending Charts (Compact Editorial List) */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-white tracking-tight">Trending right now</h2>
              <button
                onClick={() => setShowAllCharts((v) => !v)}
                className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
              >
                {showAllCharts ? 'Show less' : 'See all'}
              </button>
            </div>
            <div className="flex flex-col">
              {(showAllCharts ? TRENDING_LOSSLESS_RADAR : TRENDING_LOSSLESS_RADAR.slice(0, 5)).map(
                (item) => {
                  const isItemPlaying = isPlaying && currentTrack?.title === item.title;
                  return (
                    <div
                      key={item.id}
                      onClick={() => handlePlayRadarItem(item)}
                      className="flex items-center justify-between gap-3 py-2 px-1 rounded-xl hover:bg-white/[0.04] cursor-pointer group active:scale-[0.99] transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-5 text-center text-xs font-bold text-zinc-500 tabular-nums shrink-0">
                          {item.rank}
                        </span>
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#15151a] shrink-0 relative">
                          <img
                            src={item.artwork}
                            alt={item.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span
                            className={`text-[14px] font-semibold truncate ${
                              isItemPlaying ? 'text-[#f4c2c2]' : 'text-white'
                            }`}
                          >
                            {item.title}
                          </span>
                          <span className="text-xs text-zinc-400 truncate">
                            {item.artist} · {item.category}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={(e) => handlePlayRadarItem(item, e)}
                        className="w-8 h-8 rounded-full bg-white/[0.06] group-hover:bg-white text-zinc-300 group-hover:text-black flex items-center justify-center shrink-0 transition-all"
                        title="Play"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </button>
                    </div>
                  );
                }
              )}
            </div>
          </div>

          {/* Browse All (2-Column Spotify-Style Category Tiles) */}
          <div className="flex flex-col gap-3">
            <h2 className="text-[15px] font-bold text-white tracking-tight">Browse all</h2>
            <div className="grid grid-cols-2 gap-3">
              {BROWSE_CATEGORIES.map((cat) => {
                const IconComponent = cat.icon;
                return (
                  <div
                    key={cat.id}
                    onClick={() => handleSelectCategory(cat)}
                    className={`relative overflow-hidden rounded-2xl p-4 bg-gradient-to-br ${cat.gradient} border border-white/[0.08] cursor-pointer active:scale-[0.98] transition-transform min-h-[96px] flex flex-col justify-between`}
                  >
                    <IconComponent className="absolute -right-2.5 -bottom-2.5 w-16 h-16 text-white/15 rotate-12 pointer-events-none" />
                    <span className="relative z-10 text-[15px] font-bold text-white leading-tight pr-4">
                      {cat.title}
                    </span>
                    <span className="relative z-10 text-[11px] text-white/70 font-medium line-clamp-1 mt-1">
                      {cat.subtitle}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Error Banner ── */}
      {showResultsView && searchError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span className="truncate">{searchError}</span>
          </div>
          <button
            onClick={() => setRetryTrigger((r) => r + 1)}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 text-xs font-semibold shrink-0 flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {/* ── ⚡ MODE 3: FULL STRUCTURED RESULTS VIEW ── */}

      {/* TAB 1: ALL / TOP RESULTS */}
      {showResultsView && activeTab === 'all' && (
        <div className="flex flex-col gap-6">
          {/* Loading Skeleton */}
          {isSearchingOnline &&
            onlineTracks.length === 0 &&
            onlineAlbums.length === 0 &&
            onlineArtists.length === 0 && (
              <div className="flex flex-col gap-3">
                <div className="h-24 rounded-2xl bg-[#15151a] animate-pulse" />
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-14 rounded-xl bg-[#121216] animate-pulse" />
                ))}
              </div>
            )}

          {/* Top Result Spotlight */}
          {topResultKind === 'artist' && topArtist ? (
            <div className="flex flex-col gap-2.5">
              <h2 className="text-[15px] font-bold text-white tracking-tight">Top result</h2>
              <div
                onClick={() => {
                  addQuery(searchQuery.trim() || topArtist.name);
                  openArtistView(topArtist.id);
                }}
                className="rounded-2xl bg-[#15151a] hover:bg-[#1a1a21] border border-white/[0.06] p-4 flex items-center justify-between gap-4 cursor-pointer active:scale-[0.99] transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-[68px] h-[68px] rounded-full overflow-hidden shrink-0 bg-[#0d0d11]">
                    <img src={topArtist.avatar} alt={topArtist.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-lg font-extrabold text-white truncate">{topArtist.name}</span>
                      <BadgeCheck className="w-4 h-4 text-[#f4c2c2] shrink-0" />
                    </div>
                    <span className="text-xs text-zinc-400 mt-0.5 truncate">
                      {isComposerArtist(topArtist) ? 'Composer & Music Director' : 'Artist'}
                      {topArtist.monthlyListeners && topArtist.monthlyListeners > 1000
                        ? ` · ${
                            topArtist.monthlyListeners >= 1000000
                              ? `${(topArtist.monthlyListeners / 1000000).toFixed(1)}M`
                              : `${Math.round(topArtist.monthlyListeners / 1000)}K`
                          } listeners`
                        : ''}
                    </span>
                  </div>
                </div>
                {onlineTracks.length > 0 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      playTrack(onlineTracks[0], onlineTracks);
                    }}
                    className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform shadow-md"
                    title="Play artist top track"
                  >
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </button>
                )}
              </div>
            </div>
          ) : topResultKind === 'album' && topAlbum ? (
            <div className="flex flex-col gap-2.5">
              <h2 className="text-[15px] font-bold text-white tracking-tight">Top result</h2>
              <div
                onClick={() => openAlbumView(topAlbum.id, topAlbum)}
                className="rounded-2xl bg-[#15151a] hover:bg-[#1a1a21] border border-white/[0.06] p-4 flex items-center justify-between gap-4 cursor-pointer active:scale-[0.99] transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-[72px] h-[72px] rounded-xl overflow-hidden shrink-0 bg-[#0d0d11] shadow-md">
                    <img src={topAlbum.artwork} alt={topAlbum.title} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#f4c2c2]">
                      Album · {topAlbum.year || 2025}
                    </span>
                    <span className="text-lg font-extrabold text-white truncate mt-0.5">{topAlbum.title}</span>
                    <span className="text-xs text-zinc-400 truncate mt-0.5">
                      {topAlbum.artist} {topAlbum.trackCount ? `· ${topAlbum.trackCount} songs` : ''}
                    </span>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onlineTracks.length > 0) {
                      playTrack(onlineTracks[0], onlineTracks);
                    } else {
                      openAlbumView(topAlbum.id, topAlbum);
                    }
                  }}
                  className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform shadow-md"
                  title="Open album"
                >
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </button>
              </div>
            </div>
          ) : topSong ? (
            <div className="flex flex-col gap-2.5">
              <h2 className="text-[15px] font-bold text-white tracking-tight">Top result</h2>
              <div
                onClick={() => playTrack(topSong, onlineTracks)}
                className="rounded-2xl bg-[#15151a] hover:bg-[#1a1a21] border border-white/[0.06] p-4 flex items-center justify-between gap-4 cursor-pointer active:scale-[0.99] transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-[68px] h-[68px] rounded-xl overflow-hidden shrink-0 bg-[#0d0d11]">
                    <img src={topSong.artwork} alt={topSong.title} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Song
                    </span>
                    <span className="text-base font-extrabold text-white truncate mt-0.5">{topSong.title}</span>
                    <span className="text-xs text-zinc-400 truncate mt-0.5">{topSong.artist}</span>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    playTrack(topSong, onlineTracks);
                  }}
                  className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform shadow-md"
                  title="Play"
                >
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </button>
              </div>
            </div>
          ) : null}

          {/* Songs Section (Borderless Editorial List, Top 8 unique songs) */}
          {onlineTracks.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-white tracking-tight">Songs</h2>
                {onlineTracks.length > 8 && (
                  <button
                    onClick={() => setActiveTab('songs')}
                    className="text-xs font-semibold text-zinc-400 hover:text-white flex items-center gap-0.5 transition-colors"
                  >
                    <span>See all ({onlineTracks.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-col">
                {onlineTracks.slice(0, 8).map((track, idx) => (
                  <TrackRow key={track.id} track={track} index={idx} playlistContext={onlineTracks} />
                ))}
              </div>
            </div>
          )}

          {/* Albums & Soundtracks Carousel */}
          {onlineAlbums.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-white tracking-tight">Albums & singles</h2>
                {onlineAlbums.length > 4 && (
                  <button
                    onClick={() => setActiveTab('albums')}
                    className="text-xs font-semibold text-zinc-400 hover:text-white flex items-center gap-0.5 transition-colors"
                  >
                    <span>See all ({onlineAlbums.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="w-full max-w-full min-w-0 flex items-start gap-3.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
                {onlineAlbums.slice(0, 10).map((alb) => (
                  <div
                    key={alb.id}
                    onClick={() => openAlbumView(alb.id, alb)}
                    className="w-[146px] shrink-0 flex flex-col gap-1.5 cursor-pointer group active:scale-[0.98] transition-transform"
                  >
                    <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#15151a]">
                      <img
                        src={alb.artwork}
                        alt={alb.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                    </div>
                    <span className="text-[13px] font-semibold text-white truncate mt-0.5">{alb.title}</span>
                    <span className="text-[11px] text-zinc-400 truncate">
                      {alb.year || 2025} · {alb.artist}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Artists Carousel */}
          {onlineArtists.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-white tracking-tight">Artists</h2>
                {onlineArtists.length > 4 && (
                  <button
                    onClick={() => setActiveTab('artists')}
                    className="text-xs font-semibold text-zinc-400 hover:text-white flex items-center gap-0.5 transition-colors"
                  >
                    <span>See all ({onlineArtists.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="w-full max-w-full min-w-0 flex items-start gap-4 overflow-x-auto pb-1 -mx-3.5 px-3.5 scrollbar-none aura-horizontal-carousel">
                {onlineArtists.slice(0, 8).map((art) => (
                  <div
                    key={art.id}
                    onClick={() => {
                      addQuery(searchQuery.trim() || art.name);
                      openArtistView(art.id);
                    }}
                    className="flex flex-col items-center gap-2 shrink-0 cursor-pointer group active:scale-95 transition-transform text-center w-[92px]"
                  >
                    <div className="w-[86px] h-[86px] rounded-full overflow-hidden bg-[#15151a]">
                      <img src={art.avatar} alt={art.name} className="w-full h-full object-cover" loading="lazy" />
                    </div>
                    <span className="text-xs font-semibold text-white truncate w-full flex items-center justify-center gap-1">
                      <span className="truncate">{art.name}</span>
                      <BadgeCheck className="w-3 h-3 text-[#f4c2c2] shrink-0" />
                    </span>
                    <span className="text-[11px] text-zinc-400 truncate w-full -mt-1.5">
                      {isComposerArtist(art) ? 'Composer' : 'Artist'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Playlists & Soundtracks */}
          {allDisplayPlaylists.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-white tracking-tight">Playlists</h2>
                {allDisplayPlaylists.length > 2 && (
                  <button
                    onClick={() => setActiveTab('playlists')}
                    className="text-xs font-semibold text-zinc-400 hover:text-white flex items-center gap-0.5 transition-colors"
                  >
                    <span>See all ({allDisplayPlaylists.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-2">
                {allDisplayPlaylists.slice(0, 2).map((pl) => (
                  <div
                    key={pl.id}
                    onClick={() => openPlaylistView(pl.id, pl)}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#15151a] hover:bg-[#1b1b22] border border-white/[0.05] cursor-pointer active:scale-[0.99] transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-[#0d0d11]">
                        {pl.coverUrl ? (
                          <img src={pl.coverUrl} alt={pl.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ListMusic className="w-5 h-5 text-zinc-500" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-semibold text-white truncate">{pl.title}</span>
                        <span className="text-xs text-zinc-400 truncate">
                          {pl.trackIds?.length || pl.tracks?.length || 0} songs
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={(e) => handlePlayPlaylist(pl, e)}
                      className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform ml-2"
                      title="Play Playlist"
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* No Results Empty State */}
          {!isSearchingOnline &&
            !topArtist &&
            !topAlbum &&
            onlineTracks.length === 0 &&
            onlineAlbums.length === 0 && (
              <div className="flex flex-col items-center justify-center py-12 px-6 text-center rounded-2xl bg-[#121216] border border-white/[0.05]">
                <Search className="w-9 h-9 text-zinc-500 mb-3" />
                <h4 className="text-base font-bold text-white mb-1">
                  Couldn&apos;t find &ldquo;{query}&rdquo;
                </h4>
                <p className="text-xs text-zinc-400 max-w-xs mb-4">
                  Check the spelling or switch language filter to &ldquo;All&rdquo;.
                </p>
                <button
                  onClick={() => setRetryTrigger((r) => r + 1)}
                  className="px-4 py-2 rounded-full bg-white text-black text-xs font-bold active:scale-95 transition-transform flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry
                </button>
              </div>
            )}
        </div>
      )}

      {/* TAB 2: SONGS */}
      {showResultsView && activeTab === 'songs' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
            <span>{onlineTracks.length} songs</span>
          </div>
          <div className="flex flex-col">
            {onlineTracks.length > 0 ? (
              onlineTracks.map((track, idx) => (
                <TrackRow key={track.id} track={track} index={idx} playlistContext={onlineTracks} />
              ))
            ) : !isSearchingOnline ? (
              <div className="p-8 text-center text-zinc-400 text-xs">No matching songs found.</div>
            ) : null}
          </div>
        </div>
      )}

      {/* TAB 3: ALBUMS */}
      {showResultsView && activeTab === 'albums' && (
        <div className="flex flex-col gap-3">
          <span className="text-xs text-zinc-400 px-1">{onlineAlbums.length} albums & singles</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            {onlineAlbums.length > 0 ? (
              onlineAlbums.map((alb) => (
                <div
                  key={alb.id}
                  onClick={() => openAlbumView(alb.id, alb)}
                  className="flex flex-col gap-1.5 cursor-pointer group active:scale-[0.98] transition-transform"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#15151a]">
                    <img
                      src={alb.artwork}
                      alt={alb.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                  </div>
                  <span className="text-[13px] font-semibold text-white truncate mt-0.5">{alb.title}</span>
                  <span className="text-[11px] text-zinc-400 truncate">
                    {alb.year || 2025} · {alb.artist}
                  </span>
                </div>
              ))
            ) : !isSearchingOnline ? (
              <div className="col-span-full p-8 text-center text-zinc-400 text-xs">No matching albums found.</div>
            ) : null}
          </div>
        </div>
      )}

      {/* TAB 4: ARTISTS */}
      {showResultsView && activeTab === 'artists' && (
        <div className="flex flex-col gap-3">
          <span className="text-xs text-zinc-400 px-1">{onlineArtists.length} artists & composers</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {onlineArtists.length > 0 ? (
              onlineArtists.map((art) => (
                <div
                  key={art.id}
                  onClick={() => {
                    addQuery(searchQuery.trim() || art.name);
                    openArtistView(art.id);
                  }}
                  className="flex flex-col items-center p-3 rounded-2xl bg-[#15151a] hover:bg-[#1a1a21] border border-white/[0.05] cursor-pointer text-center active:scale-[0.98] transition-all"
                >
                  <div className="w-20 h-20 rounded-full overflow-hidden bg-[#0d0d11] mb-2.5">
                    <img src={art.avatar} alt={art.name} className="w-full h-full object-cover" loading="lazy" />
                  </div>
                  <span className="text-[13px] font-semibold text-white truncate w-full flex items-center justify-center gap-1">
                    <span className="truncate">{art.name}</span>
                    <BadgeCheck className="w-3.5 h-3.5 text-[#f4c2c2] shrink-0" />
                  </span>
                  <span className="text-[11px] text-zinc-400 mt-0.5">
                    {isComposerArtist(art) ? 'Composer' : art.genre || 'Artist'}
                  </span>
                </div>
              ))
            ) : !isSearchingOnline ? (
              <div className="col-span-full p-8 text-center text-zinc-400 text-xs">No matching artists found.</div>
            ) : null}
          </div>
        </div>
      )}

      {/* TAB 5: PLAYLISTS */}
      {showResultsView && activeTab === 'playlists' && (
        <div className="flex flex-col gap-2.5">
          <span className="text-xs text-zinc-400 px-1">{allDisplayPlaylists.length} playlists</span>
          <div className="flex flex-col gap-2">
            {allDisplayPlaylists.length > 0 ? (
              allDisplayPlaylists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() => openPlaylistView(pl.id, pl)}
                  className="flex items-center justify-between p-3 rounded-xl bg-[#15151a] hover:bg-[#1b1b22] border border-white/[0.05] cursor-pointer active:scale-[0.99] transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-[#0d0d11]">
                      {pl.coverUrl ? (
                        <img src={pl.coverUrl} alt={pl.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <ListMusic className="w-5 h-5 text-zinc-500" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm font-semibold text-white truncate">{pl.title}</span>
                      <span className="text-xs text-zinc-400 line-clamp-1 mt-0.5">
                        {pl.description || 'Soundtrack Mix'}
                      </span>
                      <span className="text-[11px] text-zinc-500 mt-0.5">
                        {pl.trackIds?.length || pl.tracks?.length || 0} songs
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={(e) => handlePlayPlaylist(pl, e)}
                    className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform ml-2"
                    title="Play Playlist"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
              ))
            ) : !isSearchingOnline ? (
              <div className="p-8 text-center text-zinc-400 text-xs">No matching playlists found.</div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
