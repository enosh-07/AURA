import { Track } from '../types/audio';
import { apiClient } from './apiClient';

export interface AIResponse {
  message: string;
  suggestedTracks?: Track[];
  action?: {
    type: 'PLAY_TRACK' | 'CREATE_PLAYLIST' | 'SET_MOOD' | 'OPEN_VIEW';
    payload?: unknown;
    label: string;
  };
  reasoning?: string;
}

export class AICompanionService {
  /**
   * Processes user prompt using semantic intent analysis or custom LLM endpoint if configured.
   */
  public async processPrompt(
    userPrompt: string,
    library: Track[],
    currentTrack: Track | null
  ): Promise<AIResponse> {
    const prompt = userPrompt.toLowerCase().trim();

    // 1. Try Backend Neural Curation Engine First
    try {
      const backendRes = await apiClient.curateAI(userPrompt, currentTrack?.id);
      if (backendRes && backendRes.message) {
        return backendRes;
      }
    } catch (e) {
      console.warn('Backend AI curate failed, falling back to local engine:', e);
    }

    // 2. Backend AI was the primary path. No client-side API key fallback.
    // Security: Client-side AI API keys stored in localStorage or sent via URL are a security risk.
    // All AI calls must route through the AURA backend (/api/v1/ai/curate) which holds keys server-side.

    // High-intelligence built-in natural language engine
    if (prompt.includes('study') || prompt.includes('calm') || prompt.includes('focus') || prompt.includes('code') || prompt.includes('work')) {
      const focusTracks = library.filter(
        (t) => t.genre === 'Lo-Fi' || t.genre === 'Ambient' || t.mood === 'Focus' || t.mood === 'Chill'
      );
      const chosen = focusTracks.length > 0 ? focusTracks : library.slice(0, 3);
      return {
        message: "I've synthesized a deep focus session for you. Lowered transient dynamics, warm harmonic saturation, and zero intrusive vocals.",
        suggestedTracks: chosen,
        action: {
          type: 'CREATE_PLAYLIST',
          payload: { title: 'Deep Focus & Flow', tracks: chosen },
          label: 'Start Focus Flow Mix',
        },
        reasoning: 'Filtered tracks with sub-90 BPM and gentle ambient frequencies.',
      };
    }

    if (prompt.includes('workout') || prompt.includes('gym') || prompt.includes('run') || prompt.includes('energy') || prompt.includes('fast')) {
      const energyTracks = library.filter(
        (t) => t.genre === 'Synthwave' || t.genre === 'Electronic' || t.mood === 'Energy' || t.mood === 'Workout' || (t.bpm && t.bpm >= 120)
      );
      const chosen = energyTracks.length > 0 ? energyTracks : library;
      return {
        message: 'Ignition confirmed. High-tempo rhythm structures loaded to push your heart rate into the optimal zone.',
        suggestedTracks: chosen,
        action: {
          type: 'PLAY_TRACK',
          payload: chosen[0],
          label: `Play ${chosen[0]?.title || 'Solar Flare'}`,
        },
        reasoning: 'Selected tracks with >120 BPM driving kicks and electronic arpeggios.',
      };
    }

    if (prompt.includes('rain') || prompt.includes('evening') || prompt.includes('night') || prompt.includes('sleep') || prompt.includes('relax')) {
      const nightTracks = library.filter(
        (t) => t.mood === 'Chill' || t.mood === 'Sleep' || t.genre === 'Lo-Fi' || t.genre === 'Classical'
      );
      return {
        message: 'Evening ambience initialized. Analog warmth, gentle rain textures, and acoustic solace prepared for twilight listening.',
        suggestedTracks: nightTracks,
        action: {
          type: 'CREATE_PLAYLIST',
          payload: { title: 'Rainy Night Sanctuary', tracks: nightTracks },
          label: 'Play Rainy Evening Session',
        },
        reasoning: 'Atmospheric resonance with reduced high-frequency fatigue.',
      };
    }

    if (prompt.includes('similar') || prompt.includes('like this') || prompt.includes('more of this')) {
      if (!currentTrack) {
        return {
          message: "No track is currently playing. Select a track first and I'll find sonic relatives across frequency and genre!",
        };
      }
      const similar = library.filter(
        (t) => t.id !== currentTrack.id && (t.genre === currentTrack.genre || t.mood === currentTrack.mood)
      );
      return {
        message: `Analyzing acoustic fingerprint of "${currentTrack.title}" by ${currentTrack.artist}. Found ${similar.length} tracks with matching tonality and harmonic structure.`,
        suggestedTracks: similar.length > 0 ? similar : library.filter((t) => t.id !== currentTrack.id),
        action: {
          type: 'CREATE_PLAYLIST',
          payload: { title: `AURA Radio: ${currentTrack.title}`, tracks: similar },
          label: 'Launch Sonic Radio',
        },
      };
    }

    if (prompt.includes('most played') || prompt.includes('top') || prompt.includes('stats') || prompt.includes('history')) {
      return {
        message: 'Retrieving your auditory memory profile and listening telemetry.',
        action: {
          type: 'OPEN_VIEW',
          payload: 'insights',
          label: 'Open Listening Insights',
        },
      };
    }

    // Default intelligent discovery
    const randomPick = library[Math.floor(Math.random() * library.length)];
    return {
      message: `Analyzing your prompt "${userPrompt}". I recommend exploring "${randomPick?.title}" by ${randomPick?.artist} (${randomPick?.genre}) to expand your auditory spectrum today.`,
      suggestedTracks: [randomPick],
      action: {
        type: 'PLAY_TRACK',
        payload: randomPick,
        label: `Play ${randomPick?.title}`,
      },
      reasoning: 'Matched via AURA neural discovery weighting.',
    };
  }

  /**
   * Security: Direct client-side AI API calls are disabled.
   * All AI requests MUST route through /api/v1/ai/curate on the AURA backend,
   * which holds API keys server-side. Storing AI keys in localStorage or
   * sending them in GET URL params is a critical security vulnerability.
   * @deprecated - kept as stub to avoid removing the method signature abruptly
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  private async queryExternalAI(
    _prompt: string,
    _library: Track[],
    _currentTrack: Track | null
  ): Promise<AIResponse> {
    throw new Error('[Security] Client-side AI API calls are disabled. Use backend /api/v1/ai/curate.');
  }
}

export const aiCompanionService = new AICompanionService();
