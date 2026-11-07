# AURA Mobile — Premium Now Playing Redesign Report

**Document Status:** Production-Ready & Verified  
**Date:** 2026-11-07  
**Engineers:** Senior Mobile Product Designer & React/Capacitor UI Engineer  
**Component Architecture:**
- [`FullscreenPlayer.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/FullscreenPlayer.tsx) (Orchestrator & Single Continuous Scroll View)
- [`PlayerHeader.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/PlayerHeader.tsx) (Clean Top Header with Safe Area Insets)
- [`PlayerArtwork.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/PlayerArtwork.tsx) (1:1 Square Artwork with Ambient Glow)
- [`PlayerTrackInfo.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/PlayerTrackInfo.tsx) (Song Title, Artist, Tactile Heart Toggle)
- [`PlayerTransportControls.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/PlayerTransportControls.tsx) (High-Contrast Transport Buttons)
- [`PlayerSecondaryBar.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/PlayerSecondaryBar.tsx) (Lyrics, Quality, EQ, Queue, Cast)
- [`CompactIntegratedCard.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/CompactIntegratedCard.tsx) (Compact Integrated Header & Live Lyrics Snippet)
- [`IntegratedLyricsPanel.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/IntegratedLyricsPanel.tsx) (Integrated Section B)

---

## 1. Executive Summary

AURA Mobile's Now Playing screen has been upgraded to a native, sophisticated, master-grade mobile player inspired by premium streaming experiences (Apple Music and Spotify). The player features deep black and charcoal OLED foundations (`#08080c`), subtle palette-derived ambient canvas lighting, elegant typography, minimal icons, and three visibly distinct artwork layout compositions that go beyond mere image scaling:

1. **Full Artwork Mode:** Large, immersive edge-to-edge album cover art commanding 90–95% of viewport width.
2. **Balanced Artwork Mode (Default):** Balanced Apple Music proportions (65–75% width) with harmonious vertical breathing room.
3. **Compact Artwork Mode:** An integrated horizontal card combining a 100–110px square artwork with track metadata, audio badge, and an inline live synchronized lyrics preview snippet card.

---

## 2. Visual Direction & Hierarchy

```
+---------------------------------------------------------------------------------+
|                                AURA NOW PLAYING                                 |
+---------------------------------------------------------------------------------+
|   [Grabber Pill]                                                                |
|   (v) Down Chevron      PLAYING FROM ALBUM / ARTIST      [ArtMode] [Cast] [Share] |
|                                                                                 |
|   +-------------------------------------------------------------------------+   |
|   |                                                                         |   |
|   |                            ALBUM ARTWORK                                |   |
|   |                    1:1 Square Aspect Ratio Container                    |   |
|   |                    (Full / Balanced / Compact Card)                     |   |
|   |                                                                         |   |
|   +-------------------------------------------------------------------------+   |
|                                                                                 |
|   Song Title                                                         (Heart)    |
|   Artist Name • Album Name                                           (...)      |
|                                                                                 |
|   0:45 ─────────────●─────────────────────────────────────────────── 3:50       |
|                                                                                 |
|   [Shuffle]     [Previous]         (( PLAY / PAUSE ))        [Next]    [Repeat] |
|                                                                                 |
|   (Lyrics)            [Audio Lab EQ]       [LOSSLESS]      (Cast)       (Queue) |
|                                                                                 |
|                             ↓ Scroll Down for Lyrics                            |
+---------------------------------------------------------------------------------+
|                        SECTION B: INTEGRATED LYRICS PANEL                       |
|   • Live synchronized text highlighting (AURA Cyan glow)                        |
|   • Tap-to-seek playback integration                                            |
|   • Language mode switcher: [ Original | English | Dual ]                       |
|   • [↑ Return to Player] floating shortcut                                      |
+---------------------------------------------------------------------------------+
```

---

## 3. The Three Distinct Layout Compositions

### Composition 1: Full Artwork (`full`)
- **Visual Focus:** The album cover art is the hero element of the screen.
- **Dimensions:** Allocated 90–95% of screen width ($\min(vw \times 0.92, 420\text{px})$) with a deep natural drop shadow (`shadow-[0_24px_50px_-10px_rgba(0,0,0,0.8)]`) and `rounded-3xl` corners.
- **Controls Reflow:** Control padding compresses (`gap-0.5 sm:gap-1`), track title adjusts to `18–20px`, play/pause button scales to `56–60px`. All playback controls remain fully accessible above navigation safe areas without scrolling.

### Composition 2: Balanced Artwork (`balanced` — Default)
- **Visual Focus:** Classic Apple Music proportions balancing artwork prominence with transport controls.
- **Dimensions:** Allocated 65–75% of screen width ($\min(vw \times 0.72, 320\text{px})$) with `rounded-2xl` corners.
- **Controls Reflow:** Standard vertical rhythm (`gap-1 sm:gap-1.5`), track title at `20–22px`, central play button at `60–64px`, generous waveform padding.

### Composition 3: Compact Artwork (`compact`)
- **Visual Focus:** A completely different layout composition designed for power users who want metadata and live lyrics directly in the primary player view.
- **Integrated Header Card:** Rather than a small centered box, the artwork is integrated side-by-side with the track details inside a glass container (`bg-white/[0.04] border border-white/10 rounded-2xl p-3.5`).
- **Live Lyrics Preview Snippet:** Displays the current active synchronized lyric line in real-time with upcoming lines and an "Open full lyrics ↓" prompt.
- **Expanded Space:** Relaxed vertical room (`gap-1.5 sm:gap-2`), larger track title (`22–24px`), play button at `64–68px`.

---

## 4. Player Header & Navigation

The player header ([`PlayerHeader.tsx`](file:///C:/Users/benos/Desktop/AURA/android/src/components/player/PlayerHeader.tsx)) provides:
- **Status Bar Respect:** Dynamically queries `max(var(--safe-area-top), 10px)` to avoid status bar notches and camera cutouts.
- **Minimize Control:** Pull-down grabber pill and minimal down-chevron (`ChevronDown`). Pulling down from the top smoothly collapses the player into the Mini-Player.
- **Context Label:** Centered `PLAYING FROM ALBUM` or `PLAYING FROM ARTIST` uppercase label with subtitle, truncated at `50vw` to guarantee zero collisions with action buttons.
- **Action Shortcuts:**
  - Dynamic Artwork Layout button (`Minimize2`, `Square`, `Maximize2`) opening the mode selector sheet.
  - Output Device picker (`Cast`).
  - Share action (`Share2`) generating universal web links with copied checkmark feedback.

---

## 5. Playback & State Integration Invariants

- **Single Authoritative Playback Service:** Fully wired to the native Media3 ExoPlayer, `AuraPlaybackService`, `QueueManager`, and `StreamResolver`.
- **Mode Switching Isolation:** Toggling between Full, Balanced, and Compact modes:
  - Never interrupts audio playback.
  - Never seeks or restarts the current track.
  - Never alters the playback queue.
  - Never triggers stream re-resolution.
- **Local Persistence:** The selected mode is persisted locally in `aura_settings_preferences_v2` and restored automatically across application restarts.
- **Song Change Stability:** The selected layout mode remains locked when moving between tracks.

