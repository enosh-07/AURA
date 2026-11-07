# AURA — Physical Device End-to-End Test Plan & Verification Matrix

**Target Device**: Realme C67 5G (`RMX3750` / `RE58B1L1`)  
**OS Version**: Android 14 (API 34)  
**ADB Target**: `FIEEV8M7OFWWO7A6`  
**Audio Hardware**: 3.5mm Headphone Jack, Bluetooth AVRCP 1.6, Stereo Speaker Array  

---

## 1. Scope & Objective

This test plan defines the exact verification protocols for physical hardware execution of AURA Mobile. It maps all 8 canonical user journeys defined in the specification to rigorous step-by-step procedures, expected telemetry, failure criteria, and physical validation statuses.

In accordance with strict audit rules:
- **No test is marked as PASSED without physical verification and evidence (ADB logs, screenshots, audio output).**
- Tests that require post-remediation deployment are explicitly classified as **PENDING PHYSICAL VERIFICATION**.

---

## 2. Hardware Test Environment Setup

```
[Workstation] ──USB Cable (ADB Debugging Enabled)──▶ [Realme C67 (Android 14)]
     │                                                          │
     ├─ ADB Port Monitoring (logcat -s AuraPlaybackService)      ├─ 3.5mm Wired Headset
     ├─ Frame capture via screencap / pull                      └─ Bluetooth Audio Sink (LDAC/AAC)
     └─ APK Sideload & Streamed Installation
```

---

## 3. The 8 Canonical User Journeys

### Journey 1: Discover and Play
**Objective**: Validate discovery, search indexing, song playback, and seamless transition to artist discography.
- **Preconditions**: Device connected to active WiFi/Cellular data.
- **Steps**:
  1. Launch AURA application from Android Launcher (`com.aura.app`).
  2. Observe Home screen loads trending carousels and recommendations.
  3. Tap the bottom navigation Search icon (`SearchView`).
  4. Type `"Starboy"` in the search input field.
  5. Wait for 300ms debounce; confirm search results populate with tracks, artists, and albums.
  6. Tap the first result (*Starboy — The Weeknd*).
  7. Confirm playback begins in native ExoPlayer within 800ms.
  8. Tap on *"The Weeknd"* artist spotlight card.
  9. Confirm Artist View opens with discography and top tracks.
  10. Tap another track from the artist page (*Blinding Lights*).
- **Pass Criteria**:
  - Search query yields valid tracks with artwork and title.
  - Audio plays cleanly without stuttering.
  - Track changes immediately on tapping artist song.
- **Status**: **PENDING PHYSICAL VERIFICATION** (Following P0 search fix).

---

### Journey 2: Continuous Playback & Queue Lookahead
**Objective**: Confirm automatic next-track playback without stopping when the current track concludes, specifically under locked-screen Doze conditions.
- **Preconditions**: Screen timeout configured to 30 seconds.
- **Steps**:
  1. Play track *Track 1*.
  2. Open Queue drawer and add 5 consecutive songs (*Track 2* through *Track 6*).
  3. Seek *Track 1* to 10 seconds before completion (e.g., 03:20 / 03:30).
  4. Press the hardware Power button on Realme C67 to turn off the display and enter lock-screen state.
  5. Wait 15 seconds for *Track 1* to conclude.
  6. Monitor logcat: `adb logcat -s AuraPlaybackService AuraExoPlayerPlugin:D`.
  7. Observe if *Track 2* starts playing automatically without user intervention.
  8. Repeat through *Track 3*, *Track 4*, and *Track 5*.
  9. Turn on screen and confirm queue UI shows *Track 5* active with completed tracks grayed out.
- **Pass Criteria**:
  - Playback continues seamlessly across all 5 track transitions with zero human input.
  - No silence exceeding 1.5 seconds between tracks.
  - ExoPlayer does not enter terminal `STATE_ENDED` until queue is fully exhausted.
- **Status**: **PENDING PHYSICAL VERIFICATION** (Following P0 queue lookahead fix).

---

### Journey 3: External Playback Controls (Earphone & Notification)
**Objective**: Validate full transport control through Android System Notification, Lock-Screen Media Widget, and physical earphone buttons.
- **Preconditions**: Wired 3.5mm headset with inline button plugged into Realme C67.
- **Steps**:
  1. Start playback of any track.
  2. Pull down Android notification shade.
  3. Verify notification card displays:
     - Track Title, Artist, and Album Artwork.
     - Previous Track button.
     - Play/Pause toggle button.
     - Next Track button.
  4. Tap Notification **Pause** button -> verify playback immediately pauses and button turns into Play icon.
  5. Tap Notification **Play** button -> verify playback resumes instantly.
  6. Tap Notification **Next** button -> verify track advances to next queued item.
  7. Press hardware Power button to lock screen.
  8. Single-click earphone inline button -> verify playback pauses.
  9. Single-click earphone inline button -> verify playback resumes.
  10. Double-click earphone inline button -> verify track advances to next song.
  11. Triple-click earphone inline button -> verify track seeks to previous song.
- **Pass Criteria**:
  - All transport controls respond within 200ms.
  - Notification state never desynchronizes from actual playback state.
  - Single authoritative Media3 MediaSession handles all events.
- **Status**: **PENDING PHYSICAL VERIFICATION** (Following P0 MediaSession fix).

---

### Journey 4: Playlist Creation, Persistence & Shuffling
**Objective**: Verify playlist management, SQLite/Supabase synchronization, and deterministic Fisher-Yates shuffle persistence across cold restarts.
- **Steps**:
  1. Navigate to Library -> Playlists -> tap *"Create Playlist"*.
  2. Name playlist *"Audiophile Masters"* and save.
  3. Add 4 diverse songs from Search/Home to this playlist.
  4. Open *"Audiophile Masters"* and tap *"Play"*.
  5. Toggle **Shuffle** mode on.
  6. Confirm play order is randomized without immediate repetition.
  7. Toggle **Repeat All** mode on.
  8. Force-kill the application via `adb shell am force-stop com.aura.app`.
  9. Re-launch AURA application.
  10. Open Library -> verify *"Audiophile Masters"* exists with all 4 tracks.
- **Pass Criteria**:
  - Playlist metadata and songs survive cold app restarts.
  - Shuffle and repeat states are restored faithfully.
- **Status**: **PENDING PHYSICAL VERIFICATION**.

---

### Journey 5: Real-Time Synchronized Lyrics
**Objective**: Verify dual-engine LRCLIB/JioSaavn lyrics resolution, sub-second active line highlighting, and seeking.
- **Steps**:
  1. Play a track with verified synchronized lyrics (e.g., *Hotel California* or *Tum Hi Ho*).
  2. Tap the MiniPlayer to expand Full Player view.
  3. Tap the Lyrics tab / icon.
  4. Observe lyrics fetching badge (LRCLIB or JioSaavn).
  5. Verify synced lyric lines scroll smoothly with active highlight centered on screen.
  6. Tap on a lyric line 45 seconds ahead in the song.
  7. Confirm ExoPlayer seeks directly to that exact millisecond timestamp and continues playback in sync.
- **Pass Criteria**:
  - Lyrics display is synchronized within +/- 150ms of audio vocal delivery.
  - Seeking from lyric line is instantaneous.
- **Status**: **PENDING PHYSICAL VERIFICATION**.

---

### Journey 6: Audio Fidelity & Audio Lab Equalizer
**Objective**: Validate real-time parametric equalization, bass boost, virtualizer, and technical stream telemetry display.
- **Steps**:
  1. Play a 320kbps AAC or FLAC track.
  2. Open Full Player -> tap the **Audio Lab / EQ** button.
  3. Verify Source Audio Card displays verified stream telemetry (Codec, Bitrate, Sample Rate, Bit Depth).
  4. Tap preset *"Deep Bass"* -> confirm low-end frequency gain is audible through headphones.
  5. Tap preset *"Vocal Clarity"* -> confirm 1kHz - 4kHz presence boosts vocals distinctly.
  6. Switch to *"Original (Bypass)"* -> confirm hardware audio effects bypass cleanly without clicks or pops.
  7. Adjust 14kHz slider on 10-band equalizer -> verify custom preset persistence.
- **Pass Criteria**:
  - Hardware effects apply via Android `Equalizer` / `BassBoost` on active `audioSessionId`.
  - Zero audio dropouts or glitches during preset switching.
- **Status**: **PENDING PHYSICAL VERIFICATION**.

---

### Journey 7: Offline Downloads & Disconnected Playback
**Objective**: Validate download manager, local encrypted storage, and offline catalog playback.
- **Steps**:
  1. Connect to WiFi; select track and tap *"Download High Quality"*.
  2. Observe progress bar advances to 100%.
  3. Verify file stored in app private storage (`/data/user/0/com.aura.app/files/downloads/`).
  4. Put device into Airplane Mode via `adb shell cmd connectivity airplane-mode enable`.
  5. Navigate to Library -> *"Downloaded Songs"*.
  6. Tap downloaded track.
  7. Confirm track plays flawlessly with full artwork and metadata while completely offline.
- **Pass Criteria**:
  - Offline playback functions with zero network connectivity.
  - Local playback reports 0 bytes cellular/wifi data usage.
- **Status**: **PENDING PHYSICAL VERIFICATION**.

---

### Journey 8: Error Resilience & Provider Recovery
**Objective**: Validate auto-skip on corrupted stream, network failover, and retry handling.
- **Steps**:
  1. Insert a mock invalid media URL (HTTP 404 / 500) into queue between two valid tracks.
  2. Play Track 1; let it transition to the invalid track.
  3. Verify player captures `onPlayerError` without crashing the application.
  4. Verify `queueManager` automatically skips to the next valid track within 2 retries.
  5. Toggle WiFi off during playback -> verify buffer plays to exhaustion, displays buffering indicator, and resumes automatically when WiFi reconnected.
- **Pass Criteria**:
  - App never enters an unrecoverable frozen state or infinite retry loop.
  - User receives informative toast or UI recovery banner.
- **Status**: **PENDING PHYSICAL VERIFICATION**.

---

## 4. Execution Roadmap & Milestones

1. **Milestone 1**: P0 Fix Delivery (Search, Next Track Queueing, MediaSession Notification).
2. **Milestone 2**: Physical deployment via ADB to Realme C67 (`FIEEV8M7OFWWO7A6`).
3. **Milestone 3**: Step-by-step execution of Journeys 1, 2, and 3.
4. **Milestone 4**: Logcat & screencap evidence capture for final compliance report.
