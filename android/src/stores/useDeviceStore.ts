import { create } from 'zustand';
import { apiClient } from '../services/apiClient';
import { AuraDevice, Track } from '../types/audio';
import { PLATFORM, isDesktop, isMobile } from '../platform/platform';
import { useAuthStore } from './useAuthStore';
import { useAudioStore } from './useAudioStore';
import { lanDiscoveryService, DiscoveredDesktop } from '../services/lanDiscovery.service';
import { useBackendDiagnosticsStore } from './useBackendDiagnosticsStore';

// Local storage key for stable device identity
const DEVICE_ID_KEY = 'aura_device_id';

function getOrGenerateDeviceId(): string {
  if (typeof window === 'undefined') return 'server_render_device';
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = `dev_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

function detectDeviceFriendlyName(): string {
  if (typeof window === 'undefined') return 'AURA Player';
  const ua = navigator.userAgent;

  if (PLATFORM === 'windows') return 'Windows PC';
  if (PLATFORM === 'macos') return 'Apple Mac';
  if (PLATFORM === 'linux') return 'Linux Workstation';
  if (PLATFORM === 'android') return 'Android Phone';
  if (PLATFORM === 'ios') return 'iPhone';

  // Web Browser fallback
  if (ua.includes('Chrome')) return 'Chrome Mobile';
  if (ua.includes('Firefox')) return 'Firefox Mobile';
  if (ua.includes('Safari')) return 'Safari Mobile';
  if (ua.includes('Edge')) return 'Edge Mobile';
  return 'Mobile Player';
}

export interface RemotePlaybackState {
  deviceId: string;
  isPlaying: boolean;
  currentTrack: Track | null;
  currentTime: number;
  duration: number;
  volume: number;
  lastUpdated: number;
}

interface DeviceState {
  currentDeviceId: string;
  currentDeviceName: string;
  devices: AuraDevice[];
  activePlaybackDeviceId: string;
  isLoading: boolean;
  isTransferring: boolean;
  isDevicePickerOpen: boolean;
  transferNotice: { message: string; type: 'success' | 'info' | 'error' } | null;

  // AURA Connect — LAN Auto-Discovery
  discoveredDesktops: DiscoveredDesktop[];
  isScanningLan: boolean;
  scanProgress: { scanned: number; total: number };
  connectedDesktopUrl: string | null;

  // Remote Control Deck
  remotePlaybackState: RemotePlaybackState | null;

  setDevicePickerOpen: (open: boolean) => void;
  clearNotice: () => void;
  registerCurrentDevice: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  transferPlaybackTo: (targetDeviceId: string) => Promise<boolean>;
  pullPlaybackFrom: (targetDeviceId: string) => Promise<boolean>;

  // AURA Connect actions
  scanLan: () => Promise<void>;
  connectToDesktopServer: (target: DiscoveredDesktop | string) => Promise<boolean>;
  sendRemoteCommand: (command: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'volume' | 'seek', value?: number) => Promise<void>;
  pollRemotePlaybackState: () => Promise<void>;
}

let remotePollInterval: number | null = null;

export const useDeviceStore = create<DeviceState>((set, get) => {
  const currentDeviceId = getOrGenerateDeviceId();
  const currentDeviceName = detectDeviceFriendlyName();
  const initialConnectedUrl = typeof window !== 'undefined' ? localStorage.getItem('aura_api_base_url') : null;

  return {
    currentDeviceId,
    currentDeviceName,
    devices: [],
    activePlaybackDeviceId: currentDeviceId,
    isLoading: false,
    isTransferring: false,
    isDevicePickerOpen: false,
    transferNotice: null,

    discoveredDesktops: [],
    isScanningLan: false,
    scanProgress: { scanned: 0, total: 0 },
    connectedDesktopUrl: initialConnectedUrl,
    remotePlaybackState: null,

    setDevicePickerOpen: (open: boolean) => {
      set({ isDevicePickerOpen: open });
      if (open) {
        get().refreshDevices();
        if (get().discoveredDesktops.length === 0) {
          get().scanLan();
        }
      }
    },

    clearNotice: () => set({ transferNotice: null }),

    registerCurrentDevice: async () => {
      const { currentDeviceId, currentDeviceName } = get();

      try {
        await apiClient.registerDevice({
          deviceId: currentDeviceId,
          name: currentDeviceName,
          platform: PLATFORM,
          browser: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : 'unknown',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
        });
      } catch (err) {
        console.warn('[useDeviceStore] Device registration failed (offline/fallback):', err);
      }
    },

    refreshDevices: async () => {
      set({ isLoading: true });
      const { currentDeviceId, currentDeviceName } = get();

      try {
        // Register current device first to update lastSeenAt
        await get().registerCurrentDevice();
        const remoteDevices = await apiClient.getDevices();

        // Ensure current device is included and marked
        const hasCurrent = remoteDevices.some((d) => d.id === currentDeviceId);
        let allDevices = remoteDevices.map((d) => ({
          ...d,
          isCurrent: d.id === currentDeviceId,
        }));

        if (!hasCurrent) {
          allDevices = [
            {
              id: currentDeviceId,
              userId: useAuthStore.getState().user?.id || 'current_user',
              name: currentDeviceName,
              platform: PLATFORM,
              lastSeenAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              isCurrent: true,
            },
            ...allDevices,
          ];
        }

        set({ devices: allDevices, isLoading: false });
      } catch (err) {
        set({
          isLoading: false,
          devices: [
            {
              id: currentDeviceId,
              userId: 'guest',
              name: currentDeviceName,
              platform: PLATFORM,
              lastSeenAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              isCurrent: true,
            },
          ],
        });
      }
    },

    scanLan: async () => {
      set({ isScanningLan: true, scanProgress: { scanned: 0, total: 0 } });
      try {
        const found = await lanDiscoveryService.scanNetwork((scanned, total, currentFound) => {
          set({
            scanProgress: { scanned, total },
            discoveredDesktops: currentFound,
          });
        });
        set({ discoveredDesktops: found, isScanningLan: false });
      } catch {
        set({ isScanningLan: false });
      }
    },

    connectToDesktopServer: async (target: DiscoveredDesktop | string) => {
      let targetApiUrl = '';
      try {
        if (typeof target === 'string') {
          let clean = target.trim();

          // Reject invalid protocols upfront (e.g. javascript:, file:, data:, intent:)
          try {
            const preCheck = new URL(clean);
            if (preCheck.protocol !== 'http:' && preCheck.protocol !== 'https:') {
              throw new Error(`Invalid protocol: ${preCheck.protocol}. Only HTTP and HTTPS are permitted.`);
            }
          } catch (e: any) {
            if (e.message && e.message.includes('Only HTTP and HTTPS are permitted')) {
              throw e;
            }
          }

          const probed = await lanDiscoveryService.probeHost(clean);
          if (probed) {
            targetApiUrl = probed.apiBaseUrl;
          } else {
            if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
              clean = `http://${clean}`;
            }
            if (!clean.includes('/api/v1')) clean = `${clean}/api/v1`;
            targetApiUrl = clean;
          }
        } else {
          targetApiUrl = target.apiBaseUrl;
        }

        // Strict URL and scheme validation: reject unexpected schemes, file:, javascript:, etc.
        const parsed = new URL(targetApiUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('Invalid protocol: Only HTTP and HTTPS are permitted for LAN connections.');
        }
        if (!parsed.hostname || parsed.hostname.trim() === '') {
          throw new Error('Invalid destination host.');
        }

        localStorage.setItem('aura_api_base_url', targetApiUrl);
        set({
          connectedDesktopUrl: targetApiUrl,
          transferNotice: { message: `Connected to ${targetApiUrl}`, type: 'success' },
        });

        // Trigger diagnostic re-probe & store refresh
        useBackendDiagnosticsStore.getState().setApiUrl(targetApiUrl);
        await useBackendDiagnosticsStore.getState().checkHealth();
        await get().refreshDevices();
        return true;
      } catch {
        set({
          transferNotice: { message: `Failed to connect to ${targetApiUrl}`, type: 'error' },
        });
        return false;
      }
    },

    transferPlaybackTo: async (targetDeviceId: string) => {
      const { currentDeviceId, devices } = get();
      if (targetDeviceId === currentDeviceId) {
        set({ activePlaybackDeviceId: currentDeviceId });
        if (remotePollInterval) {
          clearInterval(remotePollInterval);
          remotePollInterval = null;
        }
        return true;
      }

      set({ isTransferring: true, transferNotice: null });

      const audioState = useAudioStore.getState();
      const targetDevice = devices.find((d) => d.id === targetDeviceId);
      const targetName = targetDevice?.name || 'remote device';

      try {
        // Capture current audio state
        const currentTrack = audioState.currentTrack;
        const positionSec = audioState.currentTime;
        const isPlaying = audioState.isPlaying;
        const volume = audioState.volume;
        const queue = audioState.queue;

        // Push state update to remote device session
        await apiClient.updatePlaybackState({
          deviceId: targetDeviceId,
          currentTrackId: currentTrack?.id || null,
          positionSec,
          isPlaying,
          volume,
          queue,
        });

        // Trigger transfer endpoint on backend
        await apiClient.transferPlayback(currentDeviceId, targetDeviceId);

        // Pause playback on this local source device
        if (audioState.isPlaying) {
          audioState.togglePlay();
        }

        set({
          activePlaybackDeviceId: targetDeviceId,
          isTransferring: false,
          transferNotice: {
            message: `Playing on ${targetName}`,
            type: 'success',
          },
        });

        // Start polling remote playback state for live remote control
        if (remotePollInterval) clearInterval(remotePollInterval);
        remotePollInterval = window.setInterval(() => {
          get().pollRemotePlaybackState();
        }, 2000);
        get().pollRemotePlaybackState();

        setTimeout(() => {
          set({ transferNotice: null });
        }, 4000);

        return true;
      } catch (err: any) {
        console.error('[useDeviceStore] Playback transfer failed:', err);
        set({
          isTransferring: false,
          transferNotice: {
            message: `Failed to hand off playback to ${targetName}.`,
            type: 'error',
          },
        });
        return false;
      }
    },

    pullPlaybackFrom: async (targetDeviceId: string) => {
      set({ isTransferring: true, transferNotice: null });
      try {
        const remoteState = await apiClient.getPlaybackState(targetDeviceId);
        if (!remoteState || !remoteState.currentTrack) {
          set({
            isTransferring: false,
            transferNotice: { message: 'Remote device is not playing anything.', type: 'info' },
          });
          return false;
        }

        // Start local playback of the remote track at exact position
        const audioState = useAudioStore.getState();
        await audioState.playTrack(
          remoteState.currentTrack,
          Array.isArray(remoteState.queue) ? remoteState.queue : [remoteState.currentTrack]
        );
        if (typeof remoteState.positionSec === 'number' && remoteState.positionSec > 0) {
          audioState.seek(remoteState.positionSec);
        }

        // Pause the remote device
        await apiClient.updatePlaybackState({
          deviceId: targetDeviceId,
          isPlaying: false,
        });

        set({
          activePlaybackDeviceId: get().currentDeviceId,
          isTransferring: false,
          transferNotice: { message: 'Playback transferred to this phone!', type: 'success' },
        });

        if (remotePollInterval) {
          clearInterval(remotePollInterval);
          remotePollInterval = null;
        }

        setTimeout(() => set({ transferNotice: null }), 3000);
        return true;
      } catch {
        set({
          isTransferring: false,
          transferNotice: { message: 'Failed to pull playback from remote device.', type: 'error' },
        });
        return false;
      }
    },

    sendRemoteCommand: async (command, value) => {
      const { activePlaybackDeviceId, currentDeviceId } = get();
      if (activePlaybackDeviceId === currentDeviceId) return;

      try {
        let payload: any = { deviceId: activePlaybackDeviceId };

        if (command === 'play') {
          payload.isPlaying = true;
        } else if (command === 'pause') {
          payload.isPlaying = false;
        } else if (command === 'toggle') {
          const current = get().remotePlaybackState?.isPlaying ?? false;
          payload.isPlaying = !current;
        } else if (command === 'volume' && typeof value === 'number') {
          payload.volume = value;
        } else if (command === 'seek' && typeof value === 'number') {
          payload.positionSec = value;
        }

        await apiClient.updatePlaybackState(payload);
        get().pollRemotePlaybackState();
      } catch (err) {
        console.warn('[useDeviceStore] Failed to send remote command:', err);
      }
    },

    pollRemotePlaybackState: async () => {
      const { activePlaybackDeviceId, currentDeviceId } = get();
      if (activePlaybackDeviceId === currentDeviceId) {
        set({ remotePlaybackState: null });
        return;
      }

      try {
        const state = await apiClient.getPlaybackState(activePlaybackDeviceId);
        if (state) {
          set({
            remotePlaybackState: {
              deviceId: activePlaybackDeviceId,
              isPlaying: !!state.isPlaying,
              currentTrack: state.currentTrack || null,
              currentTime: state.positionSec || 0,
              duration: state.currentTrack?.duration || 0,
              volume: typeof state.volume === 'number' ? state.volume : 0.8,
              lastUpdated: Date.now(),
            },
          });
        }
      } catch {}
    },
  };
});
