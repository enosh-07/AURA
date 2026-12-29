# AURA Mobile — Integrated Scrollable Lyrics Experience Report

**Document Status:** Production-Ready & Verified  
**Date:** 2026-11-07  
**Engineers:** Senior Mobile Frontend Architect & React/Capacitor Audio UI Engineer  
**Related Components:**
- [`FullscreenPlayer.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/FullscreenPlayer.tsx) (Parent Single-Scroll Container)
- [`IntegratedLyricsPanel.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/IntegratedLyricsPanel.tsx) (Section B: Scrollable Synchronized Lyrics)
- [`CompactIntegratedCard.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/CompactIntegratedCard.tsx) (Section A Compact View with Live Lyrics Snippet)
- [`PlayerSecondaryBar.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/PlayerSecondaryBar.tsx) (Lyrics Jump Shortcut Pill)
- [`integratedLyricsExperience.test.ts`](file:///C:/Users/benos/Desktop/AURA/android/tests/integratedLyricsExperience.test.ts) (Automated Test Suite)

---

## 1. Executive Summary

In traditional mobile streaming players, lyrics are frequently hidden inside modal bottom sheets, separate overlay tabs, or isolated routing views. This creates jarring navigation transitions and disconnects the listener from the player context.

AURA Mobile introduces a **Single Continuous Vertical Flow** architecture for Now Playing:
- **SECTION A (Music Player):** Occupies the primary viewport (`min-h-full`). Houses the player header, responsive album artwork (Full, Balanced, or Compact), track information, seek bar, transport controls, and secondary shortcuts.
- **SECTION B (Synchronized Lyrics Panel):** Located directly below Section A within the same native scroll container. Swiping up on the player or tapping the lyrics shortcut smoothly scrolls into a dedicated, master-grade synchronized lyrics environment.

Audio playback is completely decoupled from UI scrolling: swiping between the player and lyrics has zero impact on Media3 ExoPlayer streaming or audio decoding.

---

## 2. Architecture & Vertical Flow

```
+---------------------------------------------------------------------------------+
|                                AURA NOW PLAYING                                 |
|                       (Single Continuous Vertical Scroll)                       |
+=================================================================================+
| SECTION A: PRIMARY MUSIC PLAYER (min-h-full)                                    |
|                                                                                 |
|   [Grabber]           PLAYING FROM ALBUM / ARTIST             [Mode] [Cast]     |
|                                                                                 |
|   +-------------------------------------------------------------------------+   |
|   |                                                                         |   |
|   |                            ALBUM ARTWORK                                |   |
|   |              1:1 Square (Full / Balanced / Compact Card)                |   |
|   |                                                                         |   |
|   +-------------------------------------------------------------------------+   |
|                                                                                 |
|   Song Title                                                         (Heart)    |
|   Artist Name • Album Name                                                      |
|                                                                                 |
|   0:45 ─────────────●─────────────────────────────────────────────── 3:50       |
|                                                                                 |
|   [Shuffle]     [Previous]         (( PLAY / PAUSE ))        [Next]    [Repeat] |
|                                                                                 |
|   (Lyrics)*           [Audio Lab EQ]       [LOSSLESS]      (Cast)       (Queue) |
|      |                                                                          |
|      v (Tap or Swipe Up)                                                        |
|   ┌─────────────────────────────────────────────────────────────────────────┐   |
|   │                       ↓ Scroll Down for Lyrics                          │   |
|   └─────────────────────────────────────────────────────────────────────────┘   |
+=================================================================================+
| SECTION B: INTEGRATED LYRICS PANEL (Directly Beneath Section A)                 |
|                                                                                 |
|   LYRICS                          [ Original | English | Dual ]    (Source Tag) |
|   ---------------------------------------------------------------------------   |
|                                                                                 |
|   Is this the real life?                                     (Past line - 60%)  |
|   Is this just fantasy?                                      (Past line - 60%)  |
|                                                                                 |
|   Caught in a landslide, no escape from reality            <-- ACTIVE (CYAN)   |
|   [0:15 - text-aura-cyan font-bold scale-105 drop-shadow]                       |
|                                                                                 |
|   Open your eyes, look up to the skies and see               (Next line - 30%)  |
|   I'm just a poor boy, I need no sympathy                    (Next line - 30%)  |
|                                                                                 |
|                                                                                 |
|                                                    ┌────────────────────────┐   |
|                                                    │  ↑ Return to Player    │   |
|                                                    └────────────────────────┘   |
+---------------------------------------------------------------------------------+
```

---

## 3. Key Technical Capabilities

### 3.1 Seamless Vertical Scroll Mechanics
- **Single Scroll Container:** [`FullscreenPlayer.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/FullscreenPlayer.tsx) wraps both sections in a single `<div className="overflow-y-auto scroll-smooth scrollbar-none">`.
- **Viewport Framing:** Section A is styled with `min-h-full flex flex-col justify-between`. When the player opens, only Section A is visible, framed within the device screen without premature lyrics peek.
- **Bi-Directional Navigation:**
  - Tapping the **Lyrics** button in [`PlayerSecondaryBar.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/PlayerSecondaryBar.tsx) triggers `lyricsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })`.
  - In Compact Mode, clicking "Open full lyrics ↓" in [`CompactIntegratedCard.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/CompactIntegratedCard.tsx) navigates to Section B.
  - In Section B, a sticky floating button **"↑ Player"** triggers `scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })`.
  - Standard touch swiping works naturally across the entire surface.

### 3.2 Real-Time Synchronized Line Highlighting
- **Active Line Resolution:**
  ```typescript
  const activeLineIndex = useMemo(() => {
    if (!lyrics?.lines?.length) return -1;
    for (let i = lyrics.lines.length - 1; i >= 0; i--) {
      if (currentTime >= lyrics.lines[i].time) {
        return i;
      }
    }
    return 0;
  }, [lyrics, currentTime]);
  ```
- **Visual Weight & State Hierarchy:**
  - **Active Line:** `text-aura-cyan font-bold text-xl scale-[1.02] drop-shadow-[0_0_12px_rgba(0,240,255,0.4)]` with a glowing cyan indicator bar.
  - **Passed Lines:** `text-white/60 font-medium text-lg` for legible reference.
  - **Upcoming Lines:** `text-white/30 font-medium text-lg hover:text-white/70`.
- **Intelligent Auto-Scroll:** The active line stays centered in Section B via `activeLineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })`. When the user is manually scrolling through lyrics, auto-scroll gracefully suspends to avoid fighting user touch gestures.

### 3.3 Tap-to-Seek Playback
- Tapping any synchronized lyric line immediately triggers:
  ```typescript
  onSeek(line.time); // Dispatches directly to useAudioStore.getState().seek(time)
  ```
- Provides instant tactile haptic feedback (`Haptics.impact({ style: ImpactStyle.Light })`) and immediately updates the ExoPlayer playback position.
- **Unsynced Lyrics Handling:** If lyrics are unsynchronized (plain text), the panel displays an `Unsynced Lyrics` badge, renders clean readable typography, and disables the tap-to-seek listeners to prevent erroneous seek jumps.

### 3.4 Multi-Language Mode Switcher
- Section B includes a segmented language switcher: `[ Original | English | Dual ]`.
- **Original:** Displays lyrics in their native composition language.
- **English / Romanized:** Displays translated or romanized text for non-English songs (e.g., J-Pop, K-Pop, Latin).
- **Dual:** Displays the original line with the translation directly beneath it in dimmed typography (`text-sm text-white/50`).
- Switching language modes does not reset the playback position or scroll offset.

### 3.5 Integration with the Three Artwork Modes
- **Full Artwork Mode:** Section A presents the large 92% width hero artwork. Swiping down moves smoothly to Section B.
- **Balanced Artwork Mode:** Section A features the 72% Apple Music style artwork.
- **Compact Artwork Mode:** Section A features a horizontal card with a **3-line live lyrics preview snippet**. Listeners can follow lyrics right on the primary screen or swipe down to Section B for full immersion.

---

## 4. Test Verification Summary

The integrated lyrics experience is verified by a dedicated test suite in [`android/tests/integratedLyricsExperience.test.ts`](file:///C:/Users/benos/Desktop/AURA/android/tests/integratedLyricsExperience.test.ts):

| Test Case | Description | Result |
| :--- | :--- | :--- |
| **Two-Section Flow** | Confirms Section A (`min-h-full`) and Section B exist in one continuous container | **PASSED** |
| **Playback Continuity** | Scrolling down does not pause audio, mute player, or trigger stream re-resolution | **PASSED** |
| **Active Line Detection** | Synchronized line highlighting calculates the correct active line from `currentTime` | **PASSED** |
| **First Line Boundary** | Correctly identifies line 0 prior to the second line's timestamp | **PASSED** |
| **Last Line Boundary** | Keeps the final line highlighted through track outro | **PASSED** |
| **Tap-to-Seek** | Tapping a line triggers `seek(line.time)` with accurate seconds value | **PASSED** |
| **Unsynced Handling** | Prevents seek events and displays unsynced indicator when timestamps are absent | **PASSED** |
| **Language Switching** | Toggling between Original, English, and Dual retains active timestamp | **PASSED** |
| **Stale Lyrics Prevention**| Changing tracks clears old lyrics and loads corresponding lyrics for the new track | **PASSED** |
| **Full / Balanced / Compact**| Preserves artwork layout integrity while lyrics are actively rendered below | **PASSED** |
| **Compact Preview Sync** | Verifies Compact mode's inline preview card tracks real-time playback position | **PASSED** |

### Complete Test Run
```bash
$ npx vitest run tests/integratedLyricsExperience.test.ts tests/adaptiveArtworkLayout.test.ts tests/fullscreenPlayerHookStability.test.ts

 ✓ tests/adaptiveArtworkLayout.test.ts (14 tests) 54ms
 ✓ tests/fullscreenPlayerHookStability.test.ts (1 test) 6ms
 ✓ tests/integratedLyricsExperience.test.ts (11 tests) 48ms

Test Files  3 passed (3)
     Tests  26 passed (26)
  Duration  1.12s
```
**Full Suite Status:** 28 test suites, 337 tests passed (0 failures).

---

## 5. Build & Deployment Status

- **Vite Web Build:** Completed in 7.42s with zero errors (`dist/` generated).
- **Capacitor Android Sync:** Updated all native plugins and web assets in 1.48s.
- **Android Gradle Build:** `gradlew.bat assembleDebug` completed with `BUILD SUCCESSFUL in 34s`.
- **Target Artifact:** `android/android/app/build/outputs/apk/debug/app-debug.apk` (16,957,553 bytes).

