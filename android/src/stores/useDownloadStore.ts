import { create } from 'zustand';
import { DownloadManager, DownloadRecord, DownloadDestination } from '../platform/downloads';
import { Track } from '../types/audio';

export interface StorageUsageTelemetry {
  bytesUsed: number;
  trackCount: number;
  formattedSize: string;
}

export interface BatchProgress {
  completed: number;
  total: number;
  percent: number;
}

interface DownloadStoreState {
  downloads: DownloadRecord[];
  isLoading: boolean;
  selectedTrackForDownload: Track | null;
  isDownloadModalOpen: boolean;
  hasInitialized: boolean;

  // Batch & Storage Telemetry
  isBatchDownloading: boolean;
  batchProgress: BatchProgress | null;
  batchError: string | null;
  wifiOnlyDownloads: boolean;
  maxCacheMb: number;
  storageUsage: StorageUsageTelemetry;

  // Actions
  openDownloadModal: (track: Track) => void;
  closeDownloadModal: () => void;
  loadDownloads: () => Promise<void>;
  downloadToPC: (track: Track) => Promise<DownloadRecord>;
  downloadToPhone: (track: Track) => Promise<DownloadRecord>;
  downloadToAura: (track: Track) => Promise<DownloadRecord>;
  downloadBatch: (tracks: Track[], destination?: DownloadDestination) => Promise<void>;
  cancelBatchDownload: () => Promise<void>;
  setWifiOnlyDownloads: (enabled: boolean) => void;
  setMaxCacheMb: (mb: number) => Promise<void>;
  cancelDownload: (trackId: string, destination?: DownloadDestination) => Promise<void>;
  retryDownload: (trackId: string, destination?: DownloadDestination) => Promise<DownloadRecord>;
  removeDownload: (trackId: string, destination?: DownloadDestination) => Promise<void>;
  clearAllDownloads: (destination?: DownloadDestination) => Promise<{ count: number; bytesFreed: number }>;
  refreshStorageUsage: () => Promise<void>;
  isDownloadedToAura: (trackId: string) => boolean;
  isDownloadedToPC: (trackId: string) => boolean;
  isDownloadedToPhone: (trackId: string) => boolean;
  openFolder: () => Promise<void>;
}

export const useDownloadStore = create<DownloadStoreState>((set, get) => ({
  downloads: [],
  isLoading: false,
  selectedTrackForDownload: null,
  isDownloadModalOpen: false,
  hasInitialized: false,

  isBatchDownloading: false,
  batchProgress: null,
  batchError: null,
  wifiOnlyDownloads: DownloadManager.getPreferences().wifiOnly,
  maxCacheMb: DownloadManager.getPreferences().maxCacheMb,
  storageUsage: { bytesUsed: 0, trackCount: 0, formattedSize: '0 MB' },

  openDownloadModal: (track: Track) => {
    set({ selectedTrackForDownload: track, isDownloadModalOpen: true });
  },

  closeDownloadModal: () => {
    set({ selectedTrackForDownload: null, isDownloadModalOpen: false });
  },

  loadDownloads: async () => {
    set({ isLoading: true });
    try {
      if (!get().hasInitialized) {
        await DownloadManager.init();
        set({ hasInitialized: true });
      }
      const records = await DownloadManager.getAllDownloads();
      set({ downloads: records, isLoading: false });
      get().refreshStorageUsage();
    } catch (err) {
      console.warn('Failed to load downloads manifest:', err);
      set({ isLoading: false });
    }
  },

  refreshStorageUsage: async () => {
    try {
      const usage = await DownloadManager.getStorageUsage();
      set({ storageUsage: usage });
    } catch {}
  },

  downloadToPC: async (track: Track) => {
    try {
      const res = await DownloadManager.downloadToPC(track);
      await get().loadDownloads();
      return res;
    } catch (err: any) {
      await get().loadDownloads();
      if (err?.message !== 'Download cancelled by user' && err?.name !== 'AbortError') {
        console.error('Download to PC failed:', err);
      }
      throw err;
    }
  },

  downloadToPhone: async (track: Track) => {
    try {
      const res = await DownloadManager.downloadToPhone(track);
      await get().loadDownloads();
      return res;
    } catch (err: any) {
      await get().loadDownloads();
      if (err?.message !== 'Download cancelled by user' && err?.name !== 'AbortError') {
        console.error('Download to Phone failed:', err);
      }
      throw err;
    }
  },

  downloadToAura: async (track: Track) => {
    try {
      const res = await DownloadManager.downloadToAura(track);
      await get().loadDownloads();
      return res;
    } catch (err: any) {
      await get().loadDownloads();
      if (err?.message !== 'Download cancelled by user' && err?.name !== 'AbortError') {
        console.error('Download inside AURA failed:', err);
      }
      throw err;
    }
  },

  downloadBatch: async (tracks: Track[], destination: DownloadDestination = 'aura') => {
    if (tracks.length === 0) return;
    set({
      isBatchDownloading: true,
      batchError: null,
      batchProgress: { completed: 0, total: tracks.length, percent: 0 },
    });

    try {
      await DownloadManager.downloadBatch(tracks, destination, (completed, total) => {
        set({
          batchProgress: {
            completed,
            total,
            percent: Math.round((completed / total) * 100),
          },
        });
      });
      await get().loadDownloads();
    } catch (err: any) {
      set({ batchError: err?.message || 'Batch download stopped' });
      await get().loadDownloads();
    } finally {
      set({ isBatchDownloading: false, batchProgress: null });
    }
  },

  cancelBatchDownload: async () => {
    await DownloadManager.cancelBatchDownload();
    set({ isBatchDownloading: false, batchProgress: null, batchError: null });
    await get().loadDownloads();
  },

  setWifiOnlyDownloads: (enabled: boolean) => {
    const next = DownloadManager.setPreferences({ wifiOnly: !!enabled });
    set({ wifiOnlyDownloads: next.wifiOnly, batchError: null });
  },

  setMaxCacheMb: async (mb: number) => {
    const next = DownloadManager.setPreferences({ maxCacheMb: mb });
    set({ maxCacheMb: next.maxCacheMb });
    if (next.maxCacheMb > 0) {
      await DownloadManager.enforceCacheLimit(next.maxCacheMb);
      await get().loadDownloads();
    }
  },

  cancelDownload: async (trackId: string, destination?: DownloadDestination) => {
    await DownloadManager.cancelDownload(trackId, destination);
    await get().loadDownloads();
  },

  retryDownload: async (trackId: string, destination: DownloadDestination = 'aura') => {
    try {
      const res = await DownloadManager.retryDownload(trackId, destination);
      await get().loadDownloads();
      return res;
    } catch (err) {
      console.error('Retry download failed:', err);
      await get().loadDownloads();
      throw err;
    }
  },

  removeDownload: async (trackId: string, destination?: DownloadDestination) => {
    await DownloadManager.deleteDownload(trackId, destination);
    await get().loadDownloads();
  },

  clearAllDownloads: async (destination?: DownloadDestination) => {
    const res = await DownloadManager.clearAllDownloads(destination);
    await get().loadDownloads();
    return res;
  },

  isDownloadedToAura: (trackId: string) => {
    return get().downloads.some(
      (d) => d.trackId === trackId && d.destination === 'aura' && d.status === 'complete'
    );
  },

  isDownloadedToPC: (trackId: string) => {
    return get().downloads.some(
      (d) => d.trackId === trackId && d.destination === 'pc' && d.status === 'complete'
    );
  },

  isDownloadedToPhone: (trackId: string) => {
    return get().downloads.some(
      (d) => d.trackId === trackId && d.destination === 'phone' && d.status === 'complete'
    );
  },

  openFolder: async () => {
    await DownloadManager.openDownloadsFolder();
  },
}));

// Real-time listener for progress updates
DownloadManager.subscribe((updatedRecord) => {
  const state = useDownloadStore.getState();
  const index = state.downloads.findIndex((d) => d.id === updatedRecord.id);
  if (index !== -1) {
    const updated = [...state.downloads];
    updated[index] = updatedRecord;
    useDownloadStore.setState({ downloads: updated });
  } else {
    useDownloadStore.setState({ downloads: [updatedRecord, ...state.downloads] });
  }
  // If download just completed, refresh storage usage
  if (updatedRecord.status === 'complete') {
    state.refreshStorageUsage();
  }
});
