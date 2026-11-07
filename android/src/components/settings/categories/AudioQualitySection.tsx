import React, { useState, useEffect } from 'react';
import { useAudioStore } from '../../../stores/useAudioStore';
import { audioEngine, AudioDiagnostics } from '../../../audio/AudioEngine';
import { QualityPreference } from '../../../types/audio';
import { MASTER_TEST_TRACKS } from '../../player/AudioQualityPanel';
import {
  Radio,
  Cpu,
  Layers,
  Sparkles,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Play,
  Volume2,
  Info,
  Activity,
  HardDrive,
} from 'lucide-react';

export const AudioQualitySection: React.FC = () => {
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const actualDeliveredQuality = useAudioStore((state) => state.actualDeliveredQuality);
  const qualityReport = useAudioStore((state) => state.audioQualityReport);
  const qualityPreference = useAudioStore((state) => state.streamingQualityPreference);
  const dataUsage = useAudioStore((state) => state.dataUsageReport) || audioEngine.getDataUsageReport();
  const setQualityPreference = useAudioStore((state) => state.setStreamingQualityPreference);
  const isBitPerfect = useAudioStore((state) => state.bitPerfectMode);
  const setBitPerfectMode = useAudioStore((state) => state.setBitPerfectMode);
  const playTrack = useAudioStore((state) => state.playTrack);

  const [diag, setDiag] = useState<AudioDiagnostics>(audioEngine.getAudioDiagnostics());

  useEffect(() => {
    const timer = setInterval(() => {
      setDiag(audioEngine.getAudioDiagnostics());
    }, 120);
    return () => clearInterval(timer);
  }, []);

  const qualityTiers: { id: QualityPreference; label: string; badge: string; desc: string }[] = [
    {
      id: 'AUTO',
      label: 'Adaptive Auto',
      badge: 'SMART BANDWIDTH',
      desc: 'Dynamically selects maximum tier on Wi-Fi; adapts to Data Saver during buffer underruns to prevent stutter.',
    },
    {
      id: 'STANDARD',
      label: 'Standard (Data Saver)',
      badge: '160 kbps AAC',
      desc: 'Reduces bandwidth by 50% (~72 MB/hr) with compact lookahead buffer. Prevents preloading excess audio.',
    },
    {
      id: 'HIGH',
      label: 'High Quality (Max Stream)',
      badge: 'AAC / OPUS 320k',
      desc: 'Transparent psychoacoustic compression with continuous auto-lookahead buffer (~144 MB/hr).',
    },
    {
      id: 'LOSSLESS',
      label: 'Lossless CD Quality',
      badge: 'FLAC 16-BIT / 44.1kHz',
      desc: 'Bit-identical 16-bit / 44.1 kHz Red Book CD audio (up to 1,411 kbps, ~635 MB/hr). Only when source is genuine lossless.',
    },
    {
      id: 'HI_RES_LOSSLESS',
      label: 'Hi-Res Lossless Studio',
      badge: 'FLAC 24-BIT / 96-192kHz',
      desc: 'Uncompromised 24-bit studio master recordings. Never upsampled from lossy sources.',
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
          Audio & Quality Architecture
        </h3>
        <p className="text-xs text-zinc-400 font-mono mt-0.5">
          End-to-end codec provenance, lossless format verification, and hardware playback pipeline
        </p>
      </div>

      {/* Group 1: Live Playback Pipeline Telemetry */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-white/5 pb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Radio className="w-4 h-4 text-aura-cyan animate-pulse" />
            <span>Active Playback Pipeline</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-aura-cyan/15 text-aura-cyan border border-aura-cyan/30">
            {currentTrack ? 'REAL-TIME SIGNAL' : 'IDLE'}
          </span>
        </div>

        {currentTrack ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Source Codec */}
            <div className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col gap-1">
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Source Codec</span>
              <span className="text-sm font-bold text-white font-mono flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-aura-cyan" />
                {actualDeliveredQuality?.codec || currentTrack.codec || 'Direct Stream'}
              </span>
              <span className="text-[10px] text-zinc-400">
                {actualDeliveredQuality?.container ? `Container: ${actualDeliveredQuality.container}` : 'Audio Container'}
              </span>
            </div>

            {/* Source Sample Rate & Depth */}
            <div className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col gap-1">
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Source Resolution</span>
              <span className="text-sm font-bold text-white font-mono">
                {actualDeliveredQuality?.bitDepth ? `${actualDeliveredQuality.bitDepth}-bit / ` : ''}
                {actualDeliveredQuality?.sampleRate ? `${Math.round(actualDeliveredQuality.sampleRate / 1000)} kHz` : 'Standard'}
              </span>
              <span className="text-[10px] text-zinc-400">
                {actualDeliveredQuality?.channels === 8
                  ? '7.1.4 Dolby Atmos Bed'
                  : `${actualDeliveredQuality?.channels || 2} Stereo Channels`}
              </span>
            </div>

            {/* Active Decoder Engine */}
            <div className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col gap-1">
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Active Decoder</span>
              <span className="text-xs font-bold text-emerald-400 font-mono truncate" title={diag.activeDecoder}>
                {diag.activeDecoder}
              </span>
              <span className="text-[10px] text-zinc-400">Low-latency WebAssembly</span>
            </div>

            {/* Output Sample Rate */}
            <div className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col gap-1">
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Hardware Output</span>
              <span className="text-sm font-bold text-white font-mono">
                {diag.sampleRate} Hz
              </span>
              <span className="text-[10px] text-zinc-400">24-bit Linear WebAudio PCM</span>
            </div>
          </div>
        ) : (
          <div className="p-4 bg-zinc-900/40 rounded-xl border border-white/5 text-center text-xs text-zinc-500 font-mono">
            No track currently playing. Play a track to view live hardware decoding telemetry.
          </div>
        )}
      </div>

      {/* Group 2: Streaming Quality Preferences */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <Layers className="w-4 h-4 text-aura-cyan" />
          <span>Preferred Audio Quality Tier</span>
        </div>
        <p className="text-xs text-zinc-400">
          Select the default streaming resolution requested from music providers.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {qualityTiers.map((tier) => {
            const isSelected = qualityPreference === tier.id;
            return (
              <div
                key={tier.id}
                onClick={() => setQualityPreference(tier.id)}
                className={`p-3 rounded-xl border cursor-pointer transition-all flex flex-col gap-1.5 ${
                  isSelected
                    ? 'bg-aura-cyan/10 border-aura-cyan/40 shadow-glow-cyan/10'
                    : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold font-mono ${isSelected ? 'text-aura-cyan' : 'text-zinc-200'}`}>
                    {tier.label}
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-zinc-400">
                    {tier.badge}
                  </span>
                </div>
                <span className="text-[11px] text-zinc-500 leading-tight">{tier.desc}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Group 3: Clean / Original Playback Mode (Bit-Perfect Direct) */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Clean / Original Playback Mode</span>
              {isBitPerfect && (
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  BIT-PERFECT DIRECT
                </span>
              )}
            </span>
            <span className="text-[11px] text-zinc-400">
              Completely bypasses all equalizer stages, bass enhancement, stereo widening, convolution reverb, and dynamic compression. Delivers byte-identical uncolored PCM data directly to the output device at unity volume.
            </span>
          </div>
          <button
            onClick={() => setBitPerfectMode(!isBitPerfect)}
            className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
              isBitPerfect ? 'bg-emerald-500' : 'bg-zinc-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-black transition-transform ${
                isBitPerfect ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Group 4: Master Acceptance Verification Tracks */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
            <Activity className="w-4 h-4 text-amber-400" />
            <span>Master Acceptance Verification Tracks</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">1-CLICK PIPELINE AUDITION</span>
        </div>
        <p className="text-xs text-zinc-400">
          Test real-time decoding on authentic FLAC, Opus, and Dolby Atmos audio sources.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          {MASTER_TEST_TRACKS.map((item: any) => (
            <div
              key={item.key}
              className="p-3 bg-zinc-900/60 rounded-xl border border-white/5 flex flex-col justify-between gap-3 group hover:border-white/10 transition-all"
            >
              <div>
                <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border inline-block mb-1.5 ${item.badgeColor}`}>
                  {item.badge}
                </span>
                <p className="text-xs font-bold text-white truncate">{item.title}</p>
                <p className="text-[10px] text-zinc-400 truncate mt-0.5">{item.subtitle}</p>
              </div>

              <button
                onClick={() => playTrack(item.track as any)}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-mono font-semibold text-white transition-colors"
              >
                <Play className="w-3.5 h-3.5 text-aura-cyan fill-current" />
                <span>Play Master</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Group 5: Output Device & Provider Capabilities */}
      <div className="bg-[#101012] border border-white/5 rounded-2xl p-4 flex flex-col gap-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <Info className="w-4 h-4 text-cyan-400" />
          <span>Provider Stream Specifications & Routing Guidance</span>
        </div>
        <div className="text-xs text-zinc-400 leading-relaxed flex flex-col gap-2">
          <p>
            <strong className="text-zinc-200">Online Stream Quality:</strong> High-fidelity online catalog delivery provides up to 320 kbps AAC audio in an MP4/M4A container over standard CDN distribution. It does not provide lossless audio streams. AURA decodes and renders these streams faithfully at their native 320 kbps resolution without transcoding or false claims.
          </p>
          <p>
            <strong className="text-zinc-200">Audio Sink & WASAPI:</strong> Under Windows and Tauri WebView2, Web Audio routes audio to the primary Windows default multimedia communication device. Custom per-app sink selection requires Windows Audio Endpoint permissions configured in Windows Settings.
          </p>
          <p>
            <strong className="text-zinc-200">No False Claims Policy:</strong> AURA adheres to strict truth-in-audio principles. No lossy audio file (e.g. MP3, AAC, standard Opus) is ever claimed to be lossless, and applying DSP equalization or spatial widening does not convert compressed audio into lossless audio.
          </p>
        </div>
      </div>
    </div>
  );
};
