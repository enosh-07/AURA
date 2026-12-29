import { create } from 'zustand';
import { Track, Playlist } from '../types/audio';
import { idbService, PendingLikeMutation } from '../services/idbStorage';
import { parseAudioFile } from '../services/metadataParser';
import { apiClient } from '../services/apiClient';
import { realtimeSync } from '../services/realtimeSync';
import { supabaseLikesService } from '../services/supabaseClient';
import { useAuthStore } from './useAuthStore';
import { listeningEventService } from '../services/listeningEvent.service';

export interface FollowedArtist {
  id: string;
  name: string;
  avatar?: string;
  followedAt: number;
}

interface LibraryStoreState {
  allTracks: Track[];
  localTracks: Track[];
  onlineTracks: Track[];
  likedSongIds: string[];
  likedTracks: Track[];
  playlists: Playlist[];
  followedArtists: FollowedArtist[];
  isLoading: boolean;
  isSaving: boolean;

  // Actions
  loadInitialData: () => Promise<void>;
  fetchOnlineTrending: (genre?: string) => Promise<Track[]>;
  importLocalFiles: (files: FileList | File[]) => Promise<void>;
  removeLocalTrack: (trackId: string) => Promise<void>;
  toggleLike: (trackOrId: string | Track, metadata?: Partial<Track>) => Promise<void>;
  isLiked: (trackId: string) => boolean;
  followArtist: (artist: { id: string; name: string; avatar?: string }) => Promise<void>;
  unfollowArtist: (artistId: string) => Promise<void>;
  isArtistFollowed: (artistId: string) => boolean;
  createPlaylist: (title: string, description?: string, trackIds?: string[], coverUrl?: string, initialTracks?: Track[]) => Promise<Playlist>;
  deletePlaylist: (id: string) => Promise<void>;
  updatePlaylist: (id: string, updates: { title?: string; description?: string }) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, trackId: string, trackEntity?: Track) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  uploadTrackToCloud: (trackId: string) => Promise<Track | null>;
  syncUserData: () => Promise<void>;
  flushPendingLikeMutations: () => Promise<void>;
  resetToGuestLibrary: () => Promise<void>;
  migrateGuestDataToServer: () => Promise<{
    migratedLikes: number;
    migratedPlaylists: number;
    success: boolean;
  }>;
}

const FOLLOWED_ARTISTS_KEY = 'aura_followed_artists_v1';

function loadStoredFollowedArtists(): FollowedArtist[] {
  try {
    const raw = localStorage.getItem(FOLLOWED_ARTISTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function persistFollowedArtists(artists: FollowedArtist[]) {
  try {
    localStorage.setItem(FOLLOWED_ARTISTS_KEY, JSON.stringify(artists));
  } catch {}
}

export const useLibraryStore = create<LibraryStoreState>((set, get) => ({
  allTracks: [],
  localTracks: [],
  onlineTracks: [],
  likedSongIds: [],
  likedTracks: [],
  playlists: [],
  followedArtists: loadStoredFollowedArtists(),
  isLoading: false,
  isSaving: false,

  flushPendingLikeMutations: async () => {
    const isAuth = useAuthStore.getState().isAuthenticated;
    if (!isAuth) return;
    try {
      const pending = await idbService.getPendingLikeMutations();
      if (!pending || pending.length === 0) return;

      const user = useAuthStore.getState().user;
      for (const item of pending) {
        try {
          await apiClient.toggleLike(item.trackId, item.liked, item.trackMeta);
          if (user?.id) {
            await supabaseLikesService.syncLike(user.id, item.trackId, item.liked);
          }
        } catch {
          // If still failing, keep for next cycle
          return;
        }
      }
      await idbService.clearPendingLikeMutations();
    } catch (err) {
      console.warn('Failed to flush pending like mutations:', err);
    }
  },

  syncUserData: async () => {
    const isAuth = useAuthStore.getState().isAuthenticated;
    if (!isAuth) {
      await get().resetToGuestLibrary();
      return;
    }

    try {
      const user = useAuthStore.getState().user;
      const [apiPlaylists, serverLikes, serverLikedTracks, sbLikes, cloudSnapshot] = await Promise.all([
        apiClient.getPlaylists().catch(() => []),
        apiClient.getLikedTrackIds().catch(() => []),
        apiClient.getLikedTracks().catch(() => []),
        user?.id ? supabaseLikesService.getLikedTrackIds(user.id) : Promise.resolve([]),
        user?.id ? supabaseLikesService.getCloudLibrarySnapshot() : Promise.resolve(null),
      ]);

      const snapshotTracks = cloudSnapshot?.likedTracks || [];
      const snapshotPlaylists = cloudSnapshot?.playlists || [];

      // Merge backend likes + Supabase table likes + instant Supabase cloud snapshot likes
      const combinedLikeIds = Array.from(
        new Set([
          ...(serverLikes || []),
          ...(sbLikes || []),
          ...snapshotTracks.map((t: any) => t?.id).filter(Boolean),
        ])
      );

      const { likedTracks: currentLikedTracks, allTracks, playlists: currentPlaylists } = get();
      // Combine full Track metadata from cloud snapshot + backend + local cache so retrieved likes show immediately
      const trackMap = new Map<string, Track>();
      for (const t of allTracks) if (t?.id) trackMap.set(t.id, t);
      for (const t of currentLikedTracks) if (t?.id) trackMap.set(t.id, t);
      for (const t of serverLikedTracks || []) if (t?.id) trackMap.set(t.id, t);
      for (const t of snapshotTracks) if (t?.id) trackMap.set(t.id, t as Track);

      const resolvedLikedTracks = Array.from(trackMap.values()).filter((t) =>
        combinedLikeIds.includes(t.id)
      );

      // Merge playlists by id across local SQLite backend and cloud snapshot
      const plMap = new Map<string, Playlist>();
      for (const pl of currentPlaylists || []) if (pl?.id) plMap.set(pl.id, pl);
      for (const pl of Array.isArray(apiPlaylists) ? apiPlaylists : []) if (pl?.id) plMap.set(pl.id, pl);
      for (const pl of snapshotPlaylists) {
        if (pl?.id && !plMap.has(pl.id)) {
          plMap.set(pl.id, pl);
        }
      }
      const mergedPlaylists = Array.from(plMap.values());
      const mergedAllTracks = Array.from(
        new Map<string, Track>([...allTracks, ...resolvedLikedTracks].map((t) => [t.id, t])).values()
      );

      set((state) => ({
        playlists: mergedPlaylists.length > 0 ? mergedPlaylists : state.playlists,
        likedSongIds: combinedLikeIds.length > 0 ? combinedLikeIds : state.likedSongIds,
        likedTracks: resolvedLikedTracks.length > 0 ? resolvedLikedTracks : state.likedTracks,
        allTracks: mergedAllTracks,
      }));

      // Cache locally in IDB immediately for 0ms reads
      Promise.all([
        idbService.saveLikedSongIds(combinedLikeIds),
        idbService.saveLikedTracks(resolvedLikedTracks),
        idbService.savePlaylists(mergedPlaylists),
      ]).catch(() => {});

      // Keep cloud snapshot fresh with merged device+cloud songs
      if (user?.id && (resolvedLikedTracks.length > 0 || mergedPlaylists.length > 0)) {
        supabaseLikesService.syncCloudLibrarySnapshot(resolvedLikedTracks, mergedPlaylists).catch(() => {});
      }

      // Flush any offline changes that were queued
      await get().flushPendingLikeMutations();
    } catch (err) {
      console.warn('Failed to sync user data from DB:', err);
    }
  },

  resetToGuestLibrary: async () => {
    try {
      const [guestLikes, guestLikedTracks, guestPlaylists, sqliteLikes, sqliteLikedTracks] = await Promise.all([
        idbService.getGuestLikedSongIds(),
        idbService.getGuestLikedTracks(),
        idbService.getGuestPlaylists(),
        apiClient.getLikedTrackIds().catch(() => []),
        apiClient.getLikedTracks().catch(() => []),
      ]);

      const combinedIds = Array.from(new Set([...(sqliteLikes || []), ...(guestLikes || [])]));
      const trackMap = new Map<string, Track>();
      for (const t of (guestLikedTracks || [])) trackMap.set(t.id, t);
      for (const t of (sqliteLikedTracks || [])) trackMap.set(t.id, t);
      const combinedTracks = Array.from(trackMap.values());

      set({
        likedSongIds: combinedIds,
        likedTracks: combinedTracks,
        playlists: guestPlaylists || [],
      });
    } catch (err) {
      console.warn('Failed to reset to guest library:', err);
      set({ likedSongIds: [], likedTracks: [], playlists: [] });
    }
  },

  loadInitialData: async () => {
    set({ isLoading: true });
    try {
      const isAuth = useAuthStore.getState().isAuthenticated;
      const [savedLocal, guestLikes, guestLikedTracks, guestPlaylists, apiTracks, onlineTrending, nativeLikes, nativeLikedTracks] = await Promise.all([
        idbService.getLocalTracks(),
        idbService.getGuestLikedSongIds(),
        idbService.getGuestLikedTracks(),
        idbService.getGuestPlaylists(),
        apiClient.getTracks(),
        apiClient.getOnlineTrending('All', 30),
        apiClient.getLikedTrackIds().catch(() => []),
        apiClient.getLikedTracks().catch(() => []),
      ]);

      let userPlaylists = guestPlaylists || [];
      // Bulletproof merge: native SQLite dev.db is the persistent source of truth on device
      let userLikes = Array.from(new Set([...(nativeLikes || []), ...(guestLikes || [])]));
      const trackMap = new Map<string, Track>();
      for (const t of (guestLikedTracks || [])) trackMap.set(t.id, t);
      for (const t of (nativeLikedTracks || [])) trackMap.set(t.id, t);
      let userLikedTracks = Array.from(trackMap.values());

      if (isAuth) {
        try {
          const user = useAuthStore.getState().user;
          const [serverPlaylists, sbLikes] = await Promise.all([
            apiClient.getPlaylists(),
            user?.id ? supabaseLikesService.getLikedTrackIds(user.id) : Promise.resolve([]),
          ]);
          if (serverPlaylists && Array.isArray(serverPlaylists)) userPlaylists = serverPlaylists;
          const mergedLikes = Array.from(new Set([...userLikes, ...(sbLikes || [])]));
          if (mergedLikes.length > 0) userLikes = mergedLikes;
        } catch (e) {
          console.warn('Could not load user data during initial load:', e);
        }
      }

      // Re-seed IDB from SQLite in case app was updated or cache was cleared
      if (userLikes.length > 0) {
        idbService.saveGuestLikedSongIds(userLikes).catch(() => {});
      }
      if (userLikedTracks.length > 0) {
        idbService.saveGuestLikedTracks(userLikedTracks).catch(() => {});
      }

      const localList = (savedLocal || []).filter((t) => t && t.id && !t.id.startsWith('track-sample-'));
      const baseTracks = (apiTracks || []).filter((t) => t && t.id && !t.id.startsWith('track-sample-'));
      const onlineList = (onlineTrending || []).filter((t) => t && t.id && !t.id.startsWith('track-sample-'));
      const cleanUserLiked = (userLikedTracks || []).filter((t) => t && t.id && !t.id.startsWith('track-sample-'));

      // Deduplicate combined allTracks ensuring liked tracks are included
      const allMap = new Map<string, Track>();
      for (const t of baseTracks) allMap.set(t.id, t);
      for (const t of onlineList) allMap.set(t.id, t);
      for (const t of localList) allMap.set(t.id, t);
      for (const t of cleanUserLiked) allMap.set(t.id, t);

      set({
        localTracks: localList,
        onlineTracks: onlineList,
        likedSongIds: userLikes,
        likedTracks: cleanUserLiked,
        playlists: userPlaylists,
        allTracks: Array.from(allMap.values()),
        isLoading: false,
      });

      // Flush any pending mutations if online
      if (isAuth) {
        get().flushPendingLikeMutations().catch(() => {});
      }
    } catch (err) {
      console.warn('Could not load library data from API/IndexedDB:', err);
      set({ isLoading: false });
    }
  },

  fetchOnlineTrending: async (languageOrGenre = 'All') => {
    try {
      const tracks = await apiClient.getOnlineTrending(languageOrGenre, 30);
      if (tracks && tracks.length > 0) {
        const { allTracks } = get();
        const nonOnline = allTracks.filter(
          (t) => !t.id.startsWith('audius_') && !t.id.startsWith('itunes_') && !t.id.startsWith('saavn_') && !t.isOnline
        );
        set({
          onlineTracks: tracks,
          allTracks: [...nonOnline, ...tracks],
        });
        return tracks;
      }
    } catch (err) {
      console.warn('Failed to fetch online trending for:', languageOrGenre, err);
    }
    return get().onlineTracks;
  },

  importLocalFiles: async (files: FileList | File[]) => {
    set({ isLoading: true });
    const fileArray = Array.from(files);
    const validFiles = fileArray.filter((f) =>
      f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac|opus|alac|aiff|aif)$/i.test(f.name)
    );

    const parsedTracks: Track[] = [];
    for (const file of validFiles) {
      try {
        const track = await parseAudioFile(file);
        parsedTracks.push(track);
      } catch (err) {
        console.warn('Failed to parse audio file:', file.name, err);
      }
    }

    const { localTracks, allTracks } = get();
    // Deduplicate by stable track ID to avoid duplicate entries on repeated imports
    const trackMap = new Map<string, Track>();
    for (const track of localTracks) {
      trackMap.set(track.id, track);
    }
    for (const track of parsedTracks) {
      trackMap.set(track.id, track);
    }
    const updatedLocal = Array.from(trackMap.values());
    const nonLocalTracks = allTracks.filter((t) => !t.isLocal);
    set({
      localTracks: updatedLocal,
      allTracks: [...nonLocalTracks, ...updatedLocal],
      isLoading: false,
    });

    await idbService.saveLocalTracks(updatedLocal);
  },

  removeLocalTrack: async (trackId: string) => {
    const { localTracks, allTracks } = get();
    const updated = localTracks.filter((t) => t.id !== trackId);
    set({
      localTracks: updated,
      allTracks: allTracks.filter((t) => t.id !== trackId),
    });
    await idbService.saveLocalTracks(updated);
  },

  toggleLike: async (trackOrId: string | Track, metadata?: Partial<Track>) => {
    const { likedSongIds, likedTracks, allTracks, onlineTracks } = get();

    let trackId: string;
    let trackEntity: Track | undefined;

    if (typeof trackOrId === 'string') {
      trackId = trackOrId;
      trackEntity =
        allTracks.find((t) => t.id === trackId) ||
        likedTracks.find((t) => t.id === trackId) ||
        onlineTracks.find((t) => t.id === trackId) ||
        (metadata?.title
          ? ({
              id: trackId,
              title: metadata.title,
              artist: metadata.artist || 'Unknown Artist',
              album: metadata.album || 'Single',
              duration: metadata.duration || 180,
              genre: metadata.genre || 'Soundtrack',
              artwork: metadata.artwork || metadata.artworkUrl || '',
              artworkUrl: metadata.artworkUrl || metadata.artwork || '',
              audioUrl: metadata.audioUrl || metadata.streamUrl || '',
              streamUrl: metadata.streamUrl || metadata.audioUrl || '',
              codec: metadata.codec,
              isLossless: metadata.isLossless,
              isOnline: metadata.isOnline ?? (trackId.startsWith('saavn_') || trackId.startsWith('itunes_')),
              qualityTier: metadata.qualityTier || 'HIGH',
            } as Track)
          : undefined);
    } else {
      trackId = trackOrId.id;
      trackEntity = trackOrId;
    }

    const isAlreadyLiked = likedSongIds.includes(trackId);
    const updatedIds = isAlreadyLiked
      ? likedSongIds.filter((id) => id !== trackId)
      : [...likedSongIds, trackId];

    const updatedTracks = isAlreadyLiked
      ? likedTracks.filter((t) => t.id !== trackId)
      : trackEntity
      ? [trackEntity, ...likedTracks.filter((t) => t.id !== trackId)]
      : likedTracks;

    // Ensure allTracks knows about this track
    const updatedAllTracks =
      trackEntity && !allTracks.some((t) => t.id === trackId)
        ? [trackEntity, ...allTracks]
        : allTracks;

    // Instant optimistic update across app
    set({
      likedSongIds: updatedIds,
      likedTracks: updatedTracks,
      allTracks: updatedAllTracks,
    });

    // Keep IndexedDB synced in parallel for instant client reads
    const isAuth = useAuthStore.getState().isAuthenticated;
    await Promise.all([
      idbService.saveGuestLikedSongIds(updatedIds),
      idbService.saveGuestLikedTracks(updatedTracks),
    ]);

    // Broadcast across tabs/windows
    realtimeSync.broadcast('LIKE_MUTATION', { trackId, liked: !isAlreadyLiked });

    if (trackEntity) {
      listeningEventService.onTrackLike(trackEntity, !isAlreadyLiked);
    }

    // Dual-write: Always persist to native SQLite dev.db via apiClient (works for both guests and authenticated accounts)
    set({ isSaving: true });
    const user = useAuthStore.getState().user;
    const trackPayload = trackEntity
      ? {
          id: trackEntity.id,
          title: trackEntity.title,
          artist: trackEntity.artist,
          album: trackEntity.album,
          artwork: trackEntity.artwork || trackEntity.artworkUrl,
          artworkUrl: trackEntity.artworkUrl || trackEntity.artwork,
          streamUrl: trackEntity.streamUrl || trackEntity.audioUrl,
          audioUrl: trackEntity.audioUrl || trackEntity.streamUrl,
          duration: trackEntity.duration,
          genre: trackEntity.genre,
          codec: trackEntity.codec,
          bitrate: trackEntity.bitrate,
          isOnline: trackEntity.isOnline,
          isLossless: trackEntity.isLossless,
          qualityTier: trackEntity.qualityTier,
        }
      : undefined;

    try {
      const ok = await apiClient.toggleLike(trackId, !isAlreadyLiked, trackPayload);
      if (isAuth && user?.id) {
        await Promise.allSettled([
          supabaseLikesService.syncLike(user.id, trackId, !isAlreadyLiked),
          supabaseLikesService.syncCloudLibrarySnapshot(updatedTracks, get().playlists),
        ]);
      }
      if (!ok) {
        throw new Error('Server rejected like update');
      }
    } catch (err) {
      console.warn('Network sync failed, queuing offline mutation (preserving local like):', err);
      // Queue for background retry without undoing the user's local action!
      await idbService.addPendingLikeMutation({
        trackId,
        liked: !isAlreadyLiked,
        trackMeta: trackPayload,
        timestamp: Date.now(),
      });
    } finally {
      set({ isSaving: false });
    }
  },

  isLiked: (trackId: string) => {
    return get().likedSongIds.includes(trackId);
  },

  followArtist: async (artist) => {
    const current = get().followedArtists;
    if (current.some((a) => a.id === artist.id)) return;
    const updated = [
      {
        id: artist.id,
        name: artist.name,
        avatar: artist.avatar,
        followedAt: Date.now(),
      },
      ...current,
    ];
    set({ followedArtists: updated });
    persistFollowedArtists(updated);
  },

  unfollowArtist: async (artistId) => {
    const updated = get().followedArtists.filter((a) => a.id !== artistId);
    set({ followedArtists: updated });
    persistFollowedArtists(updated);
  },

  isArtistFollowed: (artistId) => {
    return get().followedArtists.some((a) => a.id === artistId);
  },

  createPlaylist: async (title: string, description = '', trackIds = [], coverUrl = '', initialTracks = []) => {
    const isAuth = useAuthStore.getState().isAuthenticated;
    let newPlaylist: Playlist = {
      id: `pl-${Date.now()}`,
      title,
      description,
      trackIds,
      createdAt: new Date().toISOString(),
      coverUrl:
        coverUrl ||
        'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80',
      isCustom: true,
      tracks: initialTracks,
    };

    try {
      set({ isSaving: true });
      const serverPlaylist = await apiClient.createPlaylist({
        title,
        description,
        trackIds,
        coverUrl: newPlaylist.coverUrl,
        tracks: initialTracks,
      });
      if (serverPlaylist && serverPlaylist.id) {
        newPlaylist = {
          ...newPlaylist,
          id: serverPlaylist.id,
          tracks: initialTracks && initialTracks.length > 0 ? initialTracks : newPlaylist.tracks,
        };
      }
      if (isAuth) {
        realtimeSync.broadcast('PLAYLIST_MUTATION', { action: 'create', playlistId: newPlaylist.id });
      }
    } catch (err) {
      console.warn('Failed to persist playlist to server/SQLite:', err);
    } finally {
      set({ isSaving: false });
    }

    const { playlists, allTracks } = get();
    const updated = [newPlaylist, ...playlists];

    // Merge initialTracks into allTracks if provided
    let updatedAllTracks = allTracks;
    if (initialTracks && initialTracks.length > 0) {
      const existingMap = new Map(allTracks.map((t) => [t.id, t]));
      for (const t of initialTracks) {
        if (!existingMap.has(t.id)) {
          existingMap.set(t.id, t);
        }
      }
      updatedAllTracks = Array.from(existingMap.values());
    }

    set({ playlists: updated, allTracks: updatedAllTracks });

    if (!isAuth) {
      await idbService.saveGuestPlaylists(updated);
    }
    return newPlaylist;
  },

  deletePlaylist: async (id: string) => {
    const { playlists } = get();
    const isAuth = useAuthStore.getState().isAuthenticated;
    const updated = playlists.filter((p) => p.id !== id);
    set({ playlists: updated });

    if (isAuth) {
      try {
        await apiClient.deletePlaylist(id);
        realtimeSync.broadcast('PLAYLIST_MUTATION', { action: 'delete', playlistId: id });
      } catch (err) {
        console.warn('Failed to delete playlist on server:', err);
      }
    } else {
      await idbService.saveGuestPlaylists(updated);
    }
  },

  updatePlaylist: async (id: string, updates: { title?: string; description?: string }) => {
    const { playlists } = get();
    const isAuth = useAuthStore.getState().isAuthenticated;
    const updated = playlists.map((p) => {
      if (p.id === id) {
        return { ...p, ...updates };
      }
      return p;
    });
    set({ playlists: updated });

    if (isAuth) {
      try {
        await apiClient.updatePlaylist(id, updates);
        realtimeSync.broadcast('PLAYLIST_MUTATION', { action: 'update', playlistId: id });
      } catch (err) {
        console.warn('Failed to update playlist on server:', err);
      }
    } else {
      await idbService.saveGuestPlaylists(updated);
    }
  },

  addTrackToPlaylist: async (playlistId: string, trackId: string, trackEntity?: Track) => {
    const { playlists, allTracks } = get();
    const track = trackEntity || allTracks.find((t) => t.id === trackId);
    if (track) {
      listeningEventService.onPlaylistAdd(track, playlistId);
    }

    // Preserve track in allTracks so playlist views can resolve it
    const updatedAllTracks =
      track && !allTracks.some((t) => t.id === trackId)
        ? [track, ...allTracks]
        : allTracks;

    const isAuth = useAuthStore.getState().isAuthenticated;
    const updated = playlists.map((p) => {
      if (p.id === playlistId && !p.trackIds.includes(trackId)) {
        return { ...p, trackIds: [...p.trackIds, trackId] };
      }
      return p;
    });
    set({ playlists: updated, allTracks: updatedAllTracks });

    if (isAuth) {
      try {
        await apiClient.addTrackToPlaylist(
          playlistId,
          trackId,
          track
            ? {
                title: track.title,
                artist: track.artist,
                artworkUrl: track.artworkUrl || track.artwork,
                streamUrl: track.streamUrl || track.audioUrl,
                duration: track.duration,
                genre: track.genre,
                isOnline: track.isOnline,
              }
            : undefined
        );
        realtimeSync.broadcast('PLAYLIST_MUTATION', { action: 'add_track', playlistId, trackId });
      } catch (err) {
        console.warn('Failed to add track to playlist on server:', err);
      }
    } else {
      await idbService.saveGuestPlaylists(updated);
    }
  },

  removeTrackFromPlaylist: async (playlistId: string, trackId: string) => {
    const { playlists, allTracks } = get();
    const track = allTracks.find((t) => t.id === trackId);
    if (track) {
      listeningEventService.onPlaylistRemove(track, playlistId);
    }

    const isAuth = useAuthStore.getState().isAuthenticated;
    const updated = playlists.map((p) => {
      if (p.id === playlistId) {
        return { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) };
      }
      return p;
    });
    set({ playlists: updated });

    if (isAuth) {
      try {
        await apiClient.removeTrackFromPlaylist(playlistId, trackId);
        realtimeSync.broadcast('PLAYLIST_MUTATION', { action: 'remove_track', playlistId, trackId });
      } catch (err) {
        console.warn('Failed to remove track from playlist on server:', err);
      }
    } else {
      await idbService.saveGuestPlaylists(updated);
    }
  },

  uploadTrackToCloud: async (trackId: string) => {
    const { localTracks, allTracks } = get();
    const track = localTracks.find((t) => t.id === trackId);
    if (!track || !track.fileBlob) return null;

    const file =
      track.fileBlob instanceof File
        ? track.fileBlob
        : new File([track.fileBlob], `${track.title}.wav`, { type: track.fileBlob.type || 'audio/wav' });

    const uploaded = await apiClient.uploadTrack(file, {
      title: track.title,
      artist: track.artist,
      duration: track.duration,
      genre: track.genre,
    });

    if (uploaded) {
      set({
        allTracks: [uploaded, ...allTracks.filter((t) => t.id !== track.id)],
      });
      return uploaded;
    }
    return null;
  },

  migrateGuestDataToServer: async () => {
    const guestLikes = await idbService.getGuestLikedSongIds();
    const guestLikedTracks = await idbService.getGuestLikedTracks();
    const guestPlaylists = await idbService.getGuestPlaylists();
    const { likedSongIds, playlists, allTracks } = get();

    let migratedLikes = 0;
    let migratedPlaylists = 0;

    try {
      // 1. Deduplicate & migrate likes
      const likesToMigrate = guestLikes.filter((id: string) => !likedSongIds.includes(id));
      for (const trackId of likesToMigrate) {
        const track =
          allTracks.find((t) => t.id === trackId) ||
          guestLikedTracks.find((t) => t.id === trackId);
        const ok = await apiClient.toggleLike(
          trackId,
          true,
          track
            ? {
                title: track.title,
                artist: track.artist,
                artworkUrl: track.artworkUrl || track.artwork,
                streamUrl: track.streamUrl || track.audioUrl,
                duration: track.duration,
                genre: track.genre,
                isOnline: track.isOnline,
              }
            : undefined
        );
        if (ok) migratedLikes++;
      }

      // 2. Deduplicate & migrate playlists
      for (const pl of guestPlaylists) {
        const existing = playlists.find(
          (p) => p.title.toLowerCase().trim() === pl.title.toLowerCase().trim()
        );
        if (!existing) {
          const created = await apiClient.createPlaylist({
            title: pl.title,
            description: pl.description,
            trackIds: pl.trackIds,
          });
          if (created) migratedPlaylists++;
        }
      }

      // 3. Clear guest data ONLY after successful server migration
      await idbService.clearAllGuestData();

      // 4. Refresh authoritative library from server
      await get().syncUserData();

      return {
        migratedLikes,
        migratedPlaylists,
        success: true,
      };
    } catch (err) {
      console.error('Failed to migrate guest data to server:', err);
      // Attempt partial sync
      await get().syncUserData().catch(() => {});
      return {
        migratedLikes,
        migratedPlaylists,
        success: false,
      };
    }
  },
}));
