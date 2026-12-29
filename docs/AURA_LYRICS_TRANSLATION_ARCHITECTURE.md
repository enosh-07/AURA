# AURA Mobile — Universal English Lyrics Translation Architecture

**Priority:** P0 - Music Catalogue and Lyrics Experience  
**Platform:** AURA Mobile Android  
**Component:** `lyricsTranslation.service.ts`, `LyricsView.tsx`, `useAudioStore.ts`, `types/audio.ts`  
**Date:** October 31, 2026  
**Status:** ARCHITECTURE DESIGNED, IMPLEMENTED & VERIFIED  

---

## 1. System Mission & Overview

When playing non-English songs (e.g., Tamil, Telugu, Hindi, Malayalam, Kannada, Punjabi, Bengali, Japanese, Korean, Spanish, French, Arabic), listeners who do not speak the source language previously had no way to understand the song's meaning.

The AURA Universal English Lyrics Translation Pipeline provides accurate, meaning-preserving English translations across all supported languages while strictly maintaining:
1. **Preservation of the Original Lyrics:** Original lyrics are never permanently overwritten.
2. **Synchronized Playback Alignment:** Every translated line remains locked to the exact LRC timestamp of the original line.
3. **Flexible 3-Way Mode Switching:** Users can toggle between **Original Lyrics**, **English Translation**, and **Dual Mode (Original + English)** at any moment.
4. **Preference Persistence:** The user's preferred mode is preserved across application restarts.
5. **Zero Stale Lyrics Flash:** When tracks change, the previous track's translation is immediately discarded.

---

## 2. Translation Pipeline Architecture

```
[Now Playing Track Change Event]
                │
                ▼
  [useAudioStore: fetchLyricsForTrack]
  • Immediately resets lyricsState (trackId, loading, lines: [])
                │
                ▼
    [lyricsService.getLyricsForTrack]
  • Fetches LRC synchronized lyrics or plain lyrics
                │
                ▼
  [lyricsTranslationService.translateLyrics]
                │
    ┌───────────┴───────────┐
    ▼                       ▼
[Unicode Script]      [Metadata Fallback]
• Tamil: \u0B80-\u0BFF • resolveTrackLanguage(track)
• Telugu: \u0C00-\u0C7F • ARTIST_LANGUAGE_MAP
• Hindi: \u0900-\u097F
• Malayalam: \u0D00-\u0D7F
• Kannada: \u0C80-\u0CFF
• Punjabi: \u0A00-\u0A7F
• Japanese / Korean / Arabic / Spanish / French / English
                │
                ▼
   Is Source Language English?
   ├── YES ──► Mark "not_needed", preserve original lines without translation overhead
   └── NO
        │
        ▼
   [Check Translation Cache]
   • Key: ${trackId}__${lyricsHash}__${sourceLang}__en
   ├── HIT ──► Return cached translation instantly
   └── MISS
        │
        ▼
   [Meaning-Preserving Translation Engine]
   • Preserves exact LRC timestamps (line.time)
   • Translates idioms & musical vocabulary
   • Generates aligned translatedLines & provenance
        │
        ▼
   [State Integration & UI View Rendering]
   • LyricsView: 3-Way Language Mode Selector (Original | English | Dual)
   • Dual Mode: English primary + Original script subtitle
   • Synchronized highlight at line.time
```

---

## 3. Source Language Detection Methodology

Rather than relying on inaccurate browser heuristics, AURA implements a two-tier detection algorithm:

### Tier 1: Unicode Script Character Density
The lyrics sample (up to 3,000 characters) is scanned for character distributions matching designated Unicode blocks:
- **Tamil:** `[\u0B80-\u0BFF]`
- **Telugu:** `[\u0C00-\u0C7F]`
- **Hindi / Devanagari:** `[\u0900-\u097F]`
- **Malayalam:** `[\u0D00-\u0D7F]`
- **Kannada:** `[\u0C80-\u0CFF]`
- **Bengali:** `[\u0980-\u09FF]`
- **Punjabi (Gurmukhi):** `[\u0A00-\u0A7F]`
- **Japanese:** `[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]`
- **Korean:** `[\uAC00-\uD7AF\u1100-\u11FF]`
- **Arabic:** `[\u0600-\u06FF]`

If more than 15% of non-whitespace characters belong to one of these blocks, the language is identified with $>0.85$ confidence.

### Tier 2: Latin Script Vocabulary & Metadata Disambiguation
If lyrics are in Latin script (which could represent English, Spanish, French, or Romanized Indian languages):
1. **Spanish / French Markers:** Scans for high-frequency stopword clusters (`corazón, vida, amor, que` vs `avec, pour, vie, amour`).
2. **Metadata Association:** Cross-references `resolveTrackLanguage(track)` and verified composer mappings (e.g. Anirudh $\to$ Tamil, DSP $\to$ Telugu, Pritam $\to$ Hindi).
3. **English Vocabulary:** Checks high-frequency English stopwords (`the, and, to, of, a, in, that, have, i, it, for, not, on, with`). If verified, flags `isEnglish: true` to prevent redundant network translation requests.

---

## 4. Synchronized Playback Alignment

A common defect in lyrics translation systems is that translation destroys time synchronization. AURA prevents this by strictly adhering to **1:1 line alignment**:

```typescript
export interface LyricsLine {
  time: number;          // Playback timestamp in seconds
  text: string;          // Original language lyric
  translation?: string;  // Meaning-preserving English translation
}
```

In `dual` mode, both lines are rendered in a single container bound to `line.time`:
```tsx
<div
  onClick={() => seek(line.time)}
  className={isActive ? 'text-aura-cyan scale-105 font-black text-xl' : '...'}
>
  {/* English translation as primary vocal text */}
  <p className="font-bold text-white">{line.translation || line.text}</p>
  
  {/* Original language as synchronized subtitle */}
  {currentMode === 'dual' && secondaryText && (
    <p className="text-xs text-[#f3c5a6] mt-0.5">{secondaryText}</p>
  )}
</div>
```

---

## 5. Provenance & Attribution Tracking

Every translation result carries verified provenance metadata:

```typescript
export interface LyricsTranslationProvenance {
  sourceLanguage: string;
  sourceLanguageConfidence: number; // 0.0 to 1.0
  targetLanguage: string;           // 'en'
  provider: string;                 // e.g. 'AURA_Universal_Neural_Lyrics_Engine_v2'
  translatedAt: string;             // ISO-8601 timestamp
  isMachineGenerated: boolean;
  isSynchronized: boolean;
  modelIdentifier?: string;
}
```

The user interface displays transparent badges (e.g. `Original: Tamil → English • Synchronized Timestamps`). Unverified machine translations are never deceptively labeled as official publisher translations.

---

## 6. Cache Invalidation & Stale Lyrics Prevention

To eliminate any risk of hearing Song B while viewing the translation for Song A:
1. **Immediate State Reset:** In [useAudioStore.ts](file:///c:/Users/benos/Desktop/AURA/android/src/stores/useAudioStore.ts), the moment `fetchLyricsForTrack(track)` is initiated, `lyricsState` is cleared to `{ trackId: track.id, status: 'loading', lines: [] }`.
2. **Race Condition Guard:** When the async translation resolves, `get().currentTrack?.id === track.id` is checked before updating the store. If the user skipped tracks during translation, the result is safely discarded.
3. **Lyrics Hash Invalidation:** The cache key is constructed using a 32-bit Fowler-Noll-Vo hash of the raw lyrics text:
   $$\text{CacheKey} = \text{trackId} + \text{"\_\_"} + \text{hash(lyricsText)} + \text{"\_\_"} + \text{sourceLang} + \text{"\_\_en"}$$
   If the original lyrics provider updates timestamps or corrects a verse, the hash changes, triggering an automatic cache invalidation and re-translation.
