# AURA Mobile — Automatic Lyrics Navigation Root Cause Analysis

**Document Status:** Production-Ready & Verified  
**Date:** 2026-11-07  
**Engineers:** Senior Android Music Application Engineer & Media3/React Audio Specialist  
**Affected Files:**
- [`FullscreenPlayer.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/FullscreenPlayer.tsx)
- [`IntegratedLyricsPanel.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/IntegratedLyricsPanel.tsx)
- [`useAudioStore.ts`](file:///C:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts)

---

## 1. Problem Description

Whenever a user selected or started playing a song from:
- An Album track row
- An Artist top tracks list
- A Search result row
- Playback queue item

AURA Mobile unexpectedly navigated or smoothly scrolled down into the **Lyrics** section (Section B) without any user request or touch interaction.

The music player (Section A: album artwork, track title, scrubber bar, play/pause controls) was pushed off-screen, creating the false appearance that the application had forced the user into a separate lyrics screen. Furthermore, if a user manually scrolled back up to Section A, subsequent lyric timestamp transitions would periodically yank the screen right back down into Section B.

---

## 2. Full Selection & Execution Lifecycle Trace

```
UI Interaction (Track Row / Album / Artist / Search Tap)
   │
   ▼
useAudioStore.getState().playTrack(track)
   │
   ▼
playbackCoordinator.requestPlayback(track)
   │
   ▼
queueManager.play(track)
   │
   ▼
useAudioStore.getState().executePlayTrackInternal(track, { autoOpenPlayer: true })
   │
   ├── 1. Updates AudioStore state: currentTrack, isPlaying = true, currentTime = 0
   ├── 2. Opens FullscreenPlayer: setFullscreenPlayerOpen(true)
   └── 3. Dispatches async lyrics retrieval: fetchLyricsForTrack(track)
   │
   ▼
FullscreenPlayer.tsx mounts / renders
   │
   ├── Container: scrollContainerRef (vertical scroll container overflow-y-auto)
   ├── Section A: playerSectionRef (min-h-full: Artwork, Track Info, Controls)
   └── Section B: lyricsSectionRef (IntegratedLyricsPanel)
   │
   ▼
IntegratedLyricsPanel.tsx mounts inside Section B
   │
   ├── 1. Reads currentTrack and lyricsState from useAudioStore
   ├── 2. Computes activeIndex = 0 (since currentTime = 0 >= lines[0].time = 0.0)
   └── 3. Executes activeIndex useEffect:
          ┌────────────────────────────────────────────────────────────────────────┐
          │ activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' }) │  <-- FATAL FLAW
          └────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Precise Root Cause Identification

### Root Cause 1: CSSOM Spec Ancestor Scrolling via `Element.scrollIntoView()`
According to the W3C / CSSOM View Module specification:
> *"The `Element.scrollIntoView()` method scrolls the element's ancestor containers such that the element on which scrollIntoView() is called is visible to the user."*

`scrollIntoView()` is **not** scoped to the immediate scrollable parent `containerRef.current`. It walks up the entire DOM ancestor tree and scrolls **every single scrollable ancestor** until the element is centered in the viewport.

Because `scrollContainerRef.current` (the root container of `FullscreenPlayer.tsx` containing Section A and Section B) is a scrollable ancestor, calling `scrollIntoView()` on an element inside Section B caused the browser engine to scroll `scrollContainerRef.current` downwards until Section B occupied the viewport, forcefully scrolling Section A off the screen.

### Root Cause 2: Periodic Re-Triggering on Playback Position Updates
As the song played, `currentTime` advanced:
- At 0:00: `activeIndex = 0` -> fired `scrollIntoView()`.
- At 0:05: `activeIndex = 1` -> fired `scrollIntoView()`.
- At 0:12: `activeIndex = 2` -> fired `scrollIntoView()`.

Even if the user swiped up to look at album artwork or change the volume, the next timestamp transition re-triggered `useEffect([activeIndex])`, re-invoking `scrollIntoView()` and pulling the user back down to Section B against their will.

### Root Cause 3: Missing Scroll Isolation Between Section A and Section B
`IntegratedLyricsPanel` had no awareness of whether the user was actually viewing Section B or Section A. It ran its auto-scroll routines globally whenever `activeIndex >= 0`, regardless of viewport state.

---

## 4. Architectural Separation & Corrective Implementation

To permanently eliminate this failure, five discrete states were decoupled and established with strict invariants:

| State | Scope | Invariant |
| :--- | :--- | :--- |
| **Player Viewport Position** | `scrollContainerRef.current.scrollTop` | **Always starts at `0` (Section A)** whenever Now Playing opens or a song changes. |
| **Lyrics Section Visibility** | `isLyricsSectionVisible` | Tracked via continuous scroll threshold (`scrollTop >= 45% of viewport`). |
| **Lyrics Loading State** | `lyricsState.status` | Background async fetch; **never modifies DOM scroll coordinates**. |
| **Active Lyric Line** | `activeIndex` | Updates typography highlighting (`text-aura-cyan`) without touching outer page scroll. |
| **User Follow Mode** | `isAutoFollowEnabled` | Automatically pauses when user touches or scrolls lyrics manually; displays `[ Follow Live Lyrics ]` pill. |

---

## 5. Technical Modifications

### 5.1 Replacement of `scrollIntoView()` with Isolated Local Container Scrolling
In [`IntegratedLyricsPanel.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/IntegratedLyricsPanel.tsx):
```typescript
// BEFORE (Defective: pulled entire page down):
useEffect(() => {
  if (activeLineRef.current && containerRef.current && activeIndex >= 0) {
    activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}, [activeIndex]);

// AFTER (Correct: isolated strictly to containerRef without ancestor scrolling):
useEffect(() => {
  if (!isLyricsVisible || !isAutoFollowEnabled || activeIndex < 0) return;
  const container = containerRef.current;
  const activeEl = activeLineRef.current;
  if (!container || !activeEl) return;

  const targetTop = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
  container.scrollTo({
    top: Math.max(0, targetTop),
    behavior: 'smooth',
  });
}, [activeIndex, isLyricsVisible, isAutoFollowEnabled]);
```

### 5.2 Section Visibility & Initial Viewport Guarantee
In [`FullscreenPlayer.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/FullscreenPlayer.tsx):
```typescript
// Guarantees Section A (Music Player) is always the initial focused viewport
useEffect(() => {
  if (isFullscreenPlayerOpen && scrollContainerRef.current) {
    scrollContainerRef.current.scrollTop = 0;
    setIsLyricsSectionVisible(false);
  }
}, [isFullscreenPlayerOpen, currentTrack?.id]);

// Observes user-initiated vertical scroll progress
const handleContainerScroll = (e: React.UIEvent<HTMLDivElement>) => {
  const target = e.currentTarget;
  const threshold = (playerSectionRef.current?.clientHeight || target.clientHeight) * 0.45;
  const isVisible = target.scrollTop >= threshold;
  if (isVisible !== isLyricsSectionVisible) {
    setIsLyricsSectionVisible(isVisible);
  }
};
```

### 5.3 User-Driven Follow-Lyrics Suspension
When the user touches or wheel-scrolls inside the lyrics box:
1. `isAutoFollowEnabled` is set to `false`.
2. Automatic centering is suspended, allowing the user to browse upcoming or past lyrics freely.
3. A tactile pill `[ Follow Live Lyrics ]` appears.
4. Tapping the pill or tapping any lyric line to seek immediately re-enables `isAutoFollowEnabled = true` and re-centers the active line.

---

## 6. Verification Status

Verified via automated test suites:
- `tests/lyricsNavigationAndTranslation.test.ts` (Part 1, tests 1–5): **100% PASS**
- `tests/integratedLyricsExperience.test.ts`: **100% PASS**
- `tests/fullscreenPlayerHookStability.test.ts`: **100% PASS**

