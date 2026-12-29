export const STALE_ONLINE_PAUSE_MS = 10 * 60 * 1000; // 10 minutes

export interface ResumeStatusInput {
  needsReload?: boolean;
  playbackState?: string | null;
  mediaItemCount?: number;
  expectedMediaId?: string | null;
  currentMediaId?: string | null;
  pausedDurationMs: number;
  isOnlineStream: boolean;
}

/**
 * Determines whether resuming after a pause should freshly reload the track
 * (to recover from OS-killed Media3 service, IDLE/ERROR states, mismatched queue,
 * or expired signed online stream URLs) instead of blindly calling player.play().
 */
export function shouldReloadOnResume(input: ResumeStatusInput): boolean {
  if (input.needsReload) return true;

  if (typeof input.mediaItemCount === 'number' && input.mediaItemCount <= 0) {
    return true;
  }

  const stateUpper = (input.playbackState || '').toUpperCase();
  if (stateUpper === 'IDLE' || stateUpper === 'ERROR' || stateUpper === 'UNKNOWN') {
    return true;
  }

  if (
    input.expectedMediaId &&
    input.currentMediaId &&
    input.expectedMediaId !== input.currentMediaId
  ) {
    return true;
  }

  if (input.isOnlineStream && input.pausedDurationMs >= STALE_ONLINE_PAUSE_MS) {
    return true;
  }

  return false;
}
