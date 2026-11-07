/**
 * AURA Mobile — Feature Flags Service
 * =====================================
 * Lightweight, safe, zero-dependency feature flag architecture.
 * Controls progressive rollout and toggling of all 12 core AURA features.
 * Persists toggles to localStorage with fallback to safe production defaults.
 */

import { useState, useEffect } from 'react';

export type FeatureFlagKey =
  | 'gesturePlayer'
  | 'dailyMixIntelligence'
  | 'playbackTimeline'
  | 'audioTransparency'
  | 'adaptiveHomeScreen'
  | 'lyricsIntelligence'
  | 'artistReleaseRadar'
  | 'smartSleepMode'
  | 'audioLab'
  | 'musicDNA'
  | 'smartQueueAssistant'
  | 'adaptiveAmbientPlayer';

export interface FeatureFlagMeta {
  key: FeatureFlagKey;
  name: string;
  description: string;
  defaultEnabled: boolean;
  category: 'player' | 'discovery' | 'library' | 'dsp' | 'intelligence';
}

export const FEATURE_FLAG_REGISTRY: Record<FeatureFlagKey, FeatureFlagMeta> = {
  gesturePlayer: {
    key: 'gesturePlayer',
    name: 'Gesture Player',
    description: 'Artwork swipe navigation, double-tap seek, and mini-player expand/collapse gestures.',
    defaultEnabled: true,
    category: 'player',
  },
  dailyMixIntelligence: {
    key: 'dailyMixIntelligence',
    name: 'Daily Mix Intelligence',
    description: 'Dynamic personalized daily mixes with mood, energy, and cross-language catalog partitioning.',
    defaultEnabled: true,
    category: 'discovery',
  },
  playbackTimeline: {
    key: 'playbackTimeline',
    name: 'Playback Timeline',
    description: 'Chronologically grouped listening history with relative timestamps and context preservation.',
    defaultEnabled: true,
    category: 'library',
  },
  audioTransparency: {
    key: 'audioTransparency',
    name: 'Verified Audio Transparency',
    description: 'Truthful audio pipeline diagnostics distinguishing codec, bitrate, and genuine lossless delivery.',
    defaultEnabled: true,
    category: 'player',
  },
  adaptiveHomeScreen: {
    key: 'adaptiveHomeScreen',
    name: 'Adaptive Home Screen',
    description: 'Personalized discovery feed reflecting user listening patterns with deterministic fallbacks.',
    defaultEnabled: true,
    category: 'discovery',
  },
  lyricsIntelligence: {
    key: 'lyricsIntelligence',
    name: 'Lyrics Intelligence',
    description: 'Synchronized live vocal timestamps with line seeking, instrumental detection, and error recovery.',
    defaultEnabled: true,
    category: 'player',
  },
  artistReleaseRadar: {
    key: 'artistReleaseRadar',
    name: 'Artist Release Radar',
    description: 'Track followed artists with bounded release checking, metadata deduplication, and 1-hour caching.',
    defaultEnabled: true,
    category: 'discovery',
  },
  smartSleepMode: {
    key: 'smartSleepMode',
    name: 'Smart Sleep Mode',
    description: 'Sleep timer with track-end alignment, exponential decibel volume fade, and safe cancellation.',
    defaultEnabled: true,
    category: 'player',
  },
  audioLab: {
    key: 'audioLab',
    name: 'Audio Lab',
    description: 'Acoustic laboratory with 64-bit DSP, 10-band Graphic & Parametric EQ, and real-time spectrum analysis.',
    defaultEnabled: true,
    category: 'dsp',
  },
  musicDNA: {
    key: 'musicDNA',
    name: 'Music DNA',
    description: 'Listening analytics, genre distributions, listening streaks, and acoustic affinity telemetry.',
    defaultEnabled: true,
    category: 'intelligence',
  },
  smartQueueAssistant: {
    key: 'smartQueueAssistant',
    name: 'Smart Queue Assistant',
    description: 'Explainable acoustic recommendations, Infinite Song Radio, and strict manual queue precedence.',
    defaultEnabled: true,
    category: 'intelligence',
  },
  adaptiveAmbientPlayer: {
    key: 'adaptiveAmbientPlayer',
    name: 'Adaptive Ambient Player',
    description: 'Dynamic album-derived visual accents, ambient glow lighting, and reduced-motion compliance.',
    defaultEnabled: true,
    category: 'player',
  },
};

const STORAGE_KEY = 'aura_feature_flags_v1';

class FeatureFlagsService {
  private flags: Record<FeatureFlagKey, boolean>;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.flags = this.loadFlags();
  }

  private getDefaultFlags(): Record<FeatureFlagKey, boolean> {
    const defaults = {} as Record<FeatureFlagKey, boolean>;
    for (const key of Object.keys(FEATURE_FLAG_REGISTRY) as FeatureFlagKey[]) {
      defaults[key] = FEATURE_FLAG_REGISTRY[key].defaultEnabled;
    }
    return defaults;
  }

  private loadFlags(): Record<FeatureFlagKey, boolean> {
    const defaults = this.getDefaultFlags();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          return { ...defaults, ...parsed };
        }
      }
    } catch (e) {
      console.warn('[FeatureFlags] Could not read stored flags, using defaults:', e);
    }
    return defaults;
  }

  private persistFlags(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.flags));
      }
    } catch (e) {
      console.warn('[FeatureFlags] Could not persist flags:', e);
    }
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.error('[FeatureFlags] Listener notification error:', err);
      }
    });
  }

  public isEnabled(key: FeatureFlagKey): boolean {
    return this.flags[key] ?? FEATURE_FLAG_REGISTRY[key]?.defaultEnabled ?? true;
  }

  public setEnabled(key: FeatureFlagKey, enabled: boolean): void {
    this.flags[key] = enabled;
    this.persistFlags();
  }

  public toggle(key: FeatureFlagKey): boolean {
    const next = !this.isEnabled(key);
    this.setEnabled(key, next);
    return next;
  }

  public getAllFlags(): Record<FeatureFlagKey, boolean> {
    return { ...this.flags };
  }

  public resetAll(): void {
    this.flags = this.getDefaultFlags();
    this.persistFlags();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const featureFlags = new FeatureFlagsService();

/**
 * React hook to reactively subscribe to a single feature flag.
 */
export function useFeatureFlag(key: FeatureFlagKey): boolean {
  const [enabled, setEnabled] = useState<boolean>(() => featureFlags.isEnabled(key));

  useEffect(() => {
    setEnabled(featureFlags.isEnabled(key));
    const unsubscribe = featureFlags.subscribe(() => {
      setEnabled(featureFlags.isEnabled(key));
    });
    return unsubscribe;
  }, [key]);

  return enabled;
}

/**
 * React hook to reactively subscribe to all feature flags.
 */
export function useFeatureFlags(): Record<FeatureFlagKey, boolean> {
  const [flags, setFlags] = useState<Record<FeatureFlagKey, boolean>>(() => featureFlags.getAllFlags());

  useEffect(() => {
    setFlags(featureFlags.getAllFlags());
    const unsubscribe = featureFlags.subscribe(() => {
      setFlags(featureFlags.getAllFlags());
    });
    return unsubscribe;
  }, []);

  return flags;
}
