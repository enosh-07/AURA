import React, { useState } from 'react';
import { useDeviceStore } from '../../stores/useDeviceStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useAudioStore } from '../../stores/useAudioStore';
import {
  Laptop,
  Smartphone,
  Globe,
  Speaker,
  Check,
  RefreshCw,
  Radio,
  X,
  LogIn,
  AlertCircle,
  Volume2,
  Wifi,
  Play,
  Pause,
  ArrowDownToLine,
  ArrowUpRight,
  Search,
  Sliders,
  CheckCircle2,
} from 'lucide-react';

export const DeviceSelectorModal: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'devices' | 'connect'>('devices');
  const [manualHost, setManualHost] = useState('');
  const [isConnectingManual, setIsConnectingManual] = useState(false);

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
  const pullPlaybackFrom = useDeviceStore((state) => state.pullPlaybackFrom);

  // AURA Connect LAN discovery
  const discoveredDesktops = useDeviceStore((state) => state.discoveredDesktops);
  const isScanningLan = useDeviceStore((state) => state.isScanningLan);
  const scanProgress = useDeviceStore((state) => state.scanProgress);
  const connectedDesktopUrl = useDeviceStore((state) => state.connectedDesktopUrl);
  const scanLan = useDeviceStore((state) => state.scanLan);
  const connectToDesktopServer = useDeviceStore((state) => state.connectToDesktopServer);

  // Remote Control Deck
  const remotePlaybackState = useDeviceStore((state) => state.remotePlaybackState);
  const sendRemoteCommand = useDeviceStore((state) => state.sendRemoteCommand);

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setAuthModalOpen = useAuthStore((state) => state.setAuthModalOpen);
  const isPlaying = useAudioStore((state) => state.isPlaying);

  if (!isDevicePickerOpen) return null;

  const isControllingRemote = activePlaybackDeviceId !== currentDeviceId;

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

  const handleManualConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualHost.trim()) return;
    setIsConnectingManual(true);
    await connectToDesktopServer(manualHost.trim());
    setIsConnectingManual(false);
    setManualHost('');
    setActiveTab('devices');
  };

  return (
    <div
      onClick={() => setDevicePickerOpen(false)}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-[#121110] border border-white/10 rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 flex flex-col gap-4 text-white max-h-[88vh] overflow-y-auto overflow-x-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#f3c5a6]/15 border border-[#f3c5a6]/30 flex items-center justify-center text-[#f3c5a6]">
              <Radio className="w-4 h-4 animate-pulse" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#fbf6f1]">AURA Connect</h2>
              <p className="text-[11px] font-mono text-[#8f867e]">Multi-Device Remote & Wi-Fi Sync</p>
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

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-white/[0.04] border border-white/5 gap-1">
          <button
            onClick={() => setActiveTab('devices')}
            className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
              activeTab === 'devices'
                ? 'bg-[#f3c5a6] text-[#141210] shadow-md'
                : 'text-aura-muted hover:text-white'
            }`}
          >
            <Speaker className="w-3.5 h-3.5" />
            <span>Devices & Playback</span>
          </button>
          <button
            onClick={() => setActiveTab('connect')}
            className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
              activeTab === 'connect'
                ? 'bg-[#f3c5a6] text-[#141210] shadow-md'
                : 'text-aura-muted hover:text-white'
            }`}
          >
            <Wifi className="w-3.5 h-3.5" />
            <span>Wi-Fi Discovery</span>
            {discoveredDesktops.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-black text-[9px] font-bold flex items-center justify-center">
                {discoveredDesktops.length}
              </span>
            )}
          </button>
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

        {/* ============================================================ */}
        {/* TAB 1: DEVICES & REMOTE PLAYBACK */}
        {/* ============================================================ */}
        {activeTab === 'devices' && (
          <div className="flex flex-col gap-4">
            {/* Currently Active Listening Device Banner */}
            {activeDevice && (
              <div className="p-4 rounded-2xl bg-gradient-to-br from-[#1a1816] to-[#141210] border border-[#f3c5a6]/30 flex flex-col gap-3 shadow-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#f3c5a6]/20 border border-[#f3c5a6]/40 flex items-center justify-center text-[#f3c5a6] shrink-0">
                      {getDeviceIcon(activeDevice.platform)}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono uppercase text-[#f3c5a6] font-bold tracking-wider">
                          Active Audio Output
                        </span>
                        {(isPlaying || remotePlaybackState?.isPlaying) && (
                          <span className="flex items-center gap-0.5">
                            <span className="w-1 h-3 bg-[#f3c5a6] rounded-full animate-pulse" />
                            <span className="w-1 h-4 bg-[#f3c5a6] rounded-full animate-pulse delay-75" />
                            <span className="w-1 h-2 bg-[#f3c5a6] rounded-full animate-pulse delay-150" />
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-[#fbf6f1] truncate">
                        {activeDevice.name}
                        {activeDevice.id === currentDeviceId ? ' (This Phone)' : ''}
                      </p>
                      <p className="text-[11px] text-[#8f867e] font-mono">
                        {getPlatformLabel(activeDevice.platform)}
                      </p>
                    </div>
                  </div>

                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-glow-emerald shrink-0" />
                </div>

                {/* Desktop Remote Control Deck (When controlling remote player) */}
                {isControllingRemote && (
                  <div className="mt-2 pt-3 border-t border-white/10 flex flex-col gap-2.5 bg-black/30 p-3 rounded-xl border border-white/5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-aura-muted uppercase tracking-wider font-mono">
                        Remote Control Deck
                      </span>
                      <button
                        onClick={() => pullPlaybackFrom(activeDevice.id)}
                        disabled={isTransferring}
                        className="text-xs px-2.5 py-1 rounded-lg bg-aura-violet/20 hover:bg-aura-violet/30 border border-aura-violet/40 text-aura-violet flex items-center gap-1.5 transition-colors font-medium"
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                        <span>Pull to this phone</span>
                      </button>
                    </div>

                    {remotePlaybackState?.currentTrack ? (
                      <div className="flex items-center gap-3">
                        {remotePlaybackState.currentTrack.artwork && (
                          <img
                            src={remotePlaybackState.currentTrack.artwork}
                            alt=""
                            className="w-11 h-11 rounded-lg object-cover border border-white/10"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {remotePlaybackState.currentTrack.title}
                          </p>
                          <p className="text-[11px] text-aura-muted truncate">
                            {remotePlaybackState.currentTrack.artist}
                          </p>
                        </div>

                        {/* Remote Play/Pause */}
                        <button
                          onClick={() => sendRemoteCommand('toggle')}
                          className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-md shrink-0"
                        >
                          {remotePlaybackState.isPlaying ? (
                            <Pause className="w-4 h-4 fill-black" />
                          ) : (
                            <Play className="w-4 h-4 fill-black ml-0.5" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-aura-muted italic">Ready for playback transfer</p>
                    )}

                    {/* Remote Volume Slider */}
                    <div className="flex items-center gap-2 pt-1">
                      <Volume2 className="w-3.5 h-3.5 text-aura-muted" />
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={remotePlaybackState?.volume ?? 0.8}
                        onChange={(e) => sendRemoteCommand('volume', parseFloat(e.target.value))}
                        className="w-full accent-[#f3c5a6] h-1.5 bg-white/10 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Other Discovered Devices List */}
            <div className="flex flex-col gap-2.5">
              <h3 className="text-xs font-bold text-[#8f867e] uppercase tracking-wider font-mono">
                Transfer playback to:
              </h3>

              {otherDevices.length === 0 ? (
                <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 text-center text-xs text-[#8f867e] flex flex-col items-center gap-2">
                  <Speaker className="w-6 h-6 text-[#8f867e]/40" />
                  <span>No other devices currently active.</span>
                  <button
                    onClick={() => setActiveTab('connect')}
                    className="text-xs text-[#f3c5a6] underline mt-1"
                  >
                    Scan Wi-Fi for your PC →
                  </button>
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
                          {device.id === currentDeviceId ? ' (This Phone)' : ''}
                        </p>
                        <span className="text-[10px] text-[#8f867e] font-mono">
                          {getPlatformLabel(device.platform)}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5 text-xs text-[#f3c5a6] opacity-0 group-hover:opacity-100 transition-opacity">
                      <span>Handoff</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </div>
                  </button>
                ))
              )}
            </div>

            {/* Guest Notice */}
            {!isAuthenticated && (
              <div className="p-3.5 rounded-2xl bg-[#171514] border border-white/10 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-aura-muted">
                  <LogIn className="w-4 h-4 text-[#f3c5a6]" />
                  <span>Sync across external networks?</span>
                </div>
                <button
                  onClick={() => {
                    setDevicePickerOpen(false);
                    setAuthModalOpen(true, 'login');
                  }}
                  className="text-xs text-[#f3c5a6] hover:underline font-semibold"
                >
                  Sign In
                </button>
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 2: WI-FI LAN AUTO-DISCOVERY */}
        {/* ============================================================ */}
        {activeTab === 'connect' && (
          <div className="flex flex-col gap-4">
            {/* Auto-Scan Button */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-aura-violet/10 to-aura-cyan/10 border border-aura-violet/30 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-white">LAN Auto-Discovery</h4>
                  <p className="text-xs text-aura-muted">Find AURA Desktop running on your Wi-Fi</p>
                </div>
                <button
                  onClick={() => scanLan()}
                  disabled={isScanningLan}
                  className="py-2 px-4 rounded-xl bg-aura-violet hover:bg-aura-violet/80 text-white font-bold text-xs flex items-center gap-2 transition-all shadow-md disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isScanningLan ? 'animate-spin' : ''}`} />
                  <span>{isScanningLan ? 'Scanning...' : 'Scan Wi-Fi'}</span>
                </button>
              </div>

              {isScanningLan && (
                <div className="flex flex-col gap-1.5 pt-1">
                  <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-aura-violet to-aura-cyan h-full transition-all duration-300"
                      style={{
                        width: `${scanProgress.total ? (scanProgress.scanned / scanProgress.total) * 100 : 20}%`,
                      }}
                    />
                  </div>
                  <span className="text-[10px] text-aura-muted font-mono">
                    Probing local subnet candidates ({scanProgress.scanned}/{scanProgress.total})...
                  </span>
                </div>
              )}
            </div>

            {/* Discovered Desktops List */}
            <div className="flex flex-col gap-2">
              <h4 className="text-xs font-bold text-[#8f867e] uppercase tracking-wider font-mono">
                Discovered AURA Desktops ({discoveredDesktops.length})
              </h4>

              {discoveredDesktops.length === 0 ? (
                <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/5 text-center text-xs text-[#8f867e] flex flex-col items-center gap-2">
                  <Search className="w-5 h-5 text-aura-muted/40" />
                  <p>No AURA Desktops detected yet.</p>
                  <p className="text-[11px] text-aura-muted/70">
                    Make sure AURA Desktop is running on your PC on the same Wi-Fi network.
                  </p>
                </div>
              ) : (
                discoveredDesktops.map((desktop) => {
                  const isCurrentTarget = connectedDesktopUrl === desktop.apiBaseUrl;
                  return (
                    <div
                      key={desktop.baseUrl}
                      className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between group hover:border-[#f3c5a6]/40 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                          <Laptop className="w-4 h-4" />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white truncate">{desktop.name}</span>
                            <span className="px-1.5 py-0.2 rounded-md bg-white/10 text-[9px] font-mono text-emerald-300">
                              {desktop.latencyMs}ms
                            </span>
                          </div>
                          <span className="text-[11px] text-aura-muted font-mono">{desktop.baseUrl}</span>
                        </div>
                      </div>

                      <button
                        onClick={() => connectToDesktopServer(desktop)}
                        className={`py-1.5 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                          isCurrentTarget
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-white/10 hover:bg-[#f3c5a6] hover:text-black text-white'
                        }`}
                      >
                        {isCurrentTarget ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Connected</span>
                          </>
                        ) : (
                          <span>Connect</span>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Manual Host IP Connection Form */}
            <form onSubmit={handleManualConnect} className="flex flex-col gap-2 pt-2 border-t border-white/10">
              <label className="text-xs font-semibold text-aura-muted">Or Connect by IP / Hostname</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. 192.168.1.15:4000 or 10.0.2.2:4000"
                  value={manualHost}
                  onChange={(e) => setManualHost(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-aura-muted focus:outline-none focus:border-[#f3c5a6]"
                />
                <button
                  type="submit"
                  disabled={!manualHost.trim() || isConnectingManual}
                  className="px-4 py-2.5 rounded-xl bg-[#f3c5a6] hover:bg-[#ebd4c4] text-black font-bold text-xs disabled:opacity-40 transition-colors shrink-0"
                >
                  {isConnectingManual ? 'Testing...' : 'Link'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
