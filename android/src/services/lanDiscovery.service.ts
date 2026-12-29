/**
 * AURA Connect — Local Area Network (LAN) Discovery Service
 * ==========================================================
 * Automatically scans and probes local Wi-Fi / Ethernet subnets to find
 * running AURA Desktop music servers (port 4000) for seamless remote control,
 * library synchronization, and bidirectional playback transfer.
 */

export interface DiscoveredDesktop {
  ip: string;
  port: number;
  baseUrl: string;
  apiBaseUrl: string;
  name: string;
  version?: string;
  latencyMs: number;
  isOnline: boolean;
  discoveredAt: number;
}

class LanDiscoveryService {
  private static instance: LanDiscoveryService | null = null;
  private isScanning = false;
  private cancelController: AbortController | null = null;

  public static getInstance(): LanDiscoveryService {
    if (!LanDiscoveryService.instance) {
      LanDiscoveryService.instance = new LanDiscoveryService();
    }
    return LanDiscoveryService.instance;
  }

  /**
   * Probes a specific host or URL to determine if an AURA Desktop instance is running.
   */
  public async probeHost(target: string, timeoutMs: number = 2000): Promise<DiscoveredDesktop | null> {
    let clean = target.trim();

    // Reject non-HTTP/HTTPS schemes immediately if a scheme is present
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
    } catch {
      // Not a full URL with scheme yet (e.g. "192.168.1.5"), proceed
    }

    if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
      clean = `http://${clean}`;
    }

    // Default port to 4000 if not specified
    try {
      const url = new URL(clean);
      if (!url.port) {
        url.port = '4000';
      }
      clean = url.origin;
    } catch {
      return null;
    }

    const startTime = performance.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // Test health endpoint
      const healthUrl = `${clean}/api/v1/health`;
      const res = await fetch(healthUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: { 'Accept': 'application/json' },
      });

      clearTimeout(timeoutId);
      const latencyMs = Math.round(performance.now() - startTime);

      if (res.ok) {
        let name = 'AURA Desktop PC';
        let version = '1.0.0';
        try {
          const json = await res.json();
          if (json.data?.serverName || json.data?.name) {
            name = json.data.serverName || json.data.name;
          }
          if (json.data?.version) {
            version = json.data.version;
          }
        } catch {}

        const parsed = new URL(clean);
        return {
          ip: parsed.hostname,
          port: parseInt(parsed.port || '4000', 10),
          baseUrl: clean,
          apiBaseUrl: `${clean}/api/v1`,
          name,
          version,
          latencyMs,
          isOnline: true,
          discoveredAt: Date.now(),
        };
      }
      return null;
    } catch {
      clearTimeout(timeoutId);
      return null;
    }
  }

  /**
   * Scans candidate local IP addresses to locate running AURA Desktop servers.
   */
  public async scanNetwork(
    onProgress?: (scanned: number, total: number, found: DiscoveredDesktop[]) => void
  ): Promise<DiscoveredDesktop[]> {
    if (this.isScanning) {
      this.cancelScan();
    }

    this.isScanning = true;
    this.cancelController = new AbortController();
    const discovered: DiscoveredDesktop[] = [];

    // 1. High-priority candidates: Android emulator host, loopback, and user-configured URL
    const priorityCandidates: string[] = ['10.0.2.2', '127.0.0.1', 'localhost'];
    const saved = localStorage.getItem('aura_api_base_url');
    if (saved) {
      try {
        const u = new URL(saved);
        if (!priorityCandidates.includes(u.hostname)) {
          priorityCandidates.unshift(u.hostname);
        }
      } catch {}
    }

    for (const host of priorityCandidates) {
      if (this.cancelController.signal.aborted) break;
      const res = await this.probeHost(host, 1200);
      if (res && !discovered.some((d) => d.baseUrl === res.baseUrl)) {
        discovered.push(res);
        onProgress?.(discovered.length, priorityCandidates.length, [...discovered]);
      }
    }

    // 2. Scan standard Wi-Fi LAN subnets (192.168.1.x, 192.168.0.x, 192.168.29.x)
    // Focus on the most common workstation IP blocks (1-30, 100-130) to finish fast
    const subnets = ['192.168.1', '192.168.0', '192.168.29', '192.168.2'];
    const hostNumbers = [1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 100, 101, 102, 105, 110, 120, 150];

    const allIps: string[] = [];
    for (const s of subnets) {
      for (const n of hostNumbers) {
        allIps.push(`${s}.${n}`);
      }
    }

    const total = allIps.length + priorityCandidates.length;
    let scannedCount = priorityCandidates.length;

    // Scan in chunks of 10 to keep network non-blocking
    const chunkSize = 10;
    for (let i = 0; i < allIps.length; i += chunkSize) {
      if (this.cancelController.signal.aborted) break;

      const chunk = allIps.slice(i, i + chunkSize);
      const results = await Promise.all(
        chunk.map((ip) => this.probeHost(ip, 1200))
      );

      for (const r of results) {
        if (r && !discovered.some((d) => d.baseUrl === r.baseUrl)) {
          discovered.push(r);
        }
      }

      scannedCount += chunk.length;
      onProgress?.(scannedCount, total, [...discovered]);
    }

    this.isScanning = false;
    this.cancelController = null;
    return discovered;
  }

  public cancelScan(): void {
    if (this.cancelController) {
      this.cancelController.abort();
      this.cancelController = null;
    }
    this.isScanning = false;
  }

  public isScanInProgress(): boolean {
    return this.isScanning;
  }
}

export const lanDiscoveryService = LanDiscoveryService.getInstance();
