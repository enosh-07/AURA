import React from 'react';
import { useDeviceStore } from '../../stores/useDeviceStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useAudioStore } from '../../stores/useAudioStore';
import {
  Laptop,
  Smartphone,
  Globe,
  Speaker,
  Monitor,
  Check,
  RefreshCw,
  Radio,
  X,
  LogIn,
  AlertCircle,
  Volume2,
} from 'lucide-react';

export const DeviceSelectorModal: React.FC = () => {
  const isDevicePickerOpen = useDeviceStore((state) => state.isDevicePickerOpen);
  const setDevicePickerOpen = useDeviceStore((state) => state.setDevicePickerOpen);
  const devices = useDeviceStore((state) => state.devices);
  const currentDeviceId = useDeviceStore((state) => state.currentDeviceId);
  const activePlaybackDeviceId = useDeviceStore((state) => state.activePlaybackDeviceId);
  const isLoading = useDeviceStore((state) => state.isLoading);
  const isTransferring = useDeviceStore((state) => state.isTransferring);
  const transferNotice = useDeviceStore((state) => state.transferNotice);
  const refreshDevices = useDeviceStore((state) => state.refreshDevices);
  const transferPlaybackTo = useDeviceStore((state) => state.transferPlaybackTo);

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setAuthModalOpen = useAuthStore((state) => state.setAuthModalOpen);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const currentTrack = useAudioStore((state) => state.currentTrack);

  if (!isDevicePickerOpen) return null;

  const getDeviceIcon = (platform: string) => {
    const p = platform.toLowerCase();
    if (p.includes('win') || p.includes('mac') || p.includes('linux')) {
      return <Laptop className="w-5 h-5" />;
    }
    if (p.includes('android') || p.includes('ios')) {
      return <Smartphone className="w-5 h-5" />;
    }
    if (p.includes('speaker') || p.includes('tv')) {
      return <Speaker className="w-5 h-5" />;
    }
    return <Globe className="w-5 h-5" />;
  };

  const getPlatformLabel = (platform: string) => {
    const p = platform.toLowerCase();
    if (p.includes('win')) return 'Windows App';
    if (p.includes('mac')) return 'macOS App';
    if (p.includes('linux')) return 'Linux App';
    if (p.includes('android')) return 'Android Mobile';
    if (p.includes('ios')) return 'iOS Mobile';
    return 'Web Player';
  };

  const activeDevice = devices.find((d) => d.id === activePlaybackDeviceId) || devices.find((d) => d.isCurrent);
  const otherDevices = devices.filter((d) => d.id !== activePlaybackDeviceId);

  return (
    <div
      onClick={() => setDevicePickerOpen(false)}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-[#121110] border border-white/10 rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 flex flex-col gap-5 text-white max-h-[85vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#f3c5a6]/15 border border-[#f3c5a6]/30 flex items-center justify-center text-[#f3c5a6]">
              <Radio className="w-4 h-4 animate-pulse" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#fbf6f1]">Connect to a Device</h2>
              <p className="text-[11px] font-mono text-[#8f867e]">AURA Multi-Device Playback</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => refreshDevices()}
              disabled={isLoading}
              title="Refresh device list"
              className="p-2 rounded-xl text-[#8f867e] hover:text-[#fbf6f1] hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#f3c5a6]' : ''}`} />
            </button>
            <button
              onClick={() => setDevicePickerOpen(false)}
              className="p-2 rounded-xl text-[#8f867e] hover:text-[#fbf6f1] hover:bg-white/5 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Transfer Feedback Toast */}
        {transferNotice && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-mono flex items-center gap-2.5 animate-in fade-in ${
              transferNotice.type === 'error'
                ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {transferNotice.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            ) : (
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
            )}
            <span>{transferNotice.message}</span>
          </div>
        )}

        {/* Currently Active Listening Device Banner */}
        {activeDevice && (
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#1a1816] to-[#141210] border border-[#f3c5a6]/30 flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#f3c5a6]/20 border border-[#f3c5a6]/40 flex items-center justify-center text-[#f3c5a6] shrink-0">
                {getDeviceIcon(activeDevice.platform)}
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono uppercase text-[#f3c5a6] font-bold tracking-wider">
                    Listening on
                  </span>
                  {isPlaying && (
                    <span className="flex items-center gap-0.5">
                      <span className="w-1 h-3 bg-[#f3c5a6] rounded-full animate-pulse" />
                      <span className="w-1 h-4 bg-[#f3c5a6] rounded-full animate-pulse delay-75" />
                      <span className="w-1 h-2 bg-[#f3c5a6] rounded-full animate-pulse delay-150" />
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-[#fbf6f1] truncate">
                  {activeDevice.name}
                  {activeDevice.id === currentDeviceId ? ' (This Device)' : ''}
                </p>
                <p className="text-[11px] text-[#8f867e] font-mono">
                  {getPlatformLabel(activeDevice.platform)}
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-glow-emerald block" />
            </div>
          </div>
        )}

        {/* Other Discovered Devices List */}
        <div className="flex flex-col gap-2.5">
          <h3 className="text-xs font-bold text-[#8f867e] uppercase tracking-wider font-mono">
            Select a device to listen on
          </h3>

          {otherDevices.length === 0 ? (
            <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 text-center text-xs text-[#8f867e] flex flex-col items-center gap-2">
              <Speaker className="w-6 h-6 text-[#8f867e]/40" />
              <span>No other active AURA devices detected right now.</span>
            </div>
          ) : (
            otherDevices.map((device) => (
              <button
                key={device.id}
                onClick={() => transferPlaybackTo(device.id)}
                disabled={isTransferring}
                className="w-full p-3.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-[#f3c5a6]/30 flex items-center justify-between text-left transition-all active:scale-[0.99] group disabled:opacity-60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 group-hover:bg-[#f3c5a6]/15 group-hover:border-[#f3c5a6]/30 group-hover:text-[#f3c5a6] flex items-center justify-center text-[#8f867e] transition-colors shrink-0">
                    {getDeviceIcon(device.platform)}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <p className="text-xs font-bold text-[#fbf6f1] group-hover:text-[#f3c5a6] transition-colors truncate">
                      {device.name}
                      {device.id === currentDeviceId ? ' (This Device)' : ''}
                    </p>
                    <span className="text-[10px] text-[#8f867e] font-mono">
                      {getPlatformLabel(device.platform)}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  <span className="text-[11px] font-mono text-[#8f867e] group-hover:text-[#f3c5a6] opacity-0 group-hover:opacity-100 transition-opacity">
                    Transfer →
                  </span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Guest Mode Call-to-Action */}
        {!isAuthenticated && (
          <div className="p-4 rounded-2xl bg-[#171514] border border-white/10 flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-[#f3c5a6]/15 flex items-center justify-center text-[#f3c5a6] shrink-0">
                <LogIn className="w-3.5 h-3.5" />
              </div>
              <p className="text-xs font-bold text-[#fbf6f1]">Multi-Device Cloud Handoff</p>
            </div>
            <p className="text-[11px] text-[#8f867e] leading-relaxed">
              Sign in with your AURA account to link your phone, desktop, and web players together for instant remote audio transfer.
            </p>
            <button
              onClick={() => {
                setDevicePickerOpen(false);
                setAuthModalOpen(true, 'login');
              }}
              className="w-full py-2 px-3 rounded-xl bg-[#f3c5a6] hover:bg-[#ebd4c4] text-[#141210] font-bold text-xs transition-colors flex items-center justify-center gap-1.5 shadow-md"
            >
              <span>Sign In to Enable Cross-Device Sync</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
