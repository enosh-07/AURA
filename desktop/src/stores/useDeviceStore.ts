import { create } from 'zustand';
import { apiClient } from '../services/apiClient';
import { AuraDevice } from '../types/audio';
import { PLATFORM, isDesktop, isMobile } from '../platform/platform';
import { useAuthStore } from './useAuthStore';
import { useAudioStore } from './useAudioStore';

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
  if (PLATFORM === 'android') return 'Android Device';
  if (PLATFORM === 'ios') return 'iPhone / iPad';

  // Web Browser fallback
  if (ua.includes('Chrome')) return 'Chrome Web Player';
  if (ua.includes('Firefox')) return 'Firefox Web Player';
  if (ua.includes('Safari')) return 'Safari Web Player';
  if (ua.includes('Edge')) return 'Edge Web Player';
  return 'Web Player';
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

  setDevicePickerOpen: (open: boolean) => void;
  clearNotice: () => void;
  registerCurrentDevice: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  transferPlaybackTo: (targetDeviceId: string) => Promise<boolean>;
}

export const useDeviceStore = create<DeviceState>((set, get) => {
  const currentDeviceId = getOrGenerateDeviceId();
  const currentDeviceName = detectDeviceFriendlyName();

  return {
    currentDeviceId,
    currentDeviceName,
    devices: [],
    activePlaybackDeviceId: currentDeviceId,
    isLoading: false,
    isTransferring: false,
    isDevicePickerOpen: false,
    transferNotice: null,

    setDevicePickerOpen: (open: boolean) => {
      set({ isDevicePickerOpen: open });
      if (open) {
        get().refreshDevices();
      }
    },

    clearNotice: () => set({ transferNotice: null }),

    registerCurrentDevice: async () => {
      const { currentDeviceId, currentDeviceName } = get();
      const user = useAuthStore.getState().user;
      if (!user) return; // Only register when user has an active identity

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
      const isAuthenticated = useAuthStore.getState().isAuthenticated;

      try {
        if (isAuthenticated) {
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
        } else {
          // In guest mode, show current local device
          set({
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
            isLoading: false,
          });
        }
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

    transferPlaybackTo: async (targetDeviceId: string) => {
      const { currentDeviceId, devices } = get();
      if (targetDeviceId === currentDeviceId) {
        set({ activePlaybackDeviceId: currentDeviceId });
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
  };
});
