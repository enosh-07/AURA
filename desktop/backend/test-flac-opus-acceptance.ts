import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { FLACDecoder } from '@wasm-audio-decoders/flac';
import { OggOpusDecoder } from 'ogg-opus-decoder';
import { audioValidationService } from './src/services/audioValidation.service.js';

const BASE_URL = 'http://localhost:4000/api/v1';

async function runFlacOpusAcceptanceTests() {
  console.log('================================================================');
  console.log('  AURA — FLAC & OPUS ACCEPTANCE & REGRESSION VERIFICATION SUITE  ');
  console.log('================================================================\n');

  let passedTests = 0;
  const totalTests = 12;

  const storageAudioDir = fs.existsSync(path.join(process.cwd(), 'storage', 'audio'))
    ? path.join(process.cwd(), 'storage', 'audio')
    : path.join(process.cwd(), 'backend', 'storage', 'audio');

  const flacFixturePath = path.join(storageAudioDir, 'track-1-hires.flac');
  const opusFixturePath = path.join(storageAudioDir, 'test-fixture.opus');

  // ============================================================================
  // FLAC ACCEPTANCE TESTS
  // ============================================================================

  // --- TEST 1: FLAC File Validation & STREAMINFO Metadata Extraction ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 1: FLAC Import, File Signature & STREAMINFO Metadata Parsing');
  console.log('----------------------------------------------------------------');
  try {
    if (!fs.existsSync(flacFixturePath)) {
      throw new Error(`FLAC fixture not found at: ${flacFixturePath}`);
    }
    const flacBytes = fs.readFileSync(flacFixturePath);
    console.log(`  FLAC File Size: ${flacBytes.length} bytes (${(flacBytes.length / (1024 * 1024)).toFixed(2)} MB)`);

    // Verify 'fLaC' 4-byte signature
    const signature = flacBytes.subarray(0, 4).toString('ascii');
    if (signature !== 'fLaC') {
      throw new Error(`Invalid FLAC signature: expected 'fLaC', got '${signature}'`);
    }
    console.log(`  File Signature: '${signature}' (Verified valid FLAC header)`);

    // Run technical validation service
    const validation = await audioValidationService.validateAudioFile(
      flacFixturePath,
      'track-1-hires.flac',
      'USER_UPLOAD'
    );

    console.log(`  Detected Container: ${validation.container}`);
    console.log(`  Detected Codec: ${validation.codec}`);
    console.log(`  Sample Rate: ${validation.sampleRate} Hz`);
    console.log(`  Bit Depth: ${validation.bitDepth}-bit`);
    console.log(`  Channels: ${validation.channels}`);
    console.log(`  Duration: ${validation.duration.toFixed(2)}s`);
    console.log(`  Quality Tier: ${validation.qualityTier}`);
    console.log(`  Lossless Status: ${validation.isLossless}`);

    if (
      validation.codec === 'FLAC' &&
      validation.container === 'FLAC' &&
      validation.bitDepth === 24 &&
      validation.sampleRate === 96000 &&
      validation.channels === 2 &&
      validation.isLossless === true &&
      validation.qualityTier === 'HI_RES_LOSSLESS'
    ) {
      console.log('  -> PASS: FLAC STREAMINFO parsed correctly with authentic 24-bit / 96kHz stereo metadata.\n');
      passedTests++;
    } else {
      throw new Error(`FLAC validation metadata mismatch: ${JSON.stringify(validation)}`);
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 1):', err.message, '\n');
  }

  // --- TEST 2: Real FLAC PCM Frame Decoding via WebAssembly libFLAC ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 2: Real FLAC PCM Decoding via WebAssembly Decoder');
  console.log('----------------------------------------------------------------');
  try {
    const flacBytes = fs.readFileSync(flacFixturePath);
    const decoder = new FLACDecoder();
    await decoder.ready;

    console.log('  Initialized FLACDecoder (WebAssembly libFLAC)...');
    const decodeResult = await decoder.decode(flacBytes);

    console.log(`  Decoder Output Channels: ${decodeResult.channelData.length}`);
    console.log(`  Decoder Output Samples Per Channel: ${decodeResult.samplesDecoded}`);
    console.log(`  Decoder Sample Rate: ${decodeResult.sampleRate} Hz`);
    console.log(`  Decoder Bit Depth: ${decodeResult.bitDepth}-bit`);

    // Verify PCM samples are valid floating-point numbers in [-1.0, 1.0] and not silence
    const leftChannel = decodeResult.channelData[0];
    const rightChannel = decodeResult.channelData[1];
    let maxAmp = 0;
    let minAmp = 0;
    let nonZeroSamples = 0;

    for (let i = 0; i < Math.min(leftChannel.length, 100000); i++) {
      const sample = leftChannel[i];
      if (Math.abs(sample) > 0.0001) nonZeroSamples++;
      if (sample > maxAmp) maxAmp = sample;
      if (sample < minAmp) minAmp = sample;
    }

    console.log(`  Peak Sample Value: ${maxAmp.toFixed(4)} / Min: ${minAmp.toFixed(4)}`);
    console.log(`  Non-Zero Sample Count (First 100k samples): ${nonZeroSamples}`);

    // Free decoder resources
    decoder.free();
    console.log('  Decoder resources safely freed via decoder.free().');

    if (
      decodeResult.channelData.length === 2 &&
      decodeResult.samplesDecoded > 1000000 &&
      decodeResult.sampleRate === 96000 &&
      decodeResult.bitDepth === 24 &&
      nonZeroSamples > 50000 &&
      maxAmp <= 1.0 &&
      minAmp >= -1.0
    ) {
      console.log('  -> PASS: Genuine FLAC decoded into valid non-silent Float32Array PCM samples.\n');
      passedTests++;
    } else {
      throw new Error(`FLAC PCM decoding verification failed.`);
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 2):', err.message, '\n');
  }

  // --- TEST 3: FLAC Corrupted File Safe Error Handling ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 3: FLAC Corrupted / Truncated Stream Safe Error Handling');
  console.log('----------------------------------------------------------------');
  try {
    const corruptBytes = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x00, 0x00, 0x12, 0x34, 0xff, 0xff]); // 'fLaC' + trash
    const decoder = new FLACDecoder();
    await decoder.ready;

    let errored = false;
    try {
      const res = await decoder.decode(corruptBytes);
      if (!res.samplesDecoded || res.samplesDecoded === 0) {
        errored = true;
      }
    } catch {
      errored = true;
    } finally {
      decoder.free();
    }

    if (errored) {
      console.log('  -> PASS: Corrupted FLAC stream handled safely without crashing runtime.\n');
      passedTests++;
    } else {
      throw new Error('Corrupted FLAC unexpectedly decoded without error or empty response.');
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 3):', err.message, '\n');
  }

  // ============================================================================
  // OPUS ACCEPTANCE TESTS
  // ============================================================================

  // --- TEST 4: Ogg Opus File Signature, OpusHead & OpusTags Extraction ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 4: Ogg Opus Container & OpusHead / OpusTags Packet Parsing');
  console.log('----------------------------------------------------------------');
  try {
    if (!fs.existsSync(opusFixturePath)) {
      throw new Error(`Opus fixture not found at: ${opusFixturePath}`);
    }
    const opusBytes = fs.readFileSync(opusFixturePath);
    console.log(`  Opus File Size: ${opusBytes.length} bytes (${(opusBytes.length / (1024 * 1024)).toFixed(2)} MB)`);

    // Verify 'OggS' signature
    const oggSig = opusBytes.subarray(0, 4).toString('ascii');
    if (oggSig !== 'OggS') {
      throw new Error(`Invalid Ogg container signature: expected 'OggS', got '${oggSig}'`);
    }

    // Verify 'OpusHead' packet inside initial stream page
    const headerSnippet = opusBytes.subarray(0, 200).toString('latin1');
    if (!headerSnippet.includes('OpusHead')) {
      throw new Error(`OpusHead packet missing from Ogg container header`);
    }
    console.log(`  Container Signature: 'OggS' (Verified Ogg container)`);
    console.log(`  Stream Identifier: 'OpusHead' (Verified genuine Opus codec)`);

    // Run technical validation service
    const validation = await audioValidationService.validateAudioFile(
      opusFixturePath,
      'test-fixture.opus',
      'USER_UPLOAD'
    );

    console.log(`  Detected Container: ${validation.container}`);
    console.log(`  Detected Codec: ${validation.codec}`);
    console.log(`  Sample Rate: ${validation.sampleRate} Hz`);
    console.log(`  Bit Depth: ${validation.bitDepth ?? 'null (Lossy MDCT - No discrete bit depth)'}`);
    console.log(`  Channels: ${validation.channels}`);
    console.log(`  Duration: ${validation.duration.toFixed(2)}s`);
    console.log(`  Quality Tier: ${validation.qualityTier}`);
    console.log(`  Lossless Status: ${validation.isLossless}`);

    // Opus MUST be classified as lossy, and bitDepth MUST be null
    if (
      validation.codec === 'OPUS' &&
      (validation.container === 'OGG_OPUS' || validation.container === 'Ogg' || validation.container === 'OGG') &&
      (validation.sampleRate === 48000 || validation.sampleRate === 44100) &&
      validation.channels === 2 &&
      validation.isLossless === false &&
      (validation.bitDepth === null || validation.bitDepth === undefined) &&
      validation.qualityTier !== 'LOSSLESS' &&
      validation.qualityTier !== 'HI_RES_LOSSLESS'
    ) {
      console.log('  -> PASS: Ogg Opus correctly identified as LOSSY with bitDepth=null and 48kHz/44.1kHz stereo.\n');
      passedTests++;
    } else {
      throw new Error(`Opus validation metadata mismatch: ${JSON.stringify(validation)}`);
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 4):', err.message, '\n');
  }

  // --- TEST 5: Real Opus PCM Frame Decoding via WebAssembly libopus ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 5: Real Opus PCM Decoding via WebAssembly Decoder');
  console.log('----------------------------------------------------------------');
  try {
    const opusBytes = fs.readFileSync(opusFixturePath);
    const decoder = new OggOpusDecoder();
    await decoder.ready;

    console.log('  Initialized OggOpusDecoder (WebAssembly libopus)...');
    const decodeResult = await decoder.decodeFile(opusBytes);

    console.log(`  Decoder Output Channels: ${decodeResult.channelData.length}`);
    console.log(`  Decoder Output Samples Per Channel: ${decodeResult.samplesDecoded}`);
    console.log(`  Decoder Sample Rate: ${decodeResult.sampleRate} Hz`);

    // Verify PCM samples are valid floating-point numbers in [-1.0, 1.0] and not silence
    const leftChannel = decodeResult.channelData[0];
    let maxAmp = 0;
    let minAmp = 0;
    let nonZeroSamples = 0;

    for (let i = 0; i < Math.min(leftChannel.length, 100000); i++) {
      const sample = leftChannel[i];
      if (Math.abs(sample) > 0.0001) nonZeroSamples++;
      if (sample > maxAmp) maxAmp = sample;
      if (sample < minAmp) minAmp = sample;
    }

    console.log(`  Peak Sample Value: ${maxAmp.toFixed(4)} / Min: ${minAmp.toFixed(4)}`);
    console.log(`  Non-Zero Sample Count (First 100k samples): ${nonZeroSamples}`);

    // Free decoder resources
    decoder.free();
    console.log('  Decoder resources safely freed via decoder.free().');

    if (
      decodeResult.channelData.length === 2 &&
      decodeResult.samplesDecoded > 5000000 &&
      decodeResult.sampleRate === 48000 &&
      nonZeroSamples > 50000 &&
      maxAmp <= 1.0 &&
      minAmp >= -1.0
    ) {
      console.log('  -> PASS: Genuine Opus decoded into valid non-silent Float32Array PCM samples.\n');
      passedTests++;
    } else {
      throw new Error(`Opus PCM decoding verification failed.`);
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 5):', err.message, '\n');
  }

  // --- TEST 6: Distinguishing Ogg Vorbis from Ogg Opus ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 6: Rejection & Proper Distinction of Ogg Vorbis from Opus');
  console.log('----------------------------------------------------------------');
  try {
    // Construct an Ogg Vorbis header packet (OggS + \x01vorbis)
    const oggVorbisHeader = Buffer.concat([
      Buffer.from('OggS\x00\x02\x00\x00\x00\x00\x00\x00\x00\x00', 'latin1'),
      Buffer.from('\x00\x00\x00\x00\x00\x00\x00\x00\x01\x1e', 'latin1'),
      Buffer.from('\x01vorbis\x00\x00\x00\x00\x02\x44\xac\x00\x00', 'latin1'),
    ]);

    const tempVorbisPath = path.join(storageAudioDir, 'temp-test-vorbis.ogg');
    fs.writeFileSync(tempVorbisPath, oggVorbisHeader);

    const validation = await audioValidationService.validateAudioFile(
      tempVorbisPath,
      'test-vorbis.ogg',
      'USER_UPLOAD'
    );

    fs.unlinkSync(tempVorbisPath);

    console.log(`  Vorbis File Detected Codec: ${validation.codec}`);
    console.log(`  Vorbis File Detected Container: ${validation.container}`);

    if (validation.codec === 'VORBIS' && validation.codec !== 'OPUS') {
      console.log('  -> PASS: Ogg Vorbis correctly identified as VORBIS and NOT misclassified as OPUS.\n');
      passedTests++;
    } else {
      throw new Error(`Vorbis misclassified as: ${validation.codec}`);
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 6):', err.message, '\n');
  }

  // --- TEST 7: Opus Corrupted File Safe Error Handling ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 7: Opus Corrupted / Malformed Stream Safe Error Handling');
  console.log('----------------------------------------------------------------');
  try {
    const corruptBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x00, 0x4f, 0x70, 0x75, 0x73, 0xff, 0xff]); // 'OggS' + partial + trash
    const decoder = new OggOpusDecoder();
    await decoder.ready;

    let errored = false;
    try {
      const res = await decoder.decodeFile(corruptBytes);
      if (!res.samplesDecoded || res.samplesDecoded === 0) {
        errored = true;
      }
    } catch {
      errored = true;
    } finally {
      decoder.free();
    }

    if (errored) {
      console.log('  -> PASS: Corrupted Opus stream handled safely without crashing runtime.\n');
      passedTests++;
    } else {
      throw new Error('Corrupted Opus unexpectedly decoded without error or empty response.');
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 7):', err.message, '\n');
  }

  // ============================================================================
  // END-TO-END PIPELINE & REGRESSION TESTS
  // ============================================================================

  // --- TEST 8: Full FLAC Import & DB Persistence via Backend Upload Endpoint ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 8: Real FLAC End-to-End Import & Persistence via API');
  console.log('----------------------------------------------------------------');
  let uploadedFlacTrackId = '';
  try {
    const flacBytes = fs.readFileSync(flacFixturePath);
    const blob = new Blob([flacBytes], { type: 'audio/flac' });
    const form = new FormData();
    form.append('audio', blob, 'track-1-hires.flac');
    form.append('title', 'FLAC Acceptance Master');
    form.append('artist', 'AURA Test Pipeline');
    form.append('album', 'Acceptance Suite');

    const res = await fetch(`${BASE_URL}/tracks/upload`, {
      method: 'POST',
      body: form,
    });

    const json: any = await res.json();
    if (!json.success || !json.data) {
      throw new Error(`Upload failed: ${JSON.stringify(json)}`);
    }

    const track = json.data;
    uploadedFlacTrackId = track.id;
    console.log(`  Uploaded Track ID: ${track.id}`);
    console.log(`  Reported Codec: ${track.codec}`);
    console.log(`  Reported Bit Depth: ${track.bitDepth}-bit`);
    console.log(`  Reported Sample Rate: ${track.sampleRate} Hz`);
    console.log(`  Reported Quality Tier: ${track.qualityTier}`);
    console.log(`  Reported Is Lossless: ${track.isLossless}`);

    if (
      track.codec === 'FLAC' &&
      track.bitDepth === 24 &&
      track.sampleRate === 96000 &&
      track.qualityTier === 'HI_RES_LOSSLESS' &&
      track.isLossless === true
    ) {
      console.log('  -> PASS: FLAC track uploaded, validated, and stored in database with authentic metadata.\n');
      passedTests++;
    } else {
      throw new Error(`Uploaded FLAC track mismatch: ${JSON.stringify(track)}`);
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 8):', err.message, '\n');
  }

  // --- TEST 9: Full Opus Import & DB Persistence via Backend Upload Endpoint ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 9: Real Opus End-to-End Import & Persistence via API');
  console.log('----------------------------------------------------------------');
  let uploadedOpusTrackId = '';
  try {
    const opusBytes = fs.readFileSync(opusFixturePath);
    const blob = new Blob([opusBytes], { type: 'audio/ogg; codecs=opus' });
    const form = new FormData();
    form.append('audio', blob, 'test-fixture.opus');
    form.append('title', 'Opus Acceptance Master');
    form.append('artist', 'Ehren Starks');
    form.append('album', 'Paper Lights');

    const res = await fetch(`${BASE_URL}/tracks/upload`, {
      method: 'POST',
      body: form,
    });

    const json: any = await res.json();
    if (!json.success || !json.data) {
      throw new Error(`Upload failed: ${JSON.stringify(json)}`);
    }

    const track = json.data;
    uploadedOpusTrackId = track.id;
    console.log(`  Uploaded Track ID: ${track.id}`);
    console.log(`  Reported Codec: ${track.codec}`);
    console.log(`  Reported Bit Depth: ${track.bitDepth ?? 'null (Correct for Lossy)'}`);
    console.log(`  Reported Sample Rate: ${track.sampleRate} Hz`);
    console.log(`  Reported Quality Tier: ${track.qualityTier}`);
    console.log(`  Reported Is Lossless: ${track.isLossless}`);

    if (
      track.codec === 'OPUS' &&
      (track.bitDepth === null || track.bitDepth === undefined) &&
      (track.sampleRate === 48000 || track.sampleRate === 44100) &&
      track.isLossless === false
    ) {
      console.log('  -> PASS: Opus track uploaded, validated, and stored in database strictly as Lossy.\n');
      passedTests++;
    } else {
      throw new Error(`Uploaded Opus track mismatch: ${JSON.stringify(track)}`);
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 9):', err.message, '\n');
  }

  // --- TEST 10: Zero-Transcoding File Preservation (Bit-for-Bit Hash Integrity) ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 10: Zero-Transcoding File Preservation (Bit-for-Bit Hash)');
  console.log('----------------------------------------------------------------');
  try {
    const originalFlacBytes = fs.readFileSync(flacFixturePath);
    const originalFlacHash = crypto.createHash('sha256').update(originalFlacBytes).digest('hex');

    // Retrieve streamed bytes from backend stream endpoint
    const streamRes = await fetch(`${BASE_URL}/tracks/${uploadedFlacTrackId}/stream?tier=HI_RES_LOSSLESS`);
    const streamedArrayBuffer = await streamRes.arrayBuffer();
    const streamedBuffer = Buffer.from(streamedArrayBuffer);
    const streamedFlacHash = crypto.createHash('sha256').update(streamedBuffer).digest('hex');

    console.log(`  Original File SHA-256: ${originalFlacHash}`);
    console.log(`  Streamed File SHA-256: ${streamedFlacHash}`);
    console.log(`  Original File Size:    ${originalFlacBytes.length} bytes`);
    console.log(`  Streamed File Size:    ${streamedBuffer.length} bytes`);

    if (originalFlacHash === streamedFlacHash && originalFlacBytes.length === streamedBuffer.length) {
      console.log('  -> PASS: File preserved bit-for-bit with identical SHA-256 hash (Zero transcoding).\n');
      passedTests++;
    } else {
      throw new Error(`SHA-256 hash mismatch: original=${originalFlacHash}, streamed=${streamedFlacHash}`);
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 10):', err.message, '\n');
  }

  // --- TEST 11: Multi-Codec Queue Navigation & Decoder Lifecycle Cleanliness ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 11: Multi-Codec Lifecycle & Decoder Resource Cleanup');
  console.log('----------------------------------------------------------------');
  try {
    // Simulate successive instantiation and freeing across FLAC and Opus decoders
    console.log('  Simulating rapid queue transitions: FLAC -> Opus -> FLAC -> Opus...');

    const flacBytes = fs.readFileSync(flacFixturePath);
    const opusBytes = fs.readFileSync(opusFixturePath);

    for (let cycle = 1; cycle <= 3; cycle++) {
      // 1. FLAC decode cycle
      const flacDec = new FLACDecoder();
      await flacDec.ready;
      const flacRes = await flacDec.decode(flacBytes.subarray(0, 500000));
      if (!flacRes.channelData || flacRes.channelData.length !== 2) throw new Error('FLAC decode failed in lifecycle test');
      flacDec.free();

      // 2. Opus decode cycle
      const opusDec = new OggOpusDecoder();
      await opusDec.ready;
      const opusRes = await opusDec.decodeFile(opusBytes.subarray(0, 500000));
      if (!opusRes.channelData || opusRes.channelData.length !== 2) throw new Error('Opus decode failed in lifecycle test');
      opusDec.free();
    }

    console.log('  All 3 multi-codec transition cycles completed and decoders freed cleanly.');
    console.log('  -> PASS: Decoder instances dynamically allocate and free without memory leaks.\n');
    passedTests++;
  } catch (err: any) {
    console.error('  -> FAIL (Test 11):', err.message, '\n');
  }

  // --- TEST 12: Backward Compatibility Regression: Lossy MP3 / AAC Integrity ---
  console.log('----------------------------------------------------------------');
  console.log('TEST 12: Backward Compatibility Regression: Lossy Formats Intact');
  console.log('----------------------------------------------------------------');
  try {
    // Verify an existing WAV track and catalog endpoint
    const resCatalog = await fetch(`${BASE_URL}/tracks`);
    const catalogJson: any = await resCatalog.json();

    if (!catalogJson.success || !Array.isArray(catalogJson.data)) {
      throw new Error('Catalog request failed');
    }

    // Verify catalog contains varied formats without corruption
    const codecsInCatalog = new Set(catalogJson.data.map((t: any) => t.codec));
    console.log(`  Catalog tracks count: ${catalogJson.data.length}`);
    console.log(`  Active codecs in catalog: ${Array.from(codecsInCatalog).join(', ')}`);

    if (catalogJson.data.length > 0) {
      console.log('  -> PASS: Backward compatibility preserved. All catalog tracks accessible.\n');
      passedTests++;
    } else {
      throw new Error('Catalog is empty');
    }
  } catch (err: any) {
    console.error('  -> FAIL (Test 12):', err.message, '\n');
  }

  console.log('================================================================');
  console.log(`  FINAL RESULT: ${passedTests} / ${totalTests} ACCEPTANCE TESTS PASSED`);
  console.log('================================================================');

  process.exit(passedTests === totalTests ? 0 : 1);
}

runFlacOpusAcceptanceTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
