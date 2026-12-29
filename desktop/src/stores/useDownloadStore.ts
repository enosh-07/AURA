import { create } from 'zustand';
import { DownloadManager, DownloadRecord, DownloadDestination } from '../platform/downloads';
import { Track } from '../types/audio';

interface DownloadStoreState {
  downloads: DownloadRecord[];
  isLoading: boolean;
  selectedTrackForDownload: Track | null;
  isDownloadModalOpen: boolean;
  hasInitialized: boolean;

  // Actions
  openDownloadModal: (track: Track) => void;
  closeDownloadModal: () => void;
  loadDownloads: () => Promise<void>;
  downloadToPC: (track: Track) => Promise<DownloadRecord>;
  downloadToAura: (track: Track) => Promise<DownloadRecord>;
  cancelDownload: (trackId: string, destination?: DownloadDestination) => Promise<void>;
  retryDownload: (trackId: string, destination?: DownloadDestination) => Promise<DownloadRecord>;
  removeDownload: (trackId: string, destination?: DownloadDestination) => Promise<void>;
  isDownloadedToAura: (trackId: string) => boolean;
  isDownloadedToPC: (trackId: string) => boolean;
  openFolder: () => Promise<void>;
}

export const useDownloadStore = create<DownloadStoreState>((set, get) => ({
  downloads: [],
  isLoading: false,
  selectedTrackForDownload: null,
  isDownloadModalOpen: false,
  hasInitialized: false,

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
    } catch (err) {
      console.warn('Failed to load downloads manifest:', err);
      set({ isLoading: false });
    }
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
});
