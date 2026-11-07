/**
 * AURA Native Audio Interruption & Focus Service
 * ===============================================
 * Handles Android system-level audio events:
 * 1. Audio Focus Changes (incoming phone calls, GPS navigation, alarms, other apps)
 * 2. Headset / Bluetooth Disconnections (ACTION_AUDIO_BECOMING_NOISY)
 */

import { isAndroid } from './platform';
import { NativeBackend } from './nativeBackend';
import { useAudioStore } from '../stores/useAudioStore';

let isInitialized = false;
let pausedByAudioFocus = false;
let previousVolume = 1.0;

export function registerNativeAudioInterruptionListeners(): void {
  if (!isAndroid || isInitialized || typeof window === 'undefined') return;

  isInitialized = true;
  const plugin = NativeBackend;

  // 1. Listen for Android Audio Focus changes (Calls, Alarms, Turn-by-Turn GPS)
  plugin.addListener('audioFocusChange', (data: { state: string; shouldPause?: boolean; shouldDuck?: boolean; shouldResume?: boolean }) => {
    const audioStore = useAudioStore.getState();
    const isPlaying = audioStore.isPlaying;

    if (data.shouldPause) {
      if (audioStore.isPlaying) {
        pausedByAudioFocus = true;
        audioStore.togglePlay(); // Idempotent Pause
        console.info('[NativeAudio] Paused playback due to audio focus loss (call/alarm):', data.state);
      }
    } else if (data.shouldDuck) {
      if (audioStore.isPlaying) {
        previousVolume = audioStore.volume;
        audioStore.setVolume(Math.max(0.15, previousVolume * 0.3));
        console.info('[NativeAudio] Ducked audio volume for system notification');
      }
    } else if (data.shouldResume) {
      if (pausedByAudioFocus) {
        pausedByAudioFocus = false;
        audioStore.setVolume(previousVolume);
        if (!audioStore.isPlaying) {
          audioStore.togglePlay(); // Idempotent Resume
        }
        console.info('[NativeAudio] Resumed playback after audio focus regained');
      } else {
        audioStore.setVolume(previousVolume);
      }
    }
  });

  // 2. Headset Unplug / Bluetooth Disconnect Protection
  plugin.addListener('audioBecomingNoisy', () => {
    const audioStore = useAudioStore.getState();
    if (audioStore.isPlaying) {
      audioStore.togglePlay(); // Immediately pause to protect user privacy
      console.info('[NativeAudio] Headset or Bluetooth disconnected. Playback paused immediately.');
    }
  });

  // Request focus on initial setup if audio starts
  console.info('[NativeAudio] Native Android audio interruption listeners active.');
}

export async function requestNativeAudioFocus(): Promise<boolean> {
  if (!isAndroid || typeof window === 'undefined') return true;
  try {
    const res = await NativeBackend.requestAudioFocus();
    return !!res?.granted;
  } catch (err) {
    console.warn('[NativeAudio] Could not request audio focus:', err);
  }
  return true;
}

export async function abandonNativeAudioFocus(): Promise<void> {
  if (!isAndroid || typeof window === 'undefined') return;
  try {
    await NativeBackend.abandonAudioFocus();
  } catch (err) {
    console.warn('[NativeAudio] Could not abandon audio focus:', err);
  }
}
