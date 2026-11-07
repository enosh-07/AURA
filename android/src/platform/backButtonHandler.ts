/**
 * AURA Native Android Back Button Navigation
 * ===========================================
 * Handles hardware/gesture back button presses predictably on Android:
 * 1. Closes open modal overlays (AudioLab, Queue, AI, Quality, Download, etc.)
 * 2. Minimizes FullscreenPlayer if active
 * 3. Navigates back to Home view if on a sub-view
 * 4. Exits app if already on Home view with no overlays
 */

import { App } from '@capacitor/app';
import { isAndroid, isCapacitor } from './platform';
import { useUIStore } from '../stores/useUIStore';
import { useDeviceStore } from '../stores/useDeviceStore';
import { useDownloadStore } from '../stores/useDownloadStore';

let isBackHandlerRegistered = false;

export function registerAndroidBackButtonHandler(): () => void {
  if (!isCapacitor || !isAndroid || isBackHandlerRegistered || typeof window === 'undefined') {
    return () => {};
  }

  isBackHandlerRegistered = true;

  const handlePromise = App.addListener('backButton', () => {
    const ui = useUIStore.getState();
    const deviceStore = useDeviceStore.getState();
    const downloadStore = useDownloadStore.getState();

    // 1. Modals & Overlays (highest priority)
    if (ui.isAudioLabOpen) {
      ui.setAudioLabOpen(false);
      return;
    }
    if (ui.isQueueDrawerOpen) {
      ui.setQueueDrawerOpen(false);
      return;
    }
    if (ui.isQualityPanelOpen) {
      ui.setQualityPanelOpen(false);
      return;
    }
    if (ui.isAICompanionOpen) {
      ui.setAICompanionOpen(false);
      return;
    }
    if (ui.isSleepTimerOpen) {
      ui.setSleepTimerOpen(false);
      return;
    }
    if (ui.isCommandPaletteOpen) {
      ui.setCommandPaletteOpen(false);
      return;
    }
    if (deviceStore.isDevicePickerOpen) {
      deviceStore.setDevicePickerOpen(false);
      return;
    }
    if (downloadStore.isDownloadModalOpen) {
      downloadStore.closeDownloadModal();
      return;
    }

    // 2. Fullscreen Now Playing Player -> minimize to mini player
    if (ui.isFullscreenPlayerOpen) {
      ui.setFullscreenPlayerOpen(false);
      ui.setPlayerPresentationMode('mini');
      return;
    }

    // 3. Sub-views -> return to Home view
    if (ui.activeView !== 'home') {
      ui.setActiveView('home');
      return;
    }

    // 4. Default: Exit application cleanly
    App.exitApp();
  });

  return () => {
    handlePromise.then((h) => h.remove()).catch(() => {});
    isBackHandlerRegistered = false;
  };
}
