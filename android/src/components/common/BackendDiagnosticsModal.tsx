import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Server,
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Database,
  Cpu,
  Clock,
  ShieldCheck,
  X,
  ExternalLink,
} from 'lucide-react';
import { useBackendDiagnosticsStore } from '../../stores/useBackendDiagnosticsStore';

interface BackendDiagnosticsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BackendDiagnosticsModal: React.FC<BackendDiagnosticsModalProps> = ({ isOpen, onClose }) => {
  const {
    status,
    platform,
    apiUrl,
    activePort,
    dbPath,
    lastSuccessfulHealthCheck,
    lastLatencyMs,
    lastError,
    recentLogs,
    isChecking,
    retry,
    checkHealth,
  } = useBackendDiagnosticsStore();

  const [activeTab, setActiveTab] = useState<'overview' | 'logs'>('overview');

  if (!isOpen) return null;

  const getStatusColor = () => {
    switch (status) {
      case 'ready':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
      case 'starting':
        return 'text-amber-400 bg-amber-500/10 border-amber-500/30';
      case 'unavailable':
      case 'error':
      default:
        return 'text-rose-400 bg-rose-500/10 border-rose-500/30';
    }
  };

  const getStatusIcon = () => {
    switch (status) {
      case 'ready':
        return <CheckCircle2 className="w-5 h-5 text-emerald-400" />;
      case 'starting':
        return <RefreshCw className="w-5 h-5 text-amber-400 animate-spin" />;
      case 'unavailable':
      case 'error':
      default:
        return <AlertTriangle className="w-5 h-5 text-rose-400" />;
    }
  };

  const getPlatformLabel = () => {
    switch (platform) {
      case 'desktop':
        return 'Windows Desktop (Embedded Node.js + Prisma)';
      case 'android':
        return 'Android Native (Embedded Loopback Server + Android SQLite)';
      case 'web':
        return 'Web Application (Network Gateway)';
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-2xl bg-zinc-950 border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 bg-white/[0.02]">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Backend Diagnostics & Health</h2>
                <p className="text-xs text-zinc-400">Local service supervisor & endpoint telemetry</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Status Banner */}
          <div className="p-6 border-b border-white/5 bg-gradient-to-b from-white/[0.02] to-transparent">
            <div className={`flex items-center justify-between p-4 rounded-xl border ${getStatusColor()}`}>
              <div className="flex items-center gap-3">
                {getStatusIcon()}
                <div>
                  <div className="text-sm font-semibold capitalize flex items-center gap-2">
                    {status === 'ready' && 'Local Backend Verified & Online'}
                    {status === 'starting' && 'Local Backend Initializing / Discovering...'}
                    {(status === 'unavailable' || status === 'error') && 'Local Backend Offline or Unreachable'}
                  </div>
                  <div className="text-xs opacity-80 mt-0.5">
                    {status === 'ready' && `Active on port ${activePort} • Latency: ${lastLatencyMs ?? 0}ms`}
                    {status === 'starting' && 'Awaiting successful healthcheck on loopback interface...'}
                    {(status === 'unavailable' || status === 'error') && 'Verify embedded service lifecycle or port availability.'}
                  </div>
                </div>
              </div>

              <button
                onClick={() => checkHealth()}
                disabled={isChecking}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-white transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                {isChecking ? 'Testing...' : 'Test Now'}
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-4 px-6 border-b border-white/5 bg-zinc-900/40 text-xs font-medium">
            <button
              onClick={() => setActiveTab('overview')}
              className={`py-3 border-b-2 transition-colors ${
                activeTab === 'overview'
                  ? 'border-cyan-400 text-cyan-400'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              System Overview
            </button>
            <button
              onClick={() => setActiveTab('logs')}
              className={`py-3 border-b-2 transition-colors flex items-center gap-1.5 ${
                activeTab === 'logs'
                  ? 'border-cyan-400 text-cyan-400'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              Recent Telemetry Logs
              <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] text-zinc-300">
                {recentLogs.length}
              </span>
            </button>
          </div>

          {/* Content Area */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
            {activeTab === 'overview' && (
              <>
                {/* Details Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <Cpu className="w-3.5 h-3.5 text-zinc-500" />
                      Runtime Architecture
                    </div>
                    <div className="text-sm font-medium text-white">{getPlatformLabel()}</div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
                      Active API Endpoint
                    </div>
                    <div className="text-xs font-mono text-cyan-400 truncate">{apiUrl}</div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <Database className="w-3.5 h-3.5 text-zinc-500" />
                      Persistence Engine
                    </div>
                    <div className="text-sm font-medium text-white flex items-center gap-2">
                      SQLite 3 (`dev.db`)
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Persistent
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <Clock className="w-3.5 h-3.5 text-zinc-500" />
                      Last Health Verification
                    </div>
                    <div className="text-sm font-medium text-white">
                      {lastSuccessfulHealthCheck
                        ? `${new Date(lastSuccessfulHealthCheck).toLocaleTimeString()} (${lastLatencyMs}ms)`
                        : 'Never verified'}
                    </div>
                  </div>
                </div>

                {/* Last Error Notice (if any) */}
                {lastError && (
                  <div className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-rose-400 text-xs font-semibold uppercase tracking-wider">
                        <XCircle className="w-4 h-4" />
                        Most Recent Failure • {lastError.category}
                      </div>
                      <span className="text-[11px] text-zinc-500 font-mono">
                        {new Date(lastError.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="text-xs text-rose-200/90 font-mono bg-black/40 p-2.5 rounded-lg border border-rose-500/10 break-all">
                      {lastError.endpoint} {lastError.statusCode ? `[HTTP ${lastError.statusCode}]` : ''} — {lastError.message}
                    </div>
                  </div>
                )}

                {/* Safety & Isolation Notes */}
                <div className="p-4 rounded-xl bg-white/[0.01] border border-white/5 text-xs text-zinc-400 space-y-1.5">
                  <div className="flex items-center gap-2 text-zinc-300 font-medium">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    Security & Local Isolation
                  </div>
                  <p>
                    AURA operates with strict loopback binding (`127.0.0.1`). Cleartext communication is restricted to
                    localhost and never exposed to public networks. Writable data is stored in the OS-managed app data container.
                  </p>
                </div>
              </>
            )}

            {activeTab === 'logs' && (
              <div className="space-y-2">
                {recentLogs.length === 0 ? (
                  <div className="text-center py-12 text-zinc-500 text-xs">
                    No API request telemetry recorded yet.
                  </div>
                ) : (
                  <div className="border border-white/5 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white/[0.03] text-zinc-400 uppercase text-[10px] tracking-wider border-b border-white/5">
                        <tr>
                          <th className="py-2.5 px-3">Method</th>
                          <th className="py-2.5 px-3">Endpoint</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-right">Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono">
                        {recentLogs.map((log) => {
                          const isOk = log.status >= 200 && log.status < 300;
                          return (
                            <tr key={log.id} className="hover:bg-white/[0.02]">
                              <td className="py-2 px-3 font-semibold text-zinc-300">{log.method}</td>
                              <td className="py-2 px-3 text-zinc-400 truncate max-w-[200px]">{log.endpoint}</td>
                              <td className="py-2 px-3">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    isOk
                                      ? 'bg-emerald-500/10 text-emerald-400'
                                      : 'bg-rose-500/10 text-rose-400'
                                  }`}
                                >
                                  {log.status === 0 ? 'FAIL' : log.status}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-right text-zinc-400">{log.durationMs}ms</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between px-6 py-3.5 border-t border-white/5 bg-white/[0.01]">
            <span className="text-[11px] text-zinc-500">AURA Standalone Architecture v1.0.0</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => retry()}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 transition-all flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Discovery
              </button>
              <button
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-white transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
