import { registerPlugin, PluginListenerHandle } from '@capacitor/core';

export interface BackendInfo {
  status: string;
  port: number;
  url: string;
  platform: string;
  dbPath?: string;
  loopbackToken?: string;
}

export interface AuraBackendPluginInterface {
  getBackendInfo(): Promise<BackendInfo>;
  requestAudioFocus(): Promise<{ granted: boolean }>;
  abandonAudioFocus(): Promise<{ abandoned: boolean }>;
  openExternalUrl(options: { url: string }): Promise<{ opened: boolean }>;
  saveToPhoneDownloads(options: {
    filename: string;
    mimeType?: string;
    title?: string;
    artist?: string;
    album?: string;
    base64Data?: string;
    sourceFilePath?: string;
  }): Promise<{ success: boolean; path: string; filename: string }>;
  addListener(eventName: string, listenerFunc: (data: any) => void): Promise<PluginListenerHandle> & PluginListenerHandle;
  removeAllListeners(): Promise<void>;
}

export const NativeBackend = registerPlugin<AuraBackendPluginInterface>('AuraBackend');
