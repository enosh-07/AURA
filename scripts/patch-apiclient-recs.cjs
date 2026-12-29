const fs = require('fs');

const apiClientPath = 'C:/Users/benos/Desktop/AURA-Mobile/src/services/apiClient.ts';
let code = fs.readFileSync(apiClientPath, 'utf8');

const targetOld = `  public async getSimilarTracks(trackId: string, limit = 6): Promise<Track[]> {
    try {
      const res = await fetch(\`\${this.getBaseUrl()}/recommendations/similar/\${trackId}?limit=\${limit}\`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return [];
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        return json.data.map((t: any) => ({
          ...t,
          audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : \`\${this.getHost()}\${t.audioUrl}\`,
          artwork: t.artworkUrl || t.artwork,
        }));
      }
      return [];
    } catch {
      return [];
    }
  }`;

const targetNew = `  public async getSimilarTracks(trackId: string, limit = 6, fallbackTrack?: Track | null): Promise<Track[]> {
    // 1. Primary: Query Embedded Android Server / Local Backend
    try {
      const res = await fetch(\`\${this.getBaseUrl()}/recommendations/similar/\${encodeURIComponent(trackId)}?limit=\${limit}\`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          const tracks = json.data.map((t: any) => ({
            ...t,
            audioUrl: t.audioUrl?.startsWith('http') ? t.audioUrl : \`\${this.getHost()}\${t.audioUrl}\`,
            artwork: t.artworkUrl || t.artwork,
          }));
          return tracks.filter((t: Track) => t.id !== trackId).slice(0, limit);
        }
      }
    } catch {
      // Backend request timeout or offline
    }

    // 2. Intelligent Content-Based Online Fallback (JioSaavn / iTunes by Artist & Context)
    try {
      let activeTrack = fallbackTrack;
      if (!activeTrack && typeof window !== 'undefined' && (window as any).useAudioStore) {
        activeTrack = (window as any).useAudioStore.getState()?.currentTrack;
      }
      const artist = activeTrack?.artist;
      if (artist && artist !== 'Unknown Artist' && artist !== 'Unknown') {
        const onlineMatches = await this.searchOnline(artist);
        const filtered = onlineMatches.filter(
          (t) => t.id !== trackId && t.title?.trim().toLowerCase() !== activeTrack?.title?.trim().toLowerCase()
        );
        if (filtered.length > 0) {
          return filtered.slice(0, limit);
        }
      }
    } catch (searchErr) {
      console.warn('[ApiClient] Online recommendation search fallback error:', searchErr);
    }

    // 3. Fallback: High-Quality Trending Tracks
    try {
      const trending = await this.getOnlineTrending('All', limit + 2);
      return trending.filter((t) => t.id !== trackId).slice(0, limit);
    } catch {
      return [];
    }
  }`;

if (code.includes('public async getSimilarTracks(trackId: string, limit = 6)')) {
  code = code.replace(targetOld, targetNew);
  fs.writeFileSync(apiClientPath, code, 'utf8');
  console.log('Successfully patched apiClient.ts getSimilarTracks with smart fallbacks');
} else {
  console.log('Target getSimilarTracks not found in apiClient.ts, checking alternate...');
}
