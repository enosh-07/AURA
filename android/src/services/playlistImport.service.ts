import { Track, Playlist } from '../types/audio';
import { apiClient } from './apiClient';
import { useLibraryStore } from '../stores/useLibraryStore';

export type SupportedPlatform = 'spotify' | 'jiosaavn' | 'youtube' | 'apple' | 'text';

export interface ExternalTrackCandidate {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  artwork?: string;
  sourceId?: string;
}

export interface ParsedExternalPlaylist {
  platform: SupportedPlatform;
  title: string;
  description?: string;
  coverUrl?: string;
  totalTracks: number;
  tracks: ExternalTrackCandidate[];
  errorMessage?: string;
}

export interface MatchProgress {
  current: number;
  total: number;
  percentage: number;
  matchedCount: number;
  currentSong: string;
}

export interface MatchResultItem {
  candidate: ExternalTrackCandidate;
  matchedTrack: Track | null;
  status: 'matched' | 'unmatched';
  confidenceScore: number;
}

export interface PlaylistMatchResult {
  title: string;
  description: string;
  coverUrl: string;
  platform: SupportedPlatform;
  totalCount: number;
  matchedCount: number;
  unmatchedCount: number;
  items: MatchResultItem[];
}

export class PlaylistImportService {
  /**
   * Detects the music platform from a URL or text input.
   */
  public detectPlatform(input: string): SupportedPlatform {
    const trimmed = input.trim().toLowerCase();
    if (trimmed.includes('spotify.com') || trimmed.includes('spotify.link') || trimmed.startsWith('spotify:')) {
      return 'spotify';
    }
    if (trimmed.includes('jiosaavn.com') || trimmed.includes('saavn.com') || trimmed.includes('saavn.me')) {
      return 'jiosaavn';
    }
    if (trimmed.includes('youtube.com') || trimmed.includes('youtu.be')) {
      return 'youtube';
    }
    if (trimmed.includes('music.apple.com') || trimmed.includes('itunes.apple.com')) {
      return 'apple';
    }
    return 'text';
  }

  /**
   * Inspects and parses playlist metadata & tracks from a URL or raw text.
   */
  public async inspectExternalPlaylist(
    input: string,
    forcedPlatform?: SupportedPlatform
  ): Promise<ParsedExternalPlaylist> {
    let cleanInput = input.trim();
    const urlMatch = cleanInput.match(/https?:\/\/[^\s]+/);
    const resolvedUrl = urlMatch ? urlMatch[0] : (cleanInput.startsWith('http') ? cleanInput : null);

    const platform = forcedPlatform || this.detectPlatform(resolvedUrl || cleanInput);

    if (platform === 'text' && !resolvedUrl) {
      return this.parseRawText(cleanInput);
    }

    const targetUrl = resolvedUrl || cleanInput;

    let backendError: string | undefined;
    // 1. Try embedded backend inspector if available (native Android / loopback)
    try {
      const serverResult = await apiClient.inspectExternalPlaylist(targetUrl, platform);
      if (serverResult && serverResult.success && Array.isArray(serverResult.tracks) && serverResult.tracks.length > 0) {
        return {
          platform: (serverResult.platform as SupportedPlatform) || platform,
          title: serverResult.title || 'Imported Playlist',
          description: serverResult.description || `Imported from ${platform.toUpperCase()}`,
          coverUrl: serverResult.coverUrl || '',
          totalTracks: serverResult.tracks.length,
          tracks: serverResult.tracks.map((t: any) => ({
            title: t.title || 'Unknown Title',
            artist: t.artist || 'Unknown Artist',
            album: t.album || '',
            duration: t.duration || 0,
            artwork: t.artwork || serverResult.coverUrl || '',
            sourceId: t.sourceId || '',
          })),
        };
      }
      if (serverResult && typeof serverResult.error === 'string' && serverResult.error.trim()) {
        backendError = serverResult.error.trim();
      }
    } catch (err) {
      console.warn('[PlaylistImportService] Embedded inspect failed, using client fallback:', err);
    }

    if (platform === 'jiosaavn') {
      const res = await this.clientFallbackJioSaavn(targetUrl);
      if (res.tracks.length === 0 && backendError) res.errorMessage = backendError;
      return res;
    }

    if (platform === 'spotify') {
      const res = await this.clientFallbackSpotify(targetUrl);
      if (res.tracks.length === 0 && backendError) res.errorMessage = backendError;
      return res;
    }

    if (platform === 'youtube') {
      const res = await this.clientFallbackYouTube(targetUrl);
      if (res.tracks.length === 0 && backendError) res.errorMessage = backendError;
      return res;
    }

    // Default fallback to text parser only if not a URL
    if (!targetUrl.startsWith('http')) {
      return this.parseRawText(targetUrl);
    }

    return {
      platform,
      title: 'Imported Playlist',
      description: 'No tracks found',
      totalTracks: 0,
      tracks: [],
      errorMessage: backendError,
    };
  }

  /**
   * Cleans track title and artist string for high-accuracy search.
   */
  public normalizeTrackQuery(
    title: string,
    artist?: string
  ): { cleanTitle: string; cleanArtist: string; query: string } {
    let cleanTitle = title
      .replace(/[\(\[\{][^\)\]\}]*(?:feat|ft|featuring|with|from|official|video|audio|lyrics|lyrical|remix|version|bonus|deluxe|remastered|soundtrack|ost|bgm|score|original|4k|hd|full\s*song|video\s*song)[^\)\]\}]*[\)\]\}]/gi, '')
      .replace(/\b(official\s+video|official\s+audio|lyric\s+video|lyrical\s+video|video\s+song|audio\s+song|full\s+video\s+song|full\s+song|4k|hd|1080p|original\s+background\s+score|background\s+score|original\s+score|soundtrack|ost|bgm)\b/gi, '')
      .replace(/&quot;|&amp;|&lt;|&gt;|&#039;|&#39;/g, ' ')
      .trim();

    if (cleanTitle.includes('|')) {
      const segments = cleanTitle.split('|').map((s) => s.trim()).filter(Boolean);
      cleanTitle = segments.join(' ');
    }

    // Strip leading numbering: "1. ", "01 - "
    cleanTitle = cleanTitle.replace(/^\d+[\.\-\s]+\s*/, '');
    cleanTitle = cleanTitle.replace(/[^\w\s\u0900-\u0D7F]/g, ' ').replace(/\s+/g, ' ').trim();

    let cleanArtist = (artist || '')
      .replace(/[\(\[\{][^\)\]\}]*[\)\]\}]/g, '')
      .replace(/&quot;|&amp;|&lt;|&gt;|&#039;|&#39;/g, ' ')
      .replace(/[-–—].*$/, '')
      .replace(/[^\w\s\u0900-\u0D7F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (/vevo|music|records|t-series|aditya|balaji|saregama|speed|lahari|mango|tips/i.test(cleanArtist)) {
      cleanArtist = '';
    }

    if (!cleanTitle && title) {
      cleanTitle = title.trim();
    }

    const query = `${cleanTitle} ${cleanArtist}`.trim();
    return { cleanTitle, cleanArtist, query };
  }

  /**
   * Resolves a single candidate track against the AURA 320 kbps catalog.
   */
  public async matchSingleTrack(candidate: ExternalTrackCandidate): Promise<MatchResultItem> {
    const { cleanTitle, cleanArtist, query } = this.normalizeTrackQuery(candidate.title, candidate.artist);

    try {
      // 1. Primary search with Title + Artist
      const catRes1 = await apiClient.searchOnlineCatalog(query, undefined, 5);
      let searchResults: Track[] = (catRes1 && (catRes1 as any).tracks) ? (catRes1 as any).tracks : (Array.isArray(catRes1) ? catRes1 : []);

      // 2. Fallback search with Clean Title only if initial search had 0 results
      if ((!searchResults || searchResults.length === 0) && cleanTitle) {
        const catRes2 = await apiClient.searchOnlineCatalog(cleanTitle, undefined, 5);
        searchResults = (catRes2 && (catRes2 as any).tracks) ? (catRes2 as any).tracks : (Array.isArray(catRes2) ? catRes2 : []);
      }

      if (searchResults && searchResults.length > 0) {
        // Score candidates
        let bestCandidate: Track | null = null;
        let highestScore = -1;

        const normTargetTitle = cleanTitle.toLowerCase();
        const normTargetArtist = cleanArtist.toLowerCase();

        for (const res of searchResults) {
          let score = 0;
          const resTitle = (res.title || '').toLowerCase();
          const resArtist = (res.artist || '').toLowerCase();

          // Title similarity
          if (resTitle === normTargetTitle) {
            score += 50;
          } else if (resTitle.includes(normTargetTitle) || normTargetTitle.includes(resTitle)) {
            score += 35;
          } else {
            // Check word overlap
            const targetWords = normTargetTitle.split(/\s+/).filter((w) => w.length > 2);
            const matchedWords = targetWords.filter((w) => resTitle.includes(w));
            if (matchedWords.length > 0) {
              score += (matchedWords.length / Math.max(targetWords.length, 1)) * 25;
            }
          }

          // Artist similarity
          if (normTargetArtist) {
            if (resArtist.includes(normTargetArtist) || normTargetArtist.includes(resArtist)) {
              score += 35;
            } else {
              const artistWords = normTargetArtist.split(/\s+/).filter((w) => w.length > 2);
              const matchedArtists = artistWords.filter((w) => resArtist.includes(w));
              if (matchedArtists.length > 0) {
                score += 20;
              }
            }
          } else {
            score += 15; // neutral if target artist wasn't provided
          }

          // Quality tier bonus (prefer 320k Master)
          if (res.bitrate === 320 || res.bitrate === 320000 || String(res.bitrate).includes('320') || res.qualityTier === 'HIGH' || res.qualityTier === 'LOSSLESS' || res.isLossless) {
            score += 10;
          }

          if (score > highestScore) {
            highestScore = score;
            bestCandidate = res;
          }
        }

        // Acceptance threshold
        if (bestCandidate && highestScore >= 35) {
          return {
            candidate,
            matchedTrack: bestCandidate,
            status: 'matched',
            confidenceScore: Math.min(Math.round(highestScore), 100),
          };
        }
      }
    } catch (err) {
      console.warn('[PlaylistImportService] Error matching track:', candidate.title, err);
    }

    return {
      candidate,
      matchedTrack: null,
      status: 'unmatched',
      confidenceScore: 0,
    };
  }

  /**
   * Resolves a batch of tracks concurrently with real-time progress reporting.
   */
  public async matchPlaylistTracks(
    tracks: ExternalTrackCandidate[],
    onProgress?: (progress: MatchProgress) => void
  ): Promise<MatchResultItem[]> {
    const results: MatchResultItem[] = [];
    const total = tracks.length;
    let matchedCount = 0;

    // Process in chunks of 4 concurrent requests to prevent network congestion
    const chunkSize = 4;
    for (let i = 0; i < total; i += chunkSize) {
      const chunk = tracks.slice(i, i + chunkSize);
      const chunkPromises = chunk.map((c) => this.matchSingleTrack(c));
      const chunkResults = await Promise.all(chunkPromises);

      for (const item of chunkResults) {
        results.push(item);
        if (item.status === 'matched') {
          matchedCount++;
        }
      }

      if (onProgress) {
        const current = Math.min(i + chunkSize, total);
        const lastCandidate = chunk[chunk.length - 1];
        onProgress({
          current,
          total,
          percentage: Math.round((current / total) * 100),
          matchedCount,
          currentSong: `${lastCandidate.title} - ${lastCandidate.artist}`,
        });
      }

      // 30ms breath to keep UI responsive
      if (i + chunkSize < total) {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
    }

    return results;
  }

  /**
   * Converts external track candidates into fully playable AURA Track objects.
   * If candidate already has a catalog match, adopts that high-fidelity track.
   * Ensures 100% of detected tracks are converted (zero dropped).
   */
  public convertCandidatesToTracks(
    candidates: ExternalTrackCandidate[],
    playlistTitle: string,
    playlistCover?: string,
    matchedResults?: MatchResultItem[]
  ): Track[] {
    const host = apiClient.getHost() || '';
    const matchedMap = new Map<number, Track>();
    if (matchedResults && matchedResults.length > 0) {
      matchedResults.forEach((r, idx) => {
        if (r.status === 'matched' && r.matchedTrack) {
          matchedMap.set(idx, r.matchedTrack);
        }
      });
    }

    const defaultCover =
      playlistCover ||
      'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80';

    return candidates.map((cand, idx) => {
      if (matchedMap.has(idx)) {
        return matchedMap.get(idx)!;
      }

      const safeId = cand.sourceId && cand.sourceId.startsWith('saavn_')
        ? cand.sourceId
        : `import_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`;

      const trackArtwork = cand.artwork || defaultCover;
      const qTitle = encodeURIComponent(cand.title || '');
      const qArtist = encodeURIComponent(cand.artist || '');

      return {
        id: safeId,
        title: cand.title || 'Unknown Title',
        artist: cand.artist || 'Unknown Artist',
        album: cand.album || playlistTitle || 'Imported Playlist',
        artwork: trackArtwork,
        artworkUrl: trackArtwork,
        duration: cand.duration || 180,
        genre: 'Soundtrack',
        isOnline: true,
        codec: 'AAC',
        bitrate: 320,
        qualityTier: 'HIGH',
        audioUrl: `${host}/api/v1/tracks/online/${safeId}/stream?title=${qTitle}&artist=${qArtist}`,
      } as Track;
    });
  }

  /**
   * Saves the imported playlist into the permanent database and library store.
   * Accepts both pre-built Track objects and raw candidates.
   */
  public async saveImportedPlaylist(
    title: string,
    description: string,
    coverUrl: string,
    tracksOrCandidates: (Track | ExternalTrackCandidate)[]
  ): Promise<Playlist> {
    if (tracksOrCandidates.length === 0) {
      throw new Error('Playlist contains no tracks to save.');
    }

    // Ensure all items are full Track objects
    const tracks: Track[] = tracksOrCandidates.map((item, idx) => {
      if ('id' in item && (item as any).id) {
        return {
          ...item,
          audioUrl: (item as any).audioUrl || (item as any).streamUrl || `/api/v1/tracks/online/${(item as any).id}/stream`,
        } as Track;
      }
      const cand = item as ExternalTrackCandidate;
      const host = apiClient.getHost() || '';
      const safeId = cand.sourceId && cand.sourceId.startsWith('saavn_')
        ? cand.sourceId
        : `import_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`;
      const art = cand.artwork || coverUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80';
      const qTitle = encodeURIComponent(cand.title || '');
      const qArtist = encodeURIComponent(cand.artist || '');
      return {
        id: safeId,
        title: cand.title || 'Unknown Title',
        artist: cand.artist || 'Unknown Artist',
        album: cand.album || title,
        artwork: art,
        artworkUrl: art,
        duration: cand.duration || 180,
        genre: 'Soundtrack',
        isOnline: true,
        codec: 'AAC',
        bitrate: 320,
        qualityTier: 'HIGH',
        audioUrl: `${host}/api/v1/tracks/online/${safeId}/stream?title=${qTitle}&artist=${qArtist}`,
      } as Track;
    });

    const trackIds = tracks.map((t) => t.id);
    const resolvedCover =
      coverUrl ||
      tracks[0]?.artworkUrl ||
      tracks[0]?.artwork ||
      'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80';

    return await useLibraryStore
      .getState()
      .createPlaylist(title, description, trackIds, resolvedCover, tracks);
  }

  /**
   * High-level 1-click import that preserves 100% of songs in the playlist,
   * performs fast background catalog enhancement, and persists immediately to SQLite.
   */
  public async importAndSaveAll(
    parsed: ParsedExternalPlaylist,
    existingMatches?: MatchResultItem[],
    onProgress?: (progress: MatchProgress) => void
  ): Promise<Playlist> {
    if (!parsed || !parsed.tracks || parsed.tracks.length === 0) {
      throw new Error('No tracks found in the playlist to import.');
    }

    const matchedItems = existingMatches || [];

    const allPlayableTracks = this.convertCandidatesToTracks(
      parsed.tracks,
      parsed.title,
      parsed.coverUrl,
      matchedItems
    );

    const desc =
      parsed.description ||
      `Imported from ${parsed.platform.toUpperCase()} (${allPlayableTracks.length} tracks)`;

    return await this.saveImportedPlaylist(
      parsed.title,
      desc,
      parsed.coverUrl || '',
      allPlayableTracks
    );
  }

  // --- Private Fallback Parsers ---

  private parseRawText(text: string): ParsedExternalPlaylist {
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));

    const tracks: ExternalTrackCandidate[] = lines.map((line) => {
      // Check format: "Artist - Title" or "Title - Artist" or "Title by Artist" or CSV
      const hyphenParts = line.split(/\s+[-–—]\s+/);
      if (hyphenParts.length >= 2) {
        return {
          title: hyphenParts[1].trim(),
          artist: hyphenParts[0].trim(),
        };
      }

      const byParts = line.split(/\s+by\s+/i);
      if (byParts.length >= 2) {
        return {
          title: byParts[0].trim(),
          artist: byParts[1].trim(),
        };
      }

      const commaParts = line.split(',');
      if (commaParts.length >= 2) {
        return {
          title: commaParts[0].trim(),
          artist: commaParts[1].trim(),
        };
      }

      return {
        title: line,
        artist: '',
      };
    });

    return {
      platform: 'text',
      title: 'Imported Playlist',
      description: `Imported from text list (${tracks.length} tracks)`,
      totalTracks: tracks.length,
      tracks,
    };
  }

  private findSpotifyEntity(data: any): any {
    if (!data || typeof data !== 'object') return null;
    if (data.trackList || (data.type && ['playlist', 'album', 'track'].includes(data.type))) {
      return data;
    }
    for (const val of Object.values(data)) {
      const found = this.findSpotifyEntity(val);
      if (found) return found;
    }
    return null;
  }

  private async clientFallbackJioSaavn(url: string): Promise<ParsedExternalPlaylist> {
    try {
      // Check if song
      if (url.includes('/song/')) {
        const songMatch = url.match(/\/song\/[^/]+\/([a-zA-Z0-9_,]+)/);
        if (songMatch) {
          const songToken = songMatch[1];
          const apiUrl = `https://www.jiosaavn.com/api.php?__call=webapi.get&_format=json&_marker=0&api_version=4&ctx=web6dot0&type=song&token=${encodeURIComponent(
            songToken
          )}`;
          const res = await fetch(apiUrl);
          if (res.ok) {
            const s = await res.json();
            const title = s.title || s.song || 'JioSaavn Track';
            const artist = s.subtitle || s.more_info?.primary_artists || '';
            const coverUrl = (s.image || '').replace('150x150.jpg', '500x500.jpg');
            return {
              platform: 'jiosaavn',
              title,
              description: `Imported from JioSaavn (${artist})`,
              coverUrl,
              totalTracks: 1,
              tracks: [
                {
                  title,
                  artist,
                  duration: parseInt(s.duration || '0', 10),
                  artwork: coverUrl,
                  sourceId: s.id || '',
                },
              ],
            };
          }
        }
      }

      let token = '';
      const tokenMatch = url.match(/(?:featured|playlist)\/[^/]+\/([a-zA-Z0-9_,]+)/);
      if (tokenMatch) {
        token = tokenMatch[1];
      } else {
        const shortMatch = url.match(/\/s\/playlist\/([a-zA-Z0-9_,]+)/);
        if (shortMatch) token = shortMatch[1];
      }

      if (token) {
        const apiUrl = `https://www.jiosaavn.com/api.php?__call=webapi.get&_format=json&_marker=0&api_version=4&ctx=web6dot0&type=playlist&token=${encodeURIComponent(
          token
        )}`;
        const res = await fetch(apiUrl);
        if (res.ok) {
          const json = await res.json();
          const listId = json.id;
          if (listId) {
            const listUrl = `https://www.jiosaavn.com/api.php?__call=playlist.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&listid=${listId}`;
            const listRes = await fetch(listUrl);
            if (listRes.ok) {
              const listJson = await listRes.json();
              const songs = listJson.list || listJson.songs || [];
              return {
                platform: 'jiosaavn',
                title: listJson.title || listJson.listname || 'JioSaavn Playlist',
                description: 'Imported from JioSaavn',
                coverUrl: (listJson.image || '').replace('150x150.jpg', '500x500.jpg'),
                totalTracks: songs.length,
                tracks: songs.map((s: any) => ({
                  title: s.title || s.song || '',
                  artist: s.subtitle || s.more_info?.primary_artists || '',
                  duration: parseInt(s.duration || '0', 10),
                  artwork: (s.image || '').replace('150x150.jpg', '500x500.jpg'),
                  sourceId: s.id || '',
                })),
              };
            }
          }
        }
      }
    } catch (err) {
      console.warn('[PlaylistImportService] clientFallbackJioSaavn error:', err);
    }
    return {
      platform: 'jiosaavn',
      title: 'JioSaavn Playlist',
      description: 'Could not fetch tracks',
      totalTracks: 0,
      tracks: [],
    };
  }

  private async clientFallbackSpotify(url: string): Promise<ParsedExternalPlaylist> {
    try {
      let entityType: 'playlist' | 'album' | 'track' = 'playlist';
      let id = '';
      const match = url.match(/(?:playlist|album|track)[/:]([a-zA-Z0-9]+)/);
      if (match) {
        id = match[1];
        if (url.includes('/album/')) entityType = 'album';
        else if (url.includes('/track/')) entityType = 'track';
      }

      if (id) {
        // 1. Try Spotify Embed with __NEXT_DATA__
        try {
          const embedUrl = `https://open.spotify.com/embed/${entityType}/${id}`;
          const res = await fetch(embedUrl);
          if (res.ok) {
            const html = await res.text();
            const marker = 'id="__NEXT_DATA__"';
            if (html.includes(marker)) {
              let start = html.indexOf(marker);
              start = html.indexOf('>', start) + 1;
              const end = html.indexOf('</script>', start);
              if (start > 0 && end > start) {
                const nextData = JSON.parse(html.substring(start, end));
                const entity =
                  nextData?.props?.pageProps?.state?.data?.entity ||
                  this.findSpotifyEntity(nextData);

                if (entity) {
                  const title = entity.name || entity.title || 'Spotify Playlist';
                  const coverUrl =
                    entity.coverArt?.sources?.[0]?.url ||
                    entity.visualIdentity?.image?.[0]?.url ||
                    '';
                  const rawTrackList = entity.trackList;
                  const tracks: ExternalTrackCandidate[] = [];

                  if (Array.isArray(rawTrackList) && rawTrackList.length > 0) {
                    for (const t of rawTrackList) {
                      let artist = t.subtitle || '';
                      if (!artist && Array.isArray(t.artists)) {
                        artist = t.artists.map((a: any) => a.name).filter(Boolean).join(', ');
                      }
                      tracks.push({
                        title: t.title || t.name || '',
                        artist,
                        duration: Math.round((t.duration || 0) / 1000),
                        artwork: coverUrl,
                        sourceId: t.uri || '',
                      });
                    }
                  } else if (entityType === 'track' || entity.type === 'track') {
                    let artist = entity.subtitle || '';
                    if (!artist && Array.isArray(entity.artists)) {
                      artist = entity.artists.map((a: any) => a.name).filter(Boolean).join(', ');
                    }
                    tracks.push({
                      title,
                      artist,
                      duration: Math.round((entity.duration || 0) / 1000),
                      artwork: coverUrl,
                      sourceId: entity.uri || '',
                    });
                  }

                  if (tracks.length > 0) {
                    return {
                      platform: 'spotify',
                      title,
                      description: `Imported from Spotify (${tracks.length} tracks)`,
                      coverUrl,
                      totalTracks: tracks.length,
                      tracks,
                    };
                  }
                }
              }
            }
          }
        } catch (embedErr) {
          console.warn('[PlaylistImportService] Spotify embed parse failed, trying oEmbed:', embedErr);
        }

        // 2. Fallback to Spotify oEmbed ONLY IF entityType === 'track' (never for playlist/album)
        if (entityType === 'track') {
          const oEmbedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`;
          const res = await fetch(oEmbedUrl);
          if (res.ok) {
            const json = await res.json();
            const title = json.title || 'Spotify Track';
            const coverUrl = json.thumbnail_url || '';
            const author = json.author_name || '';
            return {
              platform: 'spotify',
              title,
              description: `Imported from Spotify (${author})`,
              coverUrl,
              totalTracks: 1,
              tracks: [
                {
                  title,
                  artist: author,
                  duration: 0,
                  artwork: coverUrl,
                },
              ],
            };
          }
        }
      }
    } catch (err) {
      console.warn('[PlaylistImportService] clientFallbackSpotify error:', err);
    }
    return {
      platform: 'spotify',
      title: 'Spotify Playlist',
      description: 'Could not fetch Spotify tracks',
      totalTracks: 0,
      tracks: [],
    };
  }

  private async clientFallbackYouTube(url: string): Promise<ParsedExternalPlaylist> {
    try {
      // 1. If playlist, try fetching playlist page
      const listMatch = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
      if (listMatch) {
        const listId = listMatch[1];
        try {
          const plUrl = `https://www.youtube.com/playlist?list=${listId}`;
          const res = await fetch(plUrl);
          if (res.ok) {
            const html = await res.text();
            const marker = 'ytInitialData = ';
            const start = html.indexOf(marker);
            if (start !== -1) {
              let end = html.indexOf(';</script>', start);
              if (end === -1) end = html.indexOf('</script>', start);
              if (end > start) {
                const jsonStr = html.substring(start + marker.length, end);
                const data = JSON.parse(jsonStr);
                const tracks: ExternalTrackCandidate[] = [];
                const extractYt = (obj: any) => {
                  if (!obj || typeof obj !== 'object') return;
                  if (obj.lockupViewModel) {
                    const lm = obj.lockupViewModel;
                    const meta = lm.metadata?.lockupMetadataViewModel;
                    const title = meta?.title?.content;
                    const artist = meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || '';
                    if (title) tracks.push({ title, artist, duration: 0 });
                  }
                  if (obj.playlistVideoRenderer) {
                    const p = obj.playlistVideoRenderer;
                    const title = p.title?.runs?.[0]?.text || p.title?.simpleText;
                    const artist = p.shortBylineText?.runs?.[0]?.text || '';
                    const duration = parseInt(p.lengthSeconds || '0', 10);
                    if (title) tracks.push({ title, artist, duration });
                  }
                  if (obj.musicResponsiveListItemRenderer) {
                    const m = obj.musicResponsiveListItemRenderer;
                    const cols = m.flexColumns || [];
                    const title = cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text;
                    const artist = cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text || '';
                    if (title) tracks.push({ title, artist, duration: 0 });
                  }
                  for (const v of Object.values(obj)) {
                    extractYt(v);
                  }
                };
                extractYt(data);

                if (tracks.length > 0) {
                  return {
                    platform: 'youtube',
                    title: 'YouTube Playlist',
                    description: `Imported from YouTube (${tracks.length} tracks)`,
                    totalTracks: tracks.length,
                    tracks,
                  };
                }
              }
            }
          }
        } catch (ytErr) {
          console.warn('[PlaylistImportService] YouTube playlist fetch error:', ytErr);
        }
      }

      // 2. Fallback to YouTube oEmbed ONLY IF single video (never for playlist with list=)
      if (!listMatch) {
        const oEmbedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
        const res = await fetch(oEmbedUrl);
        if (res.ok) {
          const json = await res.json();
          const title = json.title || 'YouTube Track';
          const cover = json.thumbnail_url || '';
          const author = json.author_name || '';
          return {
            platform: 'youtube',
            title,
            description: `Imported from YouTube (${author})`,
            coverUrl: cover,
            totalTracks: 1,
            tracks: [
              {
                title,
                artist: author,
                artwork: cover,
                duration: 0,
              },
            ],
          };
        }
      }
    } catch (err) {
      console.warn('[PlaylistImportService] clientFallbackYouTube error:', err);
    }
    return {
      platform: 'youtube',
      title: 'YouTube Playlist',
      description: 'Could not fetch YouTube tracks',
      totalTracks: 0,
      tracks: [],
    };
  }
}

export const playlistImportService = new PlaylistImportService();
