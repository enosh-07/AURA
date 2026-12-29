# AURA Mobile — Master Premium Design System Specification

**Document Type:** Design System Architecture & Implementation Guide  
**Platform:** AURA Mobile (Android 14+, React 18, TypeScript, Tailwind CSS, Vanilla CSS)  
**Date:** October 31, 2026  
**Status:** Approved & Active Implementation  

---

## 1. Visual Identity & Philosophical Pillars

The AURA Mobile Premium Design System is built upon four foundational design principles:

1. **Restraint & Editorial Sophistication:**
   - Deep graphite canvas surfaces (`#07080a`, `#0c0d12`, `#121319`, `#181a22`) providing infinite depth and OLED power efficiency.
   - Restrained electric violet accents (`#8b5cf6`, `#7c3aed`) that guide eye focus without visual fatigue.
   - Subtle aqua/cyan highlights (`#06b6d4`, `#22d3ee`) for playing states, streaming telemetry, and active discovery.
   - Elimination of gimmicky, oversized gradients or blinding glassmorphism.

2. **Zero-Regression Additive Component Architecture:**
   - Every design element is modular, reusable, and built around existing data contracts.
   - Zero modifications to playback engines, audio codecs, or data synchronization channels.

3. **Motion with Intent (Target: 60 FPS):**
   - Micro-interactions on active tap (`scale(0.975)`), subtle crossfades on track changes, and animated equalizer bars.
   - Full respect for Android system-level `prefers-reduced-motion` settings.

4. **Information Hierarchy & Large Media Presence:**
   - Large, crisp album artwork with dynamic ambient lighting.
   - Clear typography scales ('Outfit' & 'Inter') prioritizing track titles, verified artist badges, and duration telemetry.

---

## 2. Color Tokens & CSS Variables

```css
:root {
  /* Core Deep Graphite Canvas */
  --aura-graphite-950: #07080a; /* Background base */
  --aura-graphite-900: #0c0d12; /* Surface level 1 */
  --aura-graphite-850: #121319; /* Surface level 2 / Cards */
  --aura-graphite-800: #181a22; /* Elevated / Dropdowns */
  --aura-graphite-750: #1e202b; /* Modals / Sheets */

  /* Electric Violet Accents */
  --aura-violet-500: #8b5cf6;
  --aura-violet-600: #7c3aed;
  --aura-violet-glow: rgba(139, 92, 246, 0.25);
  --aura-violet-glow-subtle: rgba(139, 92, 246, 0.12);

  /* Subtle Aqua Highlights */
  --aura-cyan-400: #22d3ee;
  --aura-cyan-500: #06b6d4;
  --aura-cyan-glow: rgba(6, 182, 212, 0.25);

  /* Borders & Separation */
  --aura-border-glass: rgba(255, 255, 255, 0.07);
  --aura-border-glass-hover: rgba(255, 255, 255, 0.14);
  --aura-border-accent: rgba(139, 92, 246, 0.40);

  /* Shadows */
  --aura-shadow-card: 0 12px 30px -10px rgba(0, 0, 0, 0.65);
  --aura-shadow-elevated: 0 20px 45px -12px rgba(0, 0, 0, 0.85);
  --aura-shadow-glow: 0 0 25px -4px rgba(139, 92, 246, 0.35);
}
```

---

## 3. Shared Reusable Component Catalog

All components are located in [`android/src/components/design-system/`](file:///c:/Users/benos/Desktop/AURA/android/src/components/design-system/):

| Component | Export File | Props & Variants | Use Case |
| :--- | :--- | :--- | :--- |
| **`PremiumCard`** | [`PremiumCard.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/design-system/PremiumCard.tsx) | `variant`: `default`, `elevated`, `glass`, `highlight`<br>`badge`: optional text with violet/cyan/amber theme | Shelf items, album covers, playlist cards, stats panels |
| **`PremiumButton`** | [`PremiumButton.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/design-system/PremiumButton.tsx) | `variant`: `primary`, `secondary`, `accent`, `glass`, `ghost`<br>`size`: `sm`, `md`, `lg`, `icon` | Primary calls to action, filter pills, playback triggers |
| **`SectionHeader`** | [`SectionHeader.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/design-system/SectionHeader.tsx) | `title`, `subtitle`, `badge`, `onSeeAll`, `seeAllLabel` | Shelf titles, category divisions, search groupings |
| **`EditorialHero`** | [`EditorialHero.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/design-system/EditorialHero.tsx) | `track`, `eyebrow`, `curatorNote`, `onPlay`, `onOpenDetails` | Featured Home banner, Daily Mix showcase |
| **`TrackRowPremium`** | [`TrackRowPremium.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/design-system/TrackRowPremium.tsx) | `track`, `index`, `isCurrentTrack`, `isPlaying`, `isFavorite`, `onPlay` | Track lists across Home, Search, Album, Playlist, Artist |
| **`LoadingSkeleton`** | [`LoadingSkeleton.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/design-system/LoadingSkeleton.tsx) | `CardSkeleton`, `RowSkeleton`, `HeroSkeleton`, `DiscographyGridSkeleton` | Shimmer loading states preserving layout geometry |
| **`EmptyState`** | [`EmptyState.tsx`](file:///c:/Users/benos/Desktop/AURA/android/src/components/design-system/EmptyState.tsx) | `icon`, `title`, `description`, `actionLabel`, `onAction` | Empty library, no search results, offline fallback |

---

## 4. Accessibility & Performance Guidelines

1. **Touch Targets:** Minimum 44x44 dp on all clickable icons and playback triggers.
2. **Reduced Motion:** Automatic disabling of background drift and skeleton shimmer when `prefers-reduced-motion` is active.
3. **Contrast:** Minimum 4.5:1 text-to-background contrast ratio on all primary and secondary typography.
