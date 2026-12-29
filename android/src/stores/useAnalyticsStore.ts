import { create } from 'zustand';
import { Track } from '../types/audio';
import { ListeningEvent } from '../types/recommendation';
import { idbService } from '../services/idbStorage';
import { apiClient } from '../services/apiClient';
import { preferenceProfileService } from '../services/preferenceProfile.service';
import { listeningEventService } from '../services/listeningEvent.service';

export interface ArtistStat {
  name: string;
  plays: number;
  completed: number;
  avatar?: string;
}

export interface BpmSummary {
  min: number;
  max: number;
  avg: number;
}

interface AnalyticsState {
  totalMinutes: number;
  totalListens: number;
  completedListens: number;
  skipCount: number;
  replayCount: number;
  streakDays: number;
  diversityPercent: number;
  avgBpm: number | null;
  bpmSummary: BpmSummary | null;
  dominantMood: string | null;
  hourlyActivity: number[]; // 24 buckets (0..23)
  playCounts: Record<string, number>;
  genreCounts: Record<string, number>;
  artistStats: Record<string, ArtistStat>;
  dailyMinutes: Record<string, number>; // YYYY-MM-DD (local) -> minutes
  trackCatalog: Record<string, Track>;

  initLiveTracking: () => void;
  recordPlay: (track: Track, listenedSeconds: number) => void;
  registerTrack: (track: Track) => void;
  loadHistory: () => Promise<void>;
}

function getLocalDateKey(ts: number | Date = new Date()): string {
  const d = typeof ts === 'number' ? new Date(ts) : ts;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildTrailing7DaysMap(existing: Record<string, number>): Record<string, number> {
  const result: Record<string, number> = {};
  const today = new Date();
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = getLocalDateKey(d);
    result[key] = Math.round(existing[key] || 0);
  }
  return result;
}

function normalizeGenreLabel(track?: Partial<Track>, rawGenre?: string): string {
  const g = (rawGenre || track?.genre || '').trim();
  if (g && g.toLowerCase() !== 'other' && g.toLowerCase() !== 'unknown') {
    return g;
  }
  if (track?.language && track.language !== 'Unknown') {
    return `${track.language} Music`;
  }
  if (track?.album && /ost|soundtrack|score|bgm/i.test(track.album)) {
    return 'Film Score & OST';
  }
  return 'Contemporary Hits';
}

function computeStreakDays(dailyMinutes: Record<string, number>): number {
  const today = new Date();
  let streak = 0;
  for (let offset = 0; offset < 365; offset++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = getLocalDateKey(d);
    if ((dailyMinutes[key] || 0) > 0) {
      streak++;
    } else if (offset === 0) {
      // If user hasn't finished a full minute yet today, check yesterday before zeroing streak
      continue;
    } else {
      break;
    }
  }
  return streak;
}

function computeDiversityPercent(artistStats: Record<string, ArtistStat>): number {
  const artists = Object.values(artistStats).filter((a) => a.plays > 0);
  if (artists.length === 0) return 0;
  if (artists.length === 1) return 20;

  const totalPlays = artists.reduce((sum, a) => sum + a.plays, 0);
  if (totalPlays <= 0) return 0;

  // Normalized Shannon entropy gives a fair 0-100 diversity measure across artist variety & balance
  let entropy = 0;
  for (const a of artists) {
    const p = a.plays / totalPlays;
    if (p > 0) entropy -= p * Math.log(p);
  }
  const maxEntropy = Math.log(artists.length);
  const balance = maxEntropy > 0 ? entropy / maxEntropy : 0;
  const breadthFactor = Math.min(1, artists.length / 8);
  return Math.max(15, Math.min(99, Math.round((balance * 0.65 + breadthFactor * 0.35) * 100)));
}

let isLiveSubscribed = false;
const activeEventTracks = new Map<string, { trackId: string; lastSec: number }>();

export const useAnalyticsStore = create<AnalyticsState>((set, get) => ({
  totalMinutes: 0,
  totalListens: 0,
  completedListens: 0,
  skipCount: 0,
  replayCount: 0,
  streakDays: 0,
  diversityPercent: 0,
  avgBpm: null,
  bpmSummary: null,
  dominantMood: null,
  hourlyActivity: new Array(24).fill(0),
  playCounts: {},
  genreCounts: {},
  artistStats: {},
  dailyMinutes: buildTrailing7DaysMap({}),
  trackCatalog: {},

  registerTrack: (track: Track) => {
    if (!track || !track.id || track.id.startsWith('track-sample-')) return;
    set((state) => {
      const existing = state.trackCatalog[track.id];
      const merged: Track = existing
        ? {
            ...existing,
            ...track,
            artwork: track.artwork || existing.artwork,
            bpm: track.bpm || existing.bpm,
            genre: track.genre || existing.genre,
          }
        : track;
      return {
        trackCatalog: {
          ...state.trackCatalog,
          [track.id]: merged,
        },
      };
    });
  },

  initLiveTracking: () => {
    if (isLiveSubscribed) return;
    isLiveSubscribed = true;

    listeningEventService.addListener((event: ListeningEvent) => {
      const state = get();
      const trackId = event.trackId;
      if (!trackId || trackId.startsWith('track-sample-')) return;

      const knownTrack = state.trackCatalog[trackId];
      const artistName = (event.metadata?.artist || knownTrack?.artist || 'Unknown Artist').trim();
      const genreName = normalizeGenreLabel(knownTrack, event.metadata?.genre);
      const todayKey = getLocalDateKey(event.timestamp || Date.now());

      if (event.type === 'track_start' || event.type === 'track_replay') {
        activeEventTracks.set(trackId, { trackId, lastSec: 0 });

        const prevTrack: Track = knownTrack || {
          id: trackId,
          title: event.metadata?.title || 'Unknown Title',
          artist: artistName,
          album: event.metadata?.album || '',
          duration: event.durationSec || 180,
          genre: genreName,
          artwork: '',
          audioUrl: '',
          bpm: event.metadata?.bpm,
          mood: event.metadata?.mood,
        };

        const prevArtist = state.artistStats[artistName] || {
          name: artistName,
          plays: 0,
          completed: 0,
          avatar: knownTrack?.artwork,
        };

        const nextArtistStats = {
          ...state.artistStats,
          [artistName]: {
            ...prevArtist,
            plays: prevArtist.plays + 1,
            avatar: prevArtist.avatar || knownTrack?.artwork,
          },
        };

        const nextBpm =
          event.metadata?.bpm && event.metadata.bpm > 0
            ? state.avgBpm
              ? Math.round((state.avgBpm * Math.max(1, state.totalListens) + event.metadata.bpm) / (state.totalListens + 1))
              : Math.round(event.metadata.bpm)
            : state.avgBpm;

        const hour = new Date(event.timestamp || Date.now()).getHours();
        const nextHours = [...state.hourlyActivity];
        nextHours[hour] = (nextHours[hour] || 0) + 1;

        set({
          totalListens: state.totalListens + 1,
          replayCount: state.replayCount + (event.type === 'track_replay' ? 1 : 0),
          avgBpm: nextBpm,
          hourlyActivity: nextHours,
          dominantMood: event.metadata?.mood || state.dominantMood,
          trackCatalog: { ...state.trackCatalog, [trackId]: prevTrack },
          playCounts: {
            ...state.playCounts,
            [trackId]: (state.playCounts[trackId] || 0) + 1,
          },
          genreCounts: {
            ...state.genreCounts,
            [genreName]: (state.genreCounts[genreName] || 0) + 1,
          },
          artistStats: nextArtistStats,
          diversityPercent: computeDiversityPercent(nextArtistStats),
        });
      } else if (
        event.type === 'playback_progress' ||
        event.type === 'track_complete' ||
        event.type === 'track_skip'
      ) {
        const tracker = activeEventTracks.get(trackId) || { trackId, lastSec: 0 };
        const pos = Math.max(0, event.positionSec || 0);
        const deltaSec = Math.max(0, pos - tracker.lastSec);
        tracker.lastSec = pos;
        activeEventTracks.set(trackId, tracker);

        const deltaMin = deltaSec >= 20 ? Math.max(1, Math.round(deltaSec / 60)) : 0;
        const isCompleted = event.type === 'track_complete';
        const isSkipped = event.type === 'track_skip';

        const prevArtist = state.artistStats[artistName];
        const nextArtistStats =
          isCompleted && prevArtist
            ? {
                ...state.artistStats,
                [artistName]: { ...prevArtist, completed: prevArtist.completed + 1 },
              }
            : state.artistStats;

        const nextDaily = {
          ...state.dailyMinutes,
          [todayKey]: (state.dailyMinutes[todayKey] || 0) + deltaMin,
        };

        if (deltaMin > 0 || isCompleted || isSkipped) {
          set({
            totalMinutes: state.totalMinutes + deltaMin,
            completedListens: state.completedListens + (isCompleted ? 1 : 0),
            skipCount: state.skipCount + (isSkipped ? 1 : 0),
            dailyMinutes: buildTrailing7DaysMap(nextDaily),
            streakDays: computeStreakDays(nextDaily),
            artistStats: nextArtistStats,
          });
        }

        if (knownTrack && deltaSec >= 5 && (event.type === 'track_complete' || event.type === 'track_skip')) {
          idbService
            .logListeningSession({
              trackId,
              timestamp: event.timestamp || Date.now(),
              durationListened: Math.round(pos),
              completed: isCompleted,
            })
            .catch(() => {});
        }
      }
    });
  },

  loadHistory: async () => {
    get().initLiveTracking();

    try {
      const [{ useAudioStore }, { useLibraryStore }, { useDownloadStore }] = await Promise.all([
        import('./useAudioStore'),
        import('./useLibraryStore'),
        import('./useDownloadStore'),
      ]);

      const [profile, events, sessions, idbRecent, idbLiked, remoteInsights] = await Promise.all([
        preferenceProfileService.initialize().catch(() => null),
        idbService.getListeningEvents<ListeningEvent>(500).catch(() => []),
        idbService.getListeningHistory().catch(() => []),
        idbService.getRecentHistory().catch(() => []),
        idbService.getLikedTracks().catch(() => []),
        apiClient.getInsights().catch(() => null),
      ]);

      const audioHistory = useAudioStore.getState().history || [];
      const currentTrack = useAudioStore.getState().currentTrack;
      const libState = useLibraryStore.getState();
      const downloadItems = (useDownloadStore.getState().downloads || [])
        .map((d: any) => d?.track || d)
        .filter((t: any) => t && t.id);

      // Build unified Track lookup prioritizing live played/liked/downloaded tracks over static seed tracks
      const catalog: Record<string, Track> = { ...get().trackCatalog };
      const allSources: Track[] = [
        ...(libState.allTracks || []),
        ...(libState.onlineTracks || []),
        ...(libState.localTracks || []),
        ...downloadItems,
        ...(idbLiked || []),
        ...(libState.likedTracks || []),
        ...(idbRecent || []),
        ...(audioHistory || []),
        ...(currentTrack ? [currentTrack] : []),
      ];

      for (const t of allSources) {
        if (!t || !t.id || t.id.startsWith('track-sample-')) continue;
        const existing = catalog[t.id];
        catalog[t.id] = existing
          ? {
              ...existing,
              ...t,
              artwork: t.artwork || existing.artwork,
              bpm: t.bpm || existing.bpm,
              genre: t.genre || existing.genre,
            }
          : t;
      }

      const playCounts: Record<string, number> = {};
      const genreCounts: Record<string, number> = {};
      const artistStats: Record<string, ArtistStat> = {};
      const dailyRaw: Record<string, number> = {};

      const ensureArtist = (name: string, avatar?: string): ArtistStat => {
        const cleanName = (name || 'Unknown Artist').trim();
        if (!artistStats[cleanName]) {
          artistStats[cleanName] = { name: cleanName, plays: 0, completed: 0, avatar };
        } else if (avatar && !artistStats[cleanName].avatar) {
          artistStats[cleanName].avatar = avatar;
        }
        return artistStats[cleanName];
      };

      // 1. Hydrate from durable PreferenceProfile
      if (profile) {
        for (const [trackId, rec] of Object.entries(profile.tracks || {})) {
          if (!rec || rec.playCount <= 0 || trackId.startsWith('track-sample-')) continue;
          const cat = catalog[trackId];
          playCounts[trackId] = Math.max(playCounts[trackId] || 0, rec.playCount);
          const artistName = cat?.artist || (rec as any).artist;
          if (artistName) {
            const art = ensureArtist(artistName, cat?.artwork);
            art.plays = Math.max(art.plays, rec.playCount);
            art.completed = Math.max(art.completed, rec.completedCount || 0);
          }
          if (cat) {
            const g = normalizeGenreLabel(cat);
            genreCounts[g] = (genreCounts[g] || 0) + rec.playCount;
          }
        }

        for (const [artistName, rec] of Object.entries(profile.artists || {})) {
          if (!rec || rec.playCount <= 0) continue;
          const matchedArt = allSources.find((t) => t?.artist === artistName && t.artwork)?.artwork;
          const art = ensureArtist(artistName, matchedArt);
          art.plays = Math.max(art.plays, rec.playCount);
          art.completed = Math.max(art.completed, rec.completedCount || 0);
        }

        for (const [genreName, rec] of Object.entries(profile.genres || {})) {
          if (!rec || rec.playCount <= 0) continue;
          const clean = normalizeGenreLabel(undefined, genreName);
          genreCounts[clean] = Math.max(genreCounts[clean] || 0, rec.playCount);
        }
      }

      // 2. Fold raw timestamped ListeningEvents (accurate per-day activity & metadata fallback for historical IDs)
      let eventSeconds = 0;
      let skipCount = profile?.totalSkipped || 0;
      let replayCount = 0;
      const hourlyActivity = new Array<number>(24).fill(0);
      const trackMaxPosByEvent = new Map<string, number>();

      for (const ev of events || []) {
        if (!ev || !ev.trackId || ev.trackId.startsWith('track-sample-')) continue;
        const cat = catalog[ev.trackId];
        if (!cat && ev.metadata?.title) {
          catalog[ev.trackId] = {
            id: ev.trackId,
            title: ev.metadata.title,
            artist: ev.metadata.artist || 'Unknown Artist',
            album: ev.metadata.album || '',
            duration: ev.durationSec || 180,
            genre: ev.metadata.genre || 'Other',
            artwork: '',
            audioUrl: '',
            bpm: ev.metadata.bpm,
            mood: ev.metadata.mood,
          };
        }

        const evDate = new Date(ev.timestamp || Date.now());
        const dateKey = getLocalDateKey(evDate);
        if (ev.type === 'track_start' || ev.type === 'track_replay') {
          hourlyActivity[evDate.getHours()] = (hourlyActivity[evDate.getHours()] || 0) + 1;
          if (ev.type === 'track_replay') replayCount++;
          playCounts[ev.trackId] = Math.max(playCounts[ev.trackId] || 0, 1);
          const artistName = catalog[ev.trackId]?.artist || ev.metadata?.artist;
          if (artistName) {
            const art = ensureArtist(artistName, catalog[ev.trackId]?.artwork);
            if (art.plays === 0) art.plays = 1;
          }
          const g = normalizeGenreLabel(catalog[ev.trackId], ev.metadata?.genre);
          if (!genreCounts[g]) genreCounts[g] = 1;
        } else if (ev.type === 'track_skip') {
          skipCount = Math.max(skipCount, 1);
        }

        if (ev.positionSec && ev.positionSec > 0) {
          const dayBucketKey = `${dateKey}::${ev.trackId}`;
          const prev = trackMaxPosByEvent.get(dayBucketKey) || 0;
          if (ev.positionSec > prev) {
            const addedSec = ev.positionSec - prev;
            trackMaxPosByEvent.set(dayBucketKey, ev.positionSec);
            eventSeconds += addedSec;
            dailyRaw[dateKey] = (dailyRaw[dateKey] || 0) + addedSec / 60;
          }
        }
      }

      // 3. Fold recorded listeningHistory sessions
      let sessionMinutes = 0;
      for (const s of sessions || []) {
        if (!s || !s.trackId) continue;
        const m = Math.max(0, Math.round((s.durationListened || 0) / 60));
        sessionMinutes += m;
        playCounts[s.trackId] = Math.max(playCounts[s.trackId] || 0, 1);
        const dateKey = getLocalDateKey(s.timestamp || Date.now());
        dailyRaw[dateKey] = (dailyRaw[dateKey] || 0) + (s.durationListened || 0) / 60;
      }

      // 4. Fold real recent playback history (all 50 real played songs!) so tracks played prior to event logging still show
      const effectiveHistory = audioHistory.length > 0 ? audioHistory : idbRecent;
      let historyEstimatedMinutes = 0;
      const todayKey = getLocalDateKey();

      for (const hTrack of effectiveHistory || []) {
        if (!hTrack || !hTrack.id || hTrack.id.startsWith('track-sample-')) continue;
        if (!playCounts[hTrack.id]) {
          playCounts[hTrack.id] = 1;
          const art = ensureArtist(hTrack.artist, hTrack.artwork);
          art.plays += 1;
          const g = normalizeGenreLabel(hTrack);
          genreCounts[g] = (genreCounts[g] || 0) + 1;
          historyEstimatedMinutes += Math.max(1, Math.round((hTrack.duration || 180) / 60));
        }
      }

      // If user has real recently-played history on device but 0 logged timed events yet, seed today's real activity bar
      if (Object.values(dailyRaw).every((v) => v <= 0) && historyEstimatedMinutes > 0) {
        dailyRaw[todayKey] = historyEstimatedMinutes;
      }

      // 5. Merge remote insights if available cleanly (without multiplying)
      if (remoteInsights) {
        remoteInsights.dailyActivity?.forEach((da: any) => {
          if (da?.date) dailyRaw[da.date] = Math.max(dailyRaw[da.date] || 0, da.minutes || 0);
        });
        remoteInsights.topTracks?.forEach((tt: any) => {
          if (tt?.trackId) playCounts[tt.trackId] = Math.max(playCounts[tt.trackId] || 0, tt.playCount || 0);
        });
        remoteInsights.topGenres?.forEach((tg: any) => {
          if (tg?.genre) {
            const clean = normalizeGenreLabel(undefined, tg.genre);
            genreCounts[clean] = Math.max(genreCounts[clean] || 0, tg.playCount || 0);
          }
        });
      }

      const eventMinutes = Math.round(eventSeconds / 60);
      const totalMinutes = Math.max(
        profile?.totalMinutes || 0,
        eventMinutes,
        sessionMinutes,
        remoteInsights?.totalMinutes || 0,
        historyEstimatedMinutes
      );

      // Compute BPM range & average across played tracks
      const bpmValues = Object.keys(playCounts)
        .map((id) => catalog[id]?.bpm)
        .filter((b): b is number => typeof b === 'number' && b > 0);
      let avgBpm: number | null = profile?.audioFeatures?.avgBpm ? Math.round(profile.audioFeatures.avgBpm) : null;
      let bpmSummary: BpmSummary | null = null;
      if (bpmValues.length > 0) {
        const minBpm = Math.round(Math.min(...bpmValues));
        const maxBpm = Math.round(Math.max(...bpmValues));
        const meanBpm = Math.round(bpmValues.reduce((a, b) => a + b, 0) / bpmValues.length);
        avgBpm = avgBpm || meanBpm;
        bpmSummary = { min: minBpm, max: maxBpm, avg: avgBpm };
      } else if (avgBpm) {
        bpmSummary = { min: avgBpm, max: avgBpm, avg: avgBpm };
      }

      // Compute dominant mood from profile or played catalog
      const moodCounts: Record<string, number> = { ...(profile?.audioFeatures?.preferredMoods || {}) };
      for (const id of Object.keys(playCounts)) {
        const m = catalog[id]?.mood;
        if (m) moodCounts[m] = (moodCounts[m] || 0) + (playCounts[id] || 1);
      }
      const dominantMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

      // Seed current hour gently if sessions exist without hourly logs
      if (hourlyActivity.reduce((sum, v) => sum + v, 0) === 0 && effectiveHistory.length > 0) {
        hourlyActivity[new Date().getHours()] = effectiveHistory.length;
      }

      const totalListens = Math.max(
        profile?.totalListens || 0,
        Object.values(playCounts).reduce((a, b) => a + b, 0)
      );
      const completedListens = profile?.totalCompleted || Object.values(artistStats).reduce((s, a) => s + a.completed, 0);
      const dailyMinutes = buildTrailing7DaysMap(dailyRaw);

      // Ensure active listening history yields at least a 1-day streak today when totalMinutes > 0
      let streakDays = computeStreakDays(dailyMinutes);
      if (streakDays === 0 && (totalListens > 0 || totalMinutes > 0)) {
        streakDays = 1;
      }

      set({
        totalMinutes,
        totalListens,
        completedListens,
        skipCount,
        replayCount,
        streakDays,
        diversityPercent: computeDiversityPercent(artistStats),
        avgBpm,
        bpmSummary,
        dominantMood,
        hourlyActivity,
        playCounts,
        genreCounts,
        artistStats,
        dailyMinutes,
        trackCatalog: catalog,
      });
    } catch (err) {
      console.warn('[useAnalyticsStore] loadHistory warning:', err);
    }
  },

  recordPlay: (track: Track, listenedSeconds: number) => {
    if (!track || !track.id || listenedSeconds < 5) return;
    const minutes = Math.max(1, Math.round(listenedSeconds / 60));
    const today = getLocalDateKey();
    const genreName = normalizeGenreLabel(track);

    set((state) => {
      const prevArtist = state.artistStats[track.artist] || {
        name: track.artist,
        plays: 0,
        completed: 0,
        avatar: track.artwork,
      };
      const isCompleted = listenedSeconds >= (track.duration || 180) * 0.8;
      const nextArtistStats = {
        ...state.artistStats,
        [track.artist]: {
          ...prevArtist,
          plays: prevArtist.plays + 1,
          completed: prevArtist.completed + (isCompleted ? 1 : 0),
          avatar: prevArtist.avatar || track.artwork,
        },
      };
      const nextDaily = {
        ...state.dailyMinutes,
        [today]: (state.dailyMinutes[today] || 0) + minutes,
      };

      return {
        totalMinutes: state.totalMinutes + minutes,
        totalListens: state.totalListens + 1,
        completedListens: state.completedListens + (isCompleted ? 1 : 0),
        trackCatalog: { ...state.trackCatalog, [track.id]: track },
        playCounts: {
          ...state.playCounts,
          [track.id]: (state.playCounts[track.id] || 0) + 1,
        },
        genreCounts: {
          ...state.genreCounts,
          [genreName]: (state.genreCounts[genreName] || 0) + 1,
        },
        artistStats: nextArtistStats,
        dailyMinutes: buildTrailing7DaysMap(nextDaily),
        streakDays: computeStreakDays(nextDaily),
        diversityPercent: computeDiversityPercent(nextArtistStats),
      };
    });

    apiClient.logPlayback(track.id, listenedSeconds, listenedSeconds >= track.duration * 0.8);
    idbService.logListeningSession({
      trackId: track.id,
      timestamp: Date.now(),
      durationListened: listenedSeconds,
      completed: listenedSeconds >= track.duration * 0.8,
    });
  },
}));
