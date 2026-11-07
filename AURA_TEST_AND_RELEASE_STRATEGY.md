# AURA MOBILE — TEST AND RELEASE STRATEGY

**Document Reference:** `AURA_TEST_AND_RELEASE_STRATEGY.md`  
**Classification:** Quality Assurance & Release Engineering Standard  
**Frameworks:** Vitest 5.0.5, TypeScript 5.7, Android Gradle Build Pipeline, ADB Device Bridge  
**Target Hardware:** Realme C67 (`RMX3750` / `RMX3890`), Android 14 (API 34)  

---

## 1. QUALITY ASSURANCE PHILOSOPHY

AURA enforces strict quality verification: **Unit tests passing on a developer laptop do NOT constitute proof that real audio streaming functions on a physical mobile device.** Release qualification requires a multi-layered verification pyramid combining isolated automated tests, integration pipelines, and physical hardware validation.

```
+----------------------------------------------------------------------------------------------------+
|                                    TESTING PYRAMID                                                 |
|                                                                                                    |
|                             [ PHYSICAL DEVICE VALIDATION ]                                         |
|                             Realme C67 / Android 14 Hardware                                       |
|                                                                                                    |
|                       [ NATIVE ANDROID INTEGRATION TESTS ]                                         |
|                       Media3 ExoPlayer / AudioEffectsManager / SQLite                              |
|                                                                                                    |
|                 [ SERVICE INTEGRATION & COMPONENT SUITES ]                                         |
|                 QueueManager / StreamResolver / LyricsPipeline / RecEngine                         |
|                                                                                                    |
|           [ AUTOMATED UNIT TESTS & STATE MACHINE VALIDATION ]                                      |
|           Vitest (25 Test Suites, 296 Unit Tests, Isolated Mocks)                                  |
+----------------------------------------------------------------------------------------------------+
```

---

## 2. THE 14 MANDATORY TEST CATEGORIES

| Test Category | Primary Test Suite Files | Coverage Scope | Pass Criteria |
|---|---|---|---|
| **1. Unit Tests** | `tests/apiClient.test.ts`, `tests/themeService.test.ts` | Individual functions, data transformers, URL builders. | 100% assertions green; zero uncaught promises. |
| **2. Integration Tests** | `tests/bulkFeatureValidation.test.ts` | Inter-service coordination across UI and store layers. | State changes accurately propagate across stores. |
| **3. API Contract Tests** | `tests/securityRemediation.test.ts` | Payload schemas, HTTP headers, status code fidelity. | Request/response conform to `AURA_API_CONTRACTS.md`. |
| **4. Database Migration Tests**| `tests/homeDataAndHistory.test.ts` | SQLite table creation, column alters, data preservation. | Zero data loss across schema version bumps. |
| **5. Playback State Machine** | `tests/playbackProgressionAndStability.test.ts` | Transition locks, monotonic transaction tokens, FSM states.| No stale playback overwrites during fast clicks. |
| **6. Provider Adapters** | `tests/streamResolver.test.ts` | JioSaavn DES decryptor, Apple metadata sanitizers. | Decrypted 320k/160k URLs valid; previews detected. |
| **7. Stream Resolution** | `tests/streamResolver.test.ts` | Cross-resolution of Apple previews to full streams. | Zero 30-second previews assigned to primary audio. |
| **8. Audio Quality Tests** | `tests/audioQualityAndEqualizerPipeline.test.ts` | Telemetry extraction, genuine codec verification, EQ gains. | Accurate codec badges; bit-perfect bypass verified. |
| **9. Search & Catalogue** | `tests/artistDiscographyRecovery.test.ts` | Unified search, multi-page discography pagination (>100 songs).| Deep pagination succeeds; zero empty UI drops. |
| **10. Synchronisation Tests** | `tests/twelveFeaturesCoordination.test.ts` | Durable mutation queue, offline-to-online reconciliation. | Pending likes flush idempotently upon reconnection. |
| **11. Recommendation Tests** | `tests/personalizedRecommendationEngineV2.test.ts` | Two-stage candidate generation, scoring, repetition penalty. | Shelves assembled with diversity caps enforced. |
| **12. Lyrics & Translation** | `tests/lyricsPipeline.test.ts`, `tests/lyricsTranslation.test.ts` | LRC parsing, line sync, multi-language translation. | Timestamps align; translation fallback stable. |
| **13. Physical Device Tests** | `AURA_PHYSICAL_DEVICE_TEST_PLAN.md` | Background playback, lock-screen controls, earphone clicks. | Verified on real device via ADB Logcat. |
| **14. Regression Tests** | `tests/infiniteSongRadio.test.ts`, `tests/queueManager.test.ts` | Historical bug regression validation. | All previously reported defects remain closed. |

---

## 3. PHYSICAL DEVICE VALIDATION WORKFLOW

When testing on physical Android hardware (Realme C67):
1. **Device Connection:** Connect phone via USB with USB Debugging enabled.
2. **ADB Verification:** Execute `adb devices -l` to verify authorization.
3. **Automated Deployment:** Run `npm --prefix android run mobile:sync && npm --prefix android run mobile:apk:debug`.
4. **Logcat Monitoring:** Filter logs using structured tag prefix:  
   `adb logcat -v time AuraPlaybackService:I AuraExoPlayerPlugin:I AuraEmbeddedServer:I *:S`
5. **Validation Matrix:**
   - [ ] Play full track -> Verify continuous playback past 35s, 60s, 180s.
   - [ ] Lock screen -> Verify playback continues with screen turned off.
   - [ ] Earphone disconnect -> Verify playback pauses instantly.
   - [ ] Pull down notification shade -> Verify Prev, Play/Pause, Next controls function.

---

## 4. RELEASE QUALIFICATION CRITERIA

Before any production APK is marked release-ready:
1. **100% Vitest Pass Rate:** All 25 test files must pass with zero skips or failures.
2. **Zero TypeScript Errors:** `npm --prefix android run mobile:test` must report zero compilation errors.
3. **No Masquerading Previews:** 100% of tested catalog queries must resolve to full-length audio masters.
4. **Hardware Validation:** Completed physical device test sign-off signed by QA Lead.
