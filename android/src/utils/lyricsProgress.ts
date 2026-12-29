/**
 * Computes smooth 0..1 progressive sing-along fill ratio for the active synced lyric line.
 */
export function computeLyricLineProgress(
  currentTime: number,
  lineStartTime: number,
  nextLineTime?: number | null
): number {
  if (!Number.isFinite(currentTime) || !Number.isFinite(lineStartTime)) return 0;
  if (currentTime <= lineStartTime) return 0;

  const rawDuration =
    typeof nextLineTime === 'number' && Number.isFinite(nextLineTime) && nextLineTime > lineStartTime
      ? nextLineTime - lineStartTime
      : 4.2;
  // Cap active sweep at 7.5s so instrumental breaks finish cleanly without freezing mid-line
  const activeSpan = Math.max(0.4, Math.min(7.5, rawDuration));
  return Math.max(0, Math.min(1, (currentTime - lineStartTime) / activeSpan));
}
