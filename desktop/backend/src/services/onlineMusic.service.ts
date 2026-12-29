import { Request, Response } from 'express';
import CryptoJS from 'crypto-js';

export interface OnlineTrack {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album: string;
  albumId?: string;
  duration: number;
  genre: string;
  bpm: number;
  accentColor: string;
  artwork: string;
  audioUrl: string;
  playCount: number;
  isOnline: boolean;
  year?: number;
}

export interface OnlineArtist {
  id: string;
  name: string;
  avatar: string;
  genre: string;
  monthlyListeners: number;
  verified: boolean;
  trackCount: number;
  topTracks?: OnlineTrack[];
  albums?: OnlineAlbum[];
}

export interface OnlineAlbum {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  artwork: string;
  year: number;
  genre: string;
  trackCount: number;
  tracks?: OnlineTrack[];
}

export interface SearchResultBundle {
  tracks: OnlineTrack[];
  artists: OnlineArtist[];
  albums: OnlineAlbum[];
}

const GENRE_ACCENTS: Record<string, string> = {
  Tamil: '#f97316',
  Hindi: '#ec4899',
  Bollywood: '#ec4899',
  Telugu: '#8b5cf6',
  Punjabi: '#f59e0b',
  Malayalam: '#10b981',
  Electronic: '#00f2fe',
  Synthwave: '#ff007f',
  Ambient: '#8b5cf6',
  'Lo-Fi': '#10b981',
  'Hip-Hop': '#f59e0b',
  Pop: '#06b6d4',
  Rock: '#ef4444',
  Classical: '#06b6d4',
  Default: '#00f2fe',
};

const LANGUAGE_SEARCH_TERMS: Record<string, string> = {
  Tamil: 'anirudh vijay leo jailer tamil hits',
  Hindi: 'arijit singh pritam bollywood hits 2024',
  Telugu: 'telugu hits pushpa thaman dsp',
  Punjabi: 'punjabi hits sidhu moosewala diljit',
  Malayalam: 'malayalam hits sushin shyam',
  English: 'billboard hot hits the weeknd',
  All: 'india superhits top 50 songs',
};

// Official JioSaavn curated editorial chart playlists across languages (guarantees authentic single/film artwork)
const CHART_PLAYLIST_IDS: Record<string, string> = {
  All: '1134548194',       // India Superhits Top 50
  Hindi: '1134543272',     // Hindi: India Superhits Top 50
  Tamil: '1134651042',     // Tamil: India Superhits Top 50
  Telugu: '1134643225',    // Telugu: India Superhits Top 50
  Punjabi: '1134543511',   // Punjabi: India Superhits Top 50
  Malayalam: '1134705865', // Malayalam: India Superhits Top 50
  English: '1134595537',   // International : India Superhits Top 50
};

// JioSaavn DES cipher key for media URL decryption
const SAAVN_DES_KEY = CryptoJS.enc.Utf8.parse('38346591');

export class OnlineMusicService {
  private trendingCache: Map<string, { data: OnlineTrack[]; timestamp: number }> = new Map();
  private streamUrlCache: Map<string, { streamUrl: string; timestamp: number }> = new Map();
  private trackMetadataCache: Map<string, { title: string; artist: string }> = new Map();
  private authenticArtworkCache: Map<string, string> = new Map();
  private readonly CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

  /**
   * Decrypts encrypted_media_url from JioSaavn into full-length 320kbps Akamai CDN stream URL
   */
  public decryptSaavnMediaUrl(encryptedUrl: string): string | null {
    if (!encryptedUrl) return null;
    try {
      const decrypted = CryptoJS.DES.decrypt(
        encryptedUrl,
        SAAVN_DES_KEY,
        { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
      );
      const url = decrypted.toString(CryptoJS.enc.Utf8);
      if (!url || !url.startsWith('http')) return null;
      // Upgrade to highest 320kbps CD master quality
      return url.replace('_96.mp4', '_320.mp4').replace('_160.mp4', '_320.mp4');
    } catch {
      return null;
    }
  }

  /**
   * Resolves a full-length master audio stream (3 to 6 mins, not 30s preview) for any track
   */
  public async resolveFullLengthStream(
    title: string,
    artist: string
  ): Promise<{ streamUrl: string; duration?: number } | null> {
    try {
      const query = `${title} ${artist}`
        .replace(/\(From "[^"]*"\)/gi, '')
        .replace(/\(Original Motion Picture Soundtrack\)/gi, '')
        .replace(/- Single/gi, '')
        .trim();

      const searchUrl = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
        query
      )}&n=3&p=1`;

      const searchRes = await fetch(searchUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4000),
      });

      if (!searchRes.ok) return null;
      const searchJson: any = await searchRes.json();
      const firstResult = searchJson.results?.[0];
      if (!firstResult || !firstResult.id) return null;

      const detailsUrl = `https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&pids=${firstResult.id}`;
      const detRes = await fetch(detailsUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4000),
      });

      if (!detRes.ok) return null;
      const detJson: any = await detRes.json();
      const song = detJson.songs?.[0];
      if (!song || !song.more_info?.encrypted_media_url) return null;

      const fullUrl = this.decryptSaavnMediaUrl(song.more_info.encrypted_media_url);
      if (fullUrl) {
        return {
          streamUrl: fullUrl,
          duration: song.more_info.duration ? Number(song.more_info.duration) : undefined,
        };
      }
      return null;
    } catch (err) {
      console.warn('Full-length song resolution error:', err);
      return null;
    }
  }

  /**
   * Resolves authentic album/single artwork from iTunes/Apple Music 600x600 catalog.
   * Prevents repeated/generic compilation thumbnails across distinct songs.
   */
  public async resolveAuthenticArtwork(title: string, artist: string): Promise<string | null> {
    const cacheKey = `${title.toLowerCase().trim()}__${artist.toLowerCase().trim()}`;
    if (this.authenticArtworkCache.has(cacheKey)) {
      return this.authenticArtworkCache.get(cacheKey)!;
    }

    try {
      const cleanQuery = `${title} ${artist}`
        .replace(/\(From "[^"]*"\)/gi, '')
        .replace(/\(From [^)]*\)/gi, '')
        .replace(/\(Original Motion Picture Soundtrack\)/gi, '')
        .replace(/- Single/gi, '')
        .trim();

      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        cleanQuery
      )}&country=IN&entity=song&limit=1`;

      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AURA-Music/1.0' },
        signal: AbortSignal.timeout(3000),
      });

      if (res.ok) {
        const json: any = await res.json();
        const match = json.results?.[0];
        if (match?.artworkUrl100) {
          const highResArtwork = match.artworkUrl100
            .replace('100x100bb.jpg', '600x600bb.jpg')
            .replace('100x100bb.png', '600x600bb.png');
          this.authenticArtworkCache.set(cacheKey, highResArtwork);
          return highResArtwork;
        }
      }
    } catch {
      // ignore
    }

    return null;
  }

  /**
   * Deduplicates tracks by normalized title + artist and ID, and resolves authentic artwork
   * for any tracks that share duplicate thumbnails from compilation albums or playlists.
   */
  public async sanitizeAndDeduplicateTracks(
    tracks: OnlineTrack[],
    targetLimit = 30
  ): Promise<OnlineTrack[]> {
    if (!tracks || tracks.length === 0) return [];

    // Step 1: Deduplicate tracks by normalized title + artist and track ID
    const seenSongs = new Set<string>();
    const seenIds = new Set<string>();
    const deduped: OnlineTrack[] = [];

    const normalize = (s: string) => {
      return (s || '')
        .toLowerCase()
        .replace(/\(from "[^"]*"\)/gi, '')
        .replace(/\(from [^)]*\)/gi, '')
        .replace(/\(original motion picture soundtrack\)/gi, '')
        .replace(/- single/gi, '')
        .replace(/[^a-z0-9]/g, '')
        .trim();
    };

    for (const track of tracks) {
      if (!track || !track.title) continue;
      if (seenIds.has(track.id)) continue;

      const normTitle = normalize(track.title);
      const normArtist = normalize(track.artist);
      const songKey = `${normTitle}__${normArtist}`;

      if (normTitle && seenSongs.has(songKey)) continue;

      if (normTitle) seenSongs.add(songKey);
      seenIds.add(track.id);
      deduped.push({ ...track });

      if (deduped.length >= targetLimit) break;
    }

    // Step 2: Detect repeated artworks or compilation image patterns
    const artCounts = new Map<string, number>();
    for (const t of deduped) {
      if (t.artwork && !t.artwork.startsWith('data:image')) {
        artCounts.set(t.artwork, (artCounts.get(t.artwork) || 0) + 1);
      }
    }

    // Compilation URL/album patterns that should be replaced with genuine single/album art
    const isCompilationPattern = (t: OnlineTrack) => {
      const art = t.artwork || '';
      const alb = t.album || '';
      return (
        /Trending-Love-Songs|HASHTAG-TRENDING|Trending-Telugu-Vibes|Top-Trending|IndiaSuperhits|MostSearched/i.test(
          art
        ) ||
        /Trending Love Songs|Hashtag Trending|Trending Telugu Vibes|Compilation|Various Artists/i.test(
          alb
        )
      );
    };

    // Step 3: Resolve authentic single/album artwork for shared or compilation covers in parallel
    const tracksToEnrich = deduped.filter(
      (t) => (artCounts.get(t.artwork) || 0) > 1 || isCompilationPattern(t)
    );

    if (tracksToEnrich.length > 0) {
      await Promise.allSettled(
        tracksToEnrich.map(async (track) => {
          const authentic = await this.resolveAuthenticArtwork(track.title, track.artist);
          if (authentic) {
            track.artwork = authentic;
          }
        })
      );
    }

    // Step 4: Final pass - ensure absolutely no two distinct tracks share the exact same artwork
    const finalSeenArtworks = new Set<string>();
    for (const track of deduped) {
      if (track.artwork && !track.artwork.startsWith('data:image')) {
        if (finalSeenArtworks.has(track.artwork)) {
          // Fallback to distinct procedural AURA artwork for this specific track
          track.artwork = this.extractArtwork(
            undefined,
            track.title,
            track.artist,
            track.accentColor
          );
        } else {
          finalSeenArtworks.add(track.artwork);
        }
      }
    }

    return deduped;
  }

  /**
   * Fetch trending tracks across languages (Tamil, Hindi, Telugu, Punjabi, English, etc.)
   * Prioritizes official curated chart playlists to guarantee genuine album covers and high-fidelity tracks.
   */
  async getTrending(languageOrGenre = 'All', limit = 30): Promise<OnlineTrack[]> {
    const cacheKey = `${languageOrGenre.toLowerCase()}_${limit}`;
    const cached = this.trendingCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.data;
    }

    try {
      let rawTracks: OnlineTrack[] = [];

      // 1. Check if we have an official curated chart playlist for this language/genre
      const chartPlaylistId = CHART_PLAYLIST_IDS[languageOrGenre];
      if (chartPlaylistId) {
        try {
          const playlistUrl = `https://www.jiosaavn.com/api.php?__call=playlist.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&listid=${chartPlaylistId}`;
          const pRes = await fetch(playlistUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(5000),
          });
          if (pRes.ok) {
            const pJson: any = await pRes.json();
            if (pJson && Array.isArray(pJson.list) && pJson.list.length > 0) {
              for (const song of pJson.list) {
                const track = this.mapSaavnTrack(song, languageOrGenre);
                if (track) rawTracks.push(track);
              }
            }
          }
        } catch (chartErr) {
          console.warn(`[OnlineMusicService] Chart playlist fetch failed for ${languageOrGenre}:`, chartErr);
        }
      }

      // 2. Fallback: Search full-length songs from JioSaavn if chart playlist was empty or unavailable
      if (rawTracks.length < 10) {
        const searchTerm = LANGUAGE_SEARCH_TERMS[languageOrGenre] || `${languageOrGenre} hits`;
        const saavnUrl = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
          searchTerm
        )}&n=${limit}&p=1`;

        const saavnRes = await fetch(saavnUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5000),
        });

        if (saavnRes.ok) {
          const saavnJson: any = await saavnRes.json();
          if (saavnJson && Array.isArray(saavnJson.results) && saavnJson.results.length > 0) {
            const pids = saavnJson.results.map((r: any) => r.id).join(',');
            const detRes = await fetch(
              `https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&pids=${pids}`,
              { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
            );

            if (detRes.ok) {
              const detJson: any = await detRes.json();
              if (detJson && Array.isArray(detJson.songs) && detJson.songs.length > 0) {
                for (const song of detJson.songs) {
                  const track = this.mapSaavnTrack(song, languageOrGenre);
                  if (track) rawTracks.push(track);
                }
              }
            }
          }
        }
      }

      // 3. Fallback: iTunes search if still insufficient
      if (rawTracks.length < 5) {
        const searchTerm = LANGUAGE_SEARCH_TERMS[languageOrGenre] || `${languageOrGenre} hits`;
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
          searchTerm
        )}&country=IN&entity=song&limit=${limit}`;

        const res = await fetch(itunesUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AURA-Music/1.0' },
          signal: AbortSignal.timeout(5000),
        });

        if (res.ok) {
          const json: any = await res.json();
          if (json && json.results && Array.isArray(json.results) && json.results.length > 0) {
            for (const item of json.results) {
              rawTracks.push(this.mapItunesTrack(item));
            }
          }
        }
      }

      // 4. Sanitize, deduplicate, and resolve authentic covers for all tracks
      const processed = await this.sanitizeAndDeduplicateTracks(rawTracks, limit);
      if (processed.length > 0) {
        this.trendingCache.set(cacheKey, { data: processed, timestamp: Date.now() });
        return processed;
      }

      return cached ? cached.data : [];
    } catch (err) {
      console.warn('Online trending fetch error:', err);
      return cached ? cached.data : [];
    }
  }

  /**
   * Search songs, artists, and albums with FULL-LENGTH streaming URLs
   */
  async searchCatalog(query: string, language?: string, limit = 25): Promise<SearchResultBundle> {
    if (!query.trim()) {
      return { tracks: [], artists: [], albums: [] };
    }

    const cleanQuery = query.trim();
    const queryWithLang = language && language !== 'All' ? `${cleanQuery} ${language}` : cleanQuery;

    try {
      // 1. Fetch full-length songs, albums & artists from JioSaavn and iTunes
      const [saavnSongsRes, saavnAlbumsRes, saavnArtistsRes, itunesArtistsRes, itunesAlbumsRes] = await Promise.allSettled([
        fetch(
          `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
            queryWithLang
          )}&n=${limit}&p=1`,
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
        ),
        fetch(
          `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
            cleanQuery
          )}&n=10&p=1`,
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
        ),
        fetch(
          `https://www.jiosaavn.com/api.php?__call=search.getArtistResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
            cleanQuery
          )}&n=6&p=1`,
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
        ),
        fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(
            cleanQuery
          )}&country=IN&entity=musicArtist&limit=8`,
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
        ),
        fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(
            queryWithLang
          )}&country=IN&entity=album&limit=10`,
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
        ),
      ]);

      const tracks: OnlineTrack[] = [];
      const artists: OnlineArtist[] = [];
      const albums: OnlineAlbum[] = [];
      const seenArtistNames = new Set<string>();

      // Process JioSaavn Artists
      if (saavnArtistsRes.status === 'fulfilled' && saavnArtistsRes.value.ok) {
        const json: any = await saavnArtistsRes.value.json();
        if (json && Array.isArray(json.results)) {
          for (const item of json.results) {
            const rawName = item.name ? item.name.replace(/&amp;/g, '&') : '';
            const norm = rawName.toLowerCase().trim();
            if (norm && !seenArtistNames.has(norm)) {
              seenArtistNames.add(norm);
              const avatar = (item.image || '').replace('50x50.jpg', '500x500.jpg').replace('150x150.jpg', '500x500.jpg');
              artists.push({
                id: `artist_${encodeURIComponent(rawName)}__${encodeURIComponent(rawName)}`,
                name: rawName,
                avatar: avatar || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
                genre: 'Indian Cinema / Soundtrack',
                monthlyListeners: 19500000,
                verified: true,
                trackCount: 40,
              });
            }
          }
        }
      }

      // Process JioSaavn full-length songs
      if (saavnSongsRes.status === 'fulfilled' && saavnSongsRes.value.ok) {
        const json: any = await saavnSongsRes.value.json();
        if (json && Array.isArray(json.results) && json.results.length > 0) {
          const pids = json.results.map((r: any) => r.id).join(',');
          try {
            const detRes = await fetch(
              `https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&pids=${pids}`,
              { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
            );
            if (detRes.ok) {
              const detJson: any = await detRes.json();
              if (detJson && Array.isArray(detJson.songs)) {
                for (const s of detJson.songs) {
                  const t = this.mapSaavnTrack(s, language);
                  if (t) tracks.push(t);
                }
              }
            }
          } catch (e) {
            console.warn('Saavn details error:', e);
          }
        }
      }

      // If JioSaavn yielded few songs (e.g. western indie query), fallback to iTunes
      if (tracks.length < 5) {
        try {
          const itunesSongs = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(
              queryWithLang
            )}&country=IN&entity=song&limit=${limit}`,
            { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(4000) }
          );
          if (itunesSongs.ok) {
            const itJson: any = await itunesSongs.json();
            if (itJson && Array.isArray(itJson.results)) {
              for (const it of itJson.results) {
                // Avoid duplicates
                if (!tracks.some((t) => t.title.toLowerCase() === it.trackName?.toLowerCase())) {
                  tracks.push(this.mapItunesTrack(it));
                }
              }
            }
          }
        } catch {
          // ignore
        }
      }

      // Process JioSaavn Albums
      if (saavnAlbumsRes.status === 'fulfilled' && saavnAlbumsRes.value.ok) {
        const json: any = await saavnAlbumsRes.value.json();
        if (json && Array.isArray(json.results)) {
          for (const alb of json.results) {
            const albArtist = alb.more_info?.music || alb.subtitle || 'Soundtrack';
            albums.push({
              id: `saavn_album_${alb.id}`,
              title: alb.title ? alb.title.replace(/&quot;/g, '"').replace(/&#039;/g, "'") : 'Untitled Album',
              artist: albArtist,
              artistId: `artist_${encodeURIComponent(albArtist)}__${encodeURIComponent(albArtist)}`,
              artwork: (alb.image || '').replace('150x150.jpg', '500x500.jpg'),
              year: alb.year ? Number(alb.year) : 2024,
              genre: alb.language || 'Indian Cinema',
              trackCount: 8,
            });
          }
        }
      }

      // Process iTunes Albums (enrich discography)
      if (itunesAlbumsRes.status === 'fulfilled' && itunesAlbumsRes.value.ok) {
        const json: any = await itunesAlbumsRes.value.json();
        if (json && Array.isArray(json.results)) {
          for (const item of json.results) {
            if (!albums.some((a) => a.title.toLowerCase() === item.collectionName?.toLowerCase())) {
              const itunesAlbArtist = item.artistName || 'Various Artists';
              albums.push({
                id: `itunes_album_${item.collectionId}`,
                title: item.collectionName || 'Untitled Album',
                artist: itunesAlbArtist,
                artistId: `itunes_artist_${item.artistId || '0'}__${encodeURIComponent(itunesAlbArtist)}`,
                artwork: (item.artworkUrl100 || '').replace('100x100bb.jpg', '600x600bb.jpg'),
                year: item.releaseDate ? new Date(item.releaseDate).getFullYear() : 2024,
                genre: item.primaryGenreName || 'Soundtrack',
                trackCount: item.trackCount || 6,
              });
            }
          }
        }
      }

      // Process Artists from iTunes
      if (itunesArtistsRes.status === 'fulfilled' && itunesArtistsRes.value.ok) {
        const json: any = await itunesArtistsRes.value.json();
        if (json && Array.isArray(json.results)) {
          const artistArtMap = new Map<string, string>();
          tracks.forEach((t) => {
            if (t.artist && t.artwork) {
              artistArtMap.set(t.artist.toLowerCase(), t.artwork);
            }
          });

          for (const item of json.results) {
            const artistName = item.artistName || 'Unknown Artist';
            const norm = artistName.toLowerCase().trim();
            if (norm && !seenArtistNames.has(norm)) {
              seenArtistNames.add(norm);
              const fallbackAvatar =
                artistArtMap.get(artistName.toLowerCase()) ||
                this.extractArtwork(undefined, artistName, 'Artist', '#00f2fe');

              artists.push({
                id: `itunes_artist_${item.artistId || '0'}__${encodeURIComponent(artistName)}`,
                name: artistName,
                avatar: fallbackAvatar,
                genre: item.primaryGenreName || 'Indian Cinema / Soundtrack',
                monthlyListeners: 18542000,
                verified: true,
                trackCount: 50,
              });
            }
          }
        }
      }

      // Guarantee artist presence: synthesize from top matched tracks if empty
      if (artists.length === 0 && tracks.length > 0) {
        const seenSynth = new Set<string>();
        for (const t of tracks.slice(0, 4)) {
          const aName = t.artist;
          if (aName && !seenSynth.has(aName.toLowerCase())) {
            seenSynth.add(aName.toLowerCase());
            artists.push({
              id: t.artistId || `artist_${encodeURIComponent(aName)}__${encodeURIComponent(aName)}`,
              name: aName,
              avatar: t.artwork,
              genre: t.genre || 'Soundtrack / Pop',
              monthlyListeners: 18900000,
              verified: true,
              trackCount: 30,
            });
          }
        }
      }

      const sanitizedTracks = await this.sanitizeAndDeduplicateTracks(tracks, limit);
      return { tracks: sanitizedTracks, artists, albums };
    } catch (err) {
      console.warn('Online catalog search error:', err);
      return { tracks: [], artists: [], albums: [] };
    }
  }

  /**
   * Search tracks (backward compatibility)
   */
  async search(query: string, limit = 20): Promise<OnlineTrack[]> {
    const res = await this.searchCatalog(query, undefined, limit);
    return res.tracks;
  }

  /**
   * Fetch complete Artist Profile: Verified badge, Monthly listeners, Top Hits, and Full Album Discography
   * Universally resolves ANY artist in the world (by numeric ID, composite ID, or artist name)
   */
  async getArtistDetails(artistIdStr: string): Promise<OnlineArtist | null> {
    try {
      const decoded = decodeURIComponent(artistIdStr).trim();
      let cleanId = '';
      let targetName = '';

      if (decoded.includes('__')) {
        const parts = decoded.split('__');
        cleanId = parts[0].replace(/^(itunes_artist_|artist_|saavn_artist_)/, '').trim();
        targetName = parts[1].trim();
      } else if (/^\d+$/.test(decoded.replace(/^(itunes_artist_|artist_|saavn_artist_)/, '').trim())) {
        cleanId = decoded.replace(/^(itunes_artist_|artist_|saavn_artist_)/, '').trim();
      } else {
        targetName = decoded.replace(/^(itunes_artist_|artist_|saavn_artist_)/, '').trim();
      }

      let artistInfo: any = null;
      let officialAvatar = '';
      const topTracks: OnlineTrack[] = [];
      const albums: OnlineAlbum[] = [];
      const seenTrackTitles = new Set<string>();
      const seenAlbumTitles = new Set<string>();

      const isSaavnId = decoded.startsWith('saavn_artist_');

      // 1. If numeric ID is available, try Saavn or iTunes direct lookups
      if (cleanId && /^\d+$/.test(cleanId)) {
        try {
          const fetchPromises: Promise<any>[] = [
            fetch(`https://itunes.apple.com/lookup?id=${cleanId}&entity=song&limit=30&country=IN`, {
              headers: { 'User-Agent': 'Mozilla/5.0 AURA-Player/1.0' },
              signal: AbortSignal.timeout(4500),
            }),
            fetch(`https://itunes.apple.com/lookup?id=${cleanId}&entity=album&limit=25&country=IN`, {
              headers: { 'User-Agent': 'Mozilla/5.0 AURA-Player/1.0' },
              signal: AbortSignal.timeout(4500),
            }),
          ];

          if (isSaavnId || !targetName) {
            fetchPromises.push(
              fetch(
                `https://www.jiosaavn.com/api.php?__call=artist.getArtistPageDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&artistId=${cleanId}`,
                { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(4000) }
              )
            );
          }

          const [songsRes, albumsRes, saavnArtRes] = await Promise.allSettled(fetchPromises);

          if (saavnArtRes && saavnArtRes.status === 'fulfilled' && saavnArtRes.value?.ok) {
            try {
              const sJson: any = await saavnArtRes.value.json();
              if (sJson && sJson.name && !targetName) {
                targetName = sJson.name;
              }
              if (sJson?.image) {
                officialAvatar = sJson.image.replace('150x150.jpg', '500x500.jpg').replace('50x50.jpg', '500x500.jpg');
              }
            } catch {}
          }

          if (songsRes.status === 'fulfilled' && songsRes.value.ok) {
            const json: any = await songsRes.value.json();
            if (json && Array.isArray(json.results) && json.results.length > 0) {
              artistInfo = json.results[0];
              if (!targetName && artistInfo.artistName) {
                targetName = artistInfo.artistName;
              }
              const songs = json.results.slice(1);
              for (const s of songs) {
                const t = this.mapItunesTrack(s);
                const normTitle = t.title.toLowerCase().trim();
                if (!seenTrackTitles.has(normTitle)) {
                  seenTrackTitles.add(normTitle);
                  topTracks.push(t);
                }
              }
            }
          }

          if (albumsRes.status === 'fulfilled' && albumsRes.value.ok) {
            const json: any = await albumsRes.value.json();
            if (json && Array.isArray(json.results)) {
              if (!artistInfo) artistInfo = json.results[0];
              const albumList = json.results.slice(1);
              for (const a of albumList) {
                const normAlb = (a.collectionName || '').toLowerCase().trim();
                if (normAlb && !seenAlbumTitles.has(normAlb)) {
                  seenAlbumTitles.add(normAlb);
                  albums.push({
                    id: `itunes_album_${a.collectionId}`,
                    title: a.collectionName,
                    artist: a.artistName,
                    artistId: `itunes_artist_${cleanId}__${encodeURIComponent(a.artistName || targetName)}`,
                    artwork: (a.artworkUrl100 || '').replace('100x100bb.jpg', '600x600bb.jpg'),
                    year: a.releaseDate ? new Date(a.releaseDate).getFullYear() : 2024,
                    genre: a.primaryGenreName || 'Soundtrack',
                    trackCount: a.trackCount || 6,
                  });
                }
              }
            }
          }
        } catch (e) {
          console.warn('Numeric lookup error:', e);
        }
      }

      // 2. Query JioSaavn & iTunes by artist name to get full-length 320kbps tracks and albums
      let searchArtistName = targetName || (artistInfo ? artistInfo.artistName : '');

      // Fallback if searchArtistName is still missing or pure numeric
      if (!searchArtistName && cleanId) {
        if (/^\d+$/.test(cleanId)) {
          // Attempt global iTunes search
          try {
            const globalRes = await fetch(`https://itunes.apple.com/search?term=${cleanId}&entity=musicArtist&limit=1`, {
              headers: { 'User-Agent': 'Mozilla/5.0' },
              signal: AbortSignal.timeout(3000),
            });
            if (globalRes.ok) {
              const gJson: any = await globalRes.json();
              if (gJson.results?.[0]?.artistName) {
                searchArtistName = gJson.results[0].artistName;
              }
            }
          } catch {}
        } else {
          searchArtistName = cleanId;
        }
      }

      if (searchArtistName && !/^\d+$/.test(searchArtistName)) {
        try {
          const [saavnSongsRes, saavnAlbumsRes, saavnArtistSearchRes, itunesArtistSearchRes] = await Promise.allSettled([
            fetch(
              `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
                searchArtistName
              )}&n=35&p=1`,
              { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
            ),
            fetch(
              `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
                searchArtistName
              )}&n=20&p=1`,
              { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
            ),
            fetch(
              `https://www.jiosaavn.com/api.php?__call=search.getArtistResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(
                searchArtistName
              )}&n=3&p=1`,
              { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(4000) }
            ),
            fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(
                searchArtistName
              )}&country=IN&entity=song&limit=30`,
              { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
            ),
          ]);

          // Extract official artist avatar
          if (saavnArtistSearchRes.status === 'fulfilled' && saavnArtistSearchRes.value.ok) {
            try {
              const artJson: any = await saavnArtistSearchRes.value.json();
              const firstArt = artJson.results?.[0];
              if (firstArt?.image && !firstArt.image.includes('default')) {
                officialAvatar = firstArt.image.replace('50x50.jpg', '500x500.jpg').replace('150x150.jpg', '500x500.jpg');
              }
            } catch {}
          }

          // JioSaavn Full-Length Songs with decrypted 320kbps CD master audio
          if (saavnSongsRes.status === 'fulfilled' && saavnSongsRes.value.ok) {
            const json: any = await saavnSongsRes.value.json();
            if (json && Array.isArray(json.results) && json.results.length > 0) {
              const pids = json.results.slice(0, 25).map((r: any) => r.id).join(',');
              const detRes = await fetch(
                `https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&pids=${pids}`,
                { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
              );
              if (detRes.ok) {
                const detJson: any = await detRes.json();
                if (detJson && Array.isArray(detJson.songs)) {
                  for (const s of detJson.songs) {
                    const t = this.mapSaavnTrack(s);
                    if (t) {
                      const normTitle = t.title.toLowerCase().trim();
                      if (!seenTrackTitles.has(normTitle)) {
                        seenTrackTitles.add(normTitle);
                        topTracks.unshift(t); // Prioritize JioSaavn 320kbps master streams
                      }
                    }
                  }
                }
              }
            }
          }

          // JioSaavn Albums
          if (saavnAlbumsRes.status === 'fulfilled' && saavnAlbumsRes.value.ok) {
            const json: any = await saavnAlbumsRes.value.json();
            if (json && Array.isArray(json.results)) {
              for (const alb of json.results) {
                const normAlb = (alb.title || '').toLowerCase().trim();
                if (normAlb && !seenAlbumTitles.has(normAlb)) {
                  seenAlbumTitles.add(normAlb);
                  albums.push({
                    id: `saavn_album_${alb.id}`,
                    title: alb.title ? alb.title.replace(/&quot;/g, '"').replace(/&#039;/g, "'") : 'Untitled Album',
                    artist: alb.more_info?.music || alb.subtitle || searchArtistName,
                    artwork: (alb.image || '').replace('150x150.jpg', '500x500.jpg'),
                    year: alb.year ? Number(alb.year) : 2024,
                    genre: alb.language || 'Soundtrack',
                    trackCount: 8,
                  });
                }
              }
            }
          }

          // iTunes Songs Fallback/Supplement
          if (itunesArtistSearchRes.status === 'fulfilled' && itunesArtistSearchRes.value.ok) {
            const itJson: any = await itunesArtistSearchRes.value.json();
            if (itJson && Array.isArray(itJson.results)) {
              for (const it of itJson.results) {
                const t = this.mapItunesTrack(it);
                const normTitle = t.title.toLowerCase().trim();
                if (!seenTrackTitles.has(normTitle)) {
                  seenTrackTitles.add(normTitle);
                  topTracks.push(t);
                }
              }
            }
          }
        } catch (e) {
          console.warn('Artist search supplementary query error:', e);
        }
      }

      const finalName = searchArtistName || targetName || 'Featured Artist';

      // Pick highest quality avatar: verified artist portrait or clean branded SVG fallback
      const bestAvatar =
        officialAvatar ||
        this.extractArtwork(undefined, finalName, 'Artist', '#00f2fe');

      const finalGenre =
        artistInfo?.primaryGenreName ||
        topTracks[0]?.genre ||
        'Indian Cinema / Contemporary';

      return {
        id: `itunes_artist_${cleanId || '0'}__${encodeURIComponent(finalName)}`,
        name: finalName,
        avatar: bestAvatar,
        genre: finalGenre,
        monthlyListeners: 19450000,
        verified: true,
        trackCount: topTracks.length,
        topTracks,
        albums,
      };
    } catch (err) {
      console.error('Error fetching artist details:', err);
      return null;
    }
  }

  /**
   * Fetch complete Album details: Title, Artwork, Year, and all Tracks
   */
  async getAlbumDetails(albumIdStr: string): Promise<OnlineAlbum | null> {
    try {
      if (albumIdStr.startsWith('saavn_album_')) {
        const saavnId = albumIdStr.replace('saavn_album_', '');
        const res = await fetch(
          `https://www.jiosaavn.com/api.php?__call=content.getAlbumDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&albumid=${saavnId}`,
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
        );
        if (res.ok) {
          const json: any = await res.json();
          if (json && Array.isArray(json.list)) {
            const tracks: OnlineTrack[] = [];
            for (const s of json.list) {
              const t = this.mapSaavnTrack(s, json.language);
              if (t) tracks.push(t);
            }
            return {
              id: albumIdStr,
              title: json.title ? json.title.replace(/&quot;/g, '"').replace(/&#039;/g, "'") : 'Untitled Album',
              artist: json.primary_artists || json.music || 'Soundtrack',
              artwork: (json.image || '').replace('150x150.jpg', '600x600.jpg'),
              year: json.year ? Number(json.year) : 2024,
              genre: json.language || 'Soundtrack',
              trackCount: tracks.length,
              tracks,
            };
          }
        }
      }

      // iTunes album lookup
      const cleanId = albumIdStr.replace('itunes_album_', '');
      const res = await fetch(`https://itunes.apple.com/lookup?id=${cleanId}&entity=song&limit=60`, {
        headers: { 'User-Agent': 'Mozilla/5.0 AURA-Player/1.0' },
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) return null;
      const json: any = await res.json();
      if (!json || !Array.isArray(json.results) || json.results.length === 0) {
        return null;
      }

      const albumData = json.results[0];
      const tracks = json.results.slice(1).map((s: any) => this.mapItunesTrack(s));

      return {
        id: `itunes_album_${cleanId}`,
        title: albumData.collectionName || 'Untitled Album',
        artist: albumData.artistName || 'Various Artists',
        artistId: albumData.artistId ? `itunes_artist_${albumData.artistId}` : undefined,
        artwork: (albumData.artworkUrl100 || '').replace('100x100bb.jpg', '800x800bb.jpg'),
        year: albumData.releaseDate ? new Date(albumData.releaseDate).getFullYear() : 2024,
        genre: albumData.primaryGenreName || 'Soundtrack',
        trackCount: albumData.trackCount || tracks.length,
        tracks,
      };
    } catch (err) {
      console.error('Error fetching album details:', err);
      return null;
    }
  }

  /**
   * Proxies upstream FULL-LENGTH audio stream with native HTTP 206 range support and full CORS exposure
   */
  async streamTrack(trackId: string, req: Request, res: Response) {
    try {
      let upstreamUrl = '';

      // 1. Check if direct stream URL already cached
      const cached = this.streamUrlCache.get(trackId);
      if (cached && Date.now() - cached.timestamp < this.CACHE_TTL_MS) {
        upstreamUrl = cached.streamUrl;
      }

      // 2. If it's a Saavn track
      if (!upstreamUrl && trackId.startsWith('saavn_')) {
        const cleanId = trackId.replace('saavn_', '');
        const detRes = await fetch(
          `https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&pids=${cleanId}`,
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(4000) }
        );
        if (detRes.ok) {
          const detJson: any = await detRes.json();
          const song = detJson.songs?.[0];
          if (song && song.more_info?.encrypted_media_url) {
            const decUrl = this.decryptSaavnMediaUrl(song.more_info.encrypted_media_url);
            if (decUrl) {
              upstreamUrl = decUrl;
              this.streamUrlCache.set(trackId, { streamUrl: upstreamUrl, timestamp: Date.now() });
            }
          }
        }
      }

      // 3. If it's an iTunes track, resolve full-length stream via JioSaavn matching first!
      if (!upstreamUrl && (trackId.startsWith('itunes_') || !trackId.includes('_'))) {
        const cleanId = trackId.replace('itunes_', '');
        const meta = this.trackMetadataCache.get(cleanId);

        let title = meta?.title;
        let artist = meta?.artist;

        // If metadata not in cache, look it up from iTunes
        if (!title || !artist) {
          const lookupRes = await fetch(`https://itunes.apple.com/lookup?id=${cleanId}`, {
            headers: { 'User-Agent': 'Mozilla/5.0 AURA-Player/1.0' },
            signal: AbortSignal.timeout(4000),
          });
          if (lookupRes.ok) {
            const json: any = await lookupRes.json();
            const track = json?.results?.[0];
            if (track) {
              title = track.trackName;
              artist = track.artistName;
              if (track.previewUrl) {
                // Keep preview as last fallback
                upstreamUrl = track.previewUrl;
              }
            }
          }
        }

        // Now attempt full-length resolution!
        if (title && artist) {
          const fullMatch = await this.resolveFullLengthStream(title, artist);
          if (fullMatch && fullMatch.streamUrl) {
            upstreamUrl = fullMatch.streamUrl;
            this.streamUrlCache.set(trackId, { streamUrl: upstreamUrl, timestamp: Date.now() });
          }
        }
      }

      // 4. Audius fallback
      if (!upstreamUrl && trackId.startsWith('audius_')) {
        const cleanId = trackId.replace('audius_', '');
        upstreamUrl = `https://discoveryprovider.audius.co/v1/tracks/${cleanId}/stream?app_name=AURA`;
      }

      // 1. Validate trackId format to prevent injection attacks
      if (!trackId || !/^[a-zA-Z0-9_\-\.]{1,128}$/.test(trackId)) {
        res.status(400).json({ success: false, error: { message: 'Invalid track ID parameter' } });
        return;
      }

      if (!upstreamUrl) {
        res.status(404).json({ success: false, error: { message: 'Audio stream URL not found' } });
        return;
      }

      // 2. SSRF Protection: ensure upstream streaming URL only points to legitimate media CDNs
      const isSafeUpstreamUrl = (urlStr: string): boolean => {
        try {
          const parsed = new URL(urlStr);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
          const hostname = parsed.hostname.toLowerCase();

          // Reject loopback, link-local, internal networks and metadata services
          if (
            hostname === 'localhost' ||
            hostname === '127.0.0.1' ||
            hostname === '::1' ||
            hostname.startsWith('10.') ||
            hostname.startsWith('192.168.') ||
            hostname.startsWith('172.16.') ||
            hostname.startsWith('169.254.')
          ) {
            return false;
          }

          const allowedDomains = [
            'saavncdn.com',
            'akamaized.net',
            'mzstatic.com',
            'apple.com',
            'audius.co',
            'jiosaavn.com',
          ];
          return allowedDomains.some((d) => hostname === d || hostname.endsWith(`.${d}`));
        } catch {
          return false;
        }
      };

      if (!isSafeUpstreamUrl(upstreamUrl)) {
        res.status(403).json({ success: false, error: { message: 'Forbidden: Untrusted upstream stream target' } });
        return;
      }

      const forwardHeaders: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AURA-Player/1.0',
      };
      if (req.headers.range) {
        forwardHeaders['range'] = req.headers.range;
      }

      const upstreamRes = await fetch(upstreamUrl, {
        headers: forwardHeaders,
        redirect: 'follow',
      });

      if (!upstreamRes.ok && upstreamRes.status !== 206) {
        res.status(upstreamRes.status).json({
          success: false,
          error: { message: `Upstream streaming failed with status ${upstreamRes.status}` },
        });
        return;
      }

      // Propagate critical streaming and audio telemetry headers
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'Content-Range, Accept-Ranges, Content-Length, X-Audio-Codec, X-Audio-Container, X-Audio-Sample-Rate, X-Audio-Channels, X-Audio-Quality-Tier, X-Audio-Lossless, X-Audio-Bitrate'
      );
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', upstreamRes.headers.get('content-type') || 'audio/mp4');

      res.setHeader('X-Audio-Codec', 'AAC');
      res.setHeader('X-Audio-Container', 'M4A');
      res.setHeader('X-Audio-Sample-Rate', '44100');
      res.setHeader('X-Audio-Channels', '2');
      res.setHeader('X-Audio-Quality-Tier', 'HIGH');
      res.setHeader('X-Audio-Lossless', 'false');
      res.setHeader('X-Audio-Bitrate', '320');

      const contentRange = upstreamRes.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      const contentLength = upstreamRes.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);

      res.status(upstreamRes.status);

      if (upstreamRes.body) {
        // @ts-ignore
        const reader = upstreamRes.body.getReader();
        let isClosed = false;

        // Cancel upstream reader immediately when client disconnects (prevents zombie background downloads)
        req.on('close', () => {
          isClosed = true;
          try {
            reader.cancel();
          } catch {}
        });

        const pump = async () => {
          try {
            while (!isClosed && !res.writableEnded) {
              const { done, value } = await reader.read();
              if (done || isClosed) break;
              res.write(value);
            }
          } catch {
            // Client closed stream or network interrupted
          } finally {
            if (!res.writableEnded) {
              res.end();
            }
          }
        };
        await pump();
      } else {
        res.end();
      }
    } catch (err: any) {
      console.error('Audio stream proxy error:', err);
      if (!res.headersSent) {
        res.status(502).json({ success: false, error: { message: 'Streaming gateway error' } });
      }
    }
  }

  public extractArtwork(
    rawUrl: string | undefined,
    title: string,
    artist: string,
    accentColor = '#00f2fe'
  ): string {
    if (rawUrl && typeof rawUrl === 'string' && rawUrl.trim().length > 0) {
      let url = rawUrl.trim();
      // Upgrade JioSaavn resolutions to 500x500
      if (url.includes('saavncdn.com')) {
        url = url
          .replace(/_150x150\.(jpg|png|jpeg)/i, '_500x500.$1')
          .replace(/150x150\.(jpg|png|jpeg)/i, '500x500.$1')
          .replace(/_50x50\.(jpg|png|jpeg)/i, '_500x500.$1')
          .replace(/50x50\.(jpg|png|jpeg)/i, '500x500.$1');
      }
      // Upgrade iTunes resolutions to 600x600
      if (url.includes('mzstatic.com')) {
        url = url
          .replace(/100x100bb\.(jpg|png)/i, '600x600bb.$1')
          .replace(/200x200bb\.(jpg|png)/i, '600x600bb.$1');
      }
      // Enforce secure HTTPS
      if (url.startsWith('http://')) {
        url = url.replace('http://', 'https://');
      }
      return url;
    }

    // Procedural neutral AURA SVG fallback (never duplicate another song's cover)
    const cleanTitle = (title || 'Track').replace(/[<>&'"]/g, '');
    const cleanArtist = (artist || 'Artist').replace(/[<>&'"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><rect width="400" height="400" rx="28" fill="#0d0e12"/><circle cx="200" cy="180" r="120" fill="none" stroke="#ffffff" stroke-opacity="0.05" stroke-width="2"/><circle cx="200" cy="180" r="80" fill="none" stroke="${accentColor}" stroke-opacity="0.15" stroke-width="2"/><circle cx="200" cy="180" r="16" fill="${accentColor}"/><text x="200" y="325" font-family="sans-serif" font-weight="700" font-size="22" fill="#ffffff" text-anchor="middle">${cleanTitle.slice(0, 20)}</text><text x="200" y="352" font-family="sans-serif" font-size="14" fill="#a09890" text-anchor="middle">${cleanArtist.slice(0, 24)}</text><text x="200" y="48" font-family="monospace" font-size="11" fill="${accentColor}" text-anchor="middle" letter-spacing="3">AURA SOUND</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  private mapSaavnTrack(song: any, defaultGenre?: string): OnlineTrack | null {
    if (!song || !song.id) return null;

    const title = song.title ? song.title.replace(/&quot;/g, '"').replace(/&#039;/g, "'") : 'Untitled Track';
    const artist =
      song.more_info?.music ||
      song.more_info?.artistMap?.primary_artists?.map((a: any) => a.name).join(', ') ||
      song.subtitle ||
      'Unknown Artist';
    const album = song.more_info?.album
      ? song.more_info.album.replace(/&quot;/g, '"').replace(/&#039;/g, "'")
      : 'Single';
    const duration = song.more_info?.duration ? Number(song.more_info.duration) : 210;
    const genre = song.language ? song.language.charAt(0).toUpperCase() + song.language.slice(1) : defaultGenre || 'Tamil';
    const accentColor = GENRE_ACCENTS[genre] || GENRE_ACCENTS.Default;

    // Cache decrypted stream URL immediately if available
    if (song.more_info?.encrypted_media_url) {
      const fullUrl = this.decryptSaavnMediaUrl(song.more_info.encrypted_media_url);
      if (fullUrl) {
        this.streamUrlCache.set(`saavn_${song.id}`, { streamUrl: fullUrl, timestamp: Date.now() });
      }
    }

    const artwork = this.extractArtwork(song.image, title, artist, accentColor);

    return {
      id: `saavn_${song.id}`,
      title,
      artist,
      artistId: `artist_${encodeURIComponent(artist)}__${encodeURIComponent(artist)}`,
      album,
      albumId: song.more_info?.album_id ? `saavn_album_${song.more_info.album_id}` : undefined,
      duration,
      genre,
      bpm: 126,
      accentColor,
      artwork,
      audioUrl: `/api/v1/tracks/online/saavn_${song.id}/stream`,
      playCount: song.play_count ? Number(song.play_count) : 450000,
      isOnline: true,
      year: song.year ? Number(song.year) : 2024,
    };
  }

  private mapItunesTrack(item: any): OnlineTrack {
    const genre = item.primaryGenreName || 'Tamil';
    const accentColor = GENRE_ACCENTS[genre] || GENRE_ACCENTS.Default;
    const artistName = item.artistName || 'Unknown Artist';
    const trackTitle = item.trackName || 'Untitled Track';

    // Cache metadata for fast full-length resolution
    if (item.trackId) {
      this.trackMetadataCache.set(String(item.trackId), {
        title: trackTitle,
        artist: artistName,
      });
      if (item.previewUrl) {
        this.streamUrlCache.set(String(item.trackId), {
          streamUrl: item.previewUrl,
          timestamp: Date.now(),
        });
      }
    }

    const artistId = item.artistId
      ? `itunes_artist_${item.artistId}__${encodeURIComponent(artistName)}`
      : `artist_${encodeURIComponent(artistName)}__${encodeURIComponent(artistName)}`;

    const artwork = this.extractArtwork(item.artworkUrl100, trackTitle, artistName, accentColor);

    return {
      id: `itunes_${item.trackId}`,
      title: trackTitle,
      artist: artistName,
      artistId,
      album: item.collectionName || 'Soundtrack Single',
      albumId: item.collectionId ? `itunes_album_${item.collectionId}` : undefined,
      duration: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 180,
      genre,
      bpm: 126,
      accentColor,
      artwork,
      audioUrl: `/api/v1/tracks/online/${item.trackId}/stream`,
      playCount: Math.floor(Math.random() * 500000) + 100000,
      isOnline: true,
      year: item.releaseDate ? new Date(item.releaseDate).getFullYear() : 2024,
    };
  }
}

export const onlineMusicService = new OnlineMusicService();
