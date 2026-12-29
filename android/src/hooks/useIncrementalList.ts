import { useEffect, useMemo, useRef, useState } from 'react';

export interface IncrementalListOptions {
  initialCount?: number;
  stepCount?: number;
  resetKey?: string | number;
}

export function computeVisibleWindowCount(totalCount: number, visibleLimit: number): number {
  if (totalCount <= 0) return 0;
  return Math.min(totalCount, Math.max(1, visibleLimit));
}

/**
 * Incrementally expands large track lists on scroll via IntersectionObserver
 * so 500-2,000+ track libraries stay 90 Hz responsive without upfront DOM bloat.
 */
export function useIncrementalList<T>(
  items: readonly T[],
  options: IncrementalListOptions = {}
) {
  const initialCount = options.initialCount ?? 40;
  const stepCount = options.stepCount ?? 40;
  const resetKey = options.resetKey ?? '';

  const [limit, setLimit] = useState<number>(initialCount);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLimit(initialCount);
  }, [initialCount, resetKey]);

  const effectiveCount = computeVisibleWindowCount(items.length, limit);
  const hasMore = effectiveCount < items.length;
  const remainingCount = Math.max(0, items.length - effectiveCount);

  const visibleItems = useMemo(() => {
    if (effectiveCount >= items.length) return items;
    return items.slice(0, effectiveCount);
  }, [items, effectiveCount]);

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setLimit((prev) => Math.min(items.length, prev + stepCount));
        }
      },
      { rootMargin: '320px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, items.length, stepCount]);

  const showMore = () => {
    setLimit((prev) => Math.min(items.length, prev + stepCount));
  };

  return {
    visibleItems,
    hasMore,
    remainingCount,
    totalCount: items.length,
    sentinelRef,
    showMore,
  };
}
