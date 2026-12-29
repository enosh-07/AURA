import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  FolderOpen,
  Bell,
  BatteryCharging,
  Bluetooth,
  CheckCircle2,
  ChevronRight,
  Loader2,
  X,
  Settings,
} from 'lucide-react';
import { AppPermissionsStatus, AuraPermissionType } from '../../platform/nativeBackend';
import {
  OPEN_PERMISSIONS_MODAL_EVENT,
  getAppPermissionsStatus,
  markPermissionsOnboardingCompleted,
  openAppSystemSettings,
  requestAppPermission,
  shouldShowPermissionsOnboarding,
} from '../../services/permissionsService';

interface PermissionItemSpec {
  id: AuraPermissionType;
  statusKey: keyof Pick<AppPermissionsStatus, 'storage' | 'notifications' | 'batteryUnrestricted' | 'bluetooth'>;
  title: string;
  description: string;
  badge: string;
  icon: React.FC<{ className?: string }>;
}

const PERMISSION_ITEMS: PermissionItemSpec[] = [
  {
    id: 'storage',
    statusKey: 'storage',
    title: 'Music & Storage Access',
    description: 'Scan local MP3/FLAC songs, artwork, and offline audio downloads on your phone.',
    badge: 'Essential',
    icon: FolderOpen,
  },
  {
    id: 'notifications',
    statusKey: 'notifications',
    title: 'Notifications & Lock Screen',
    description: 'Show media playback controls on your lock screen, notification bar & download alerts.',
    badge: 'Essential',
    icon: Bell,
  },
  {
    id: 'battery',
    statusKey: 'batteryUnrestricted',
    title: 'Unrestricted Background Battery',
    description: 'Stop Android battery saver from pausing music when the screen turns off.',
    badge: 'Recommended',
    icon: BatteryCharging,
  },
  {
    id: 'bluetooth',
    statusKey: 'bluetooth',
    title: 'Bluetooth Audio & Headsets',
    description: 'Detect wireless earbuds, LDAC/aptX DACs, and pause automatically on disconnect.',
    badge: 'Recommended',
    icon: Bluetooth,
  },
];

export const PermissionsOnboardingModal: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<AppPermissionsStatus>({
    notifications: true,
    storage: true,
    bluetooth: true,
    batteryUnrestricted: true,
    apiLevel: 0,
  });
  const [activeRequest, setActiveRequest] = useState<AuraPermissionType | 'all' | null>(null);

  const refreshStatus = useCallback(async () => {
    const latest = await getAppPermissionsStatus();
    setStatus(latest);
    return latest;
  }, []);

  // Auto-open on fresh install after first paint settles
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      shouldShowPermissionsOnboarding()
        .then(async (shouldShow) => {
          if (!cancelled && shouldShow) {
            await refreshStatus();
            if (!cancelled) setIsOpen(true);
          }
        })
        .catch(() => {});
    }, 850);

    const handleManualOpen = () => {
      refreshStatus()
        .then(() => setIsOpen(true))
        .catch(() => setIsOpen(true));
    };

    window.addEventListener(OPEN_PERMISSIONS_MODAL_EVENT, handleManualOpen);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener(OPEN_PERMISSIONS_MODAL_EVENT, handleManualOpen);
    };
  }, [refreshStatus]);

  // Re-check status when returning from Android Battery / App Info system settings
  useEffect(() => {
    if (!isOpen) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshStatus().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isOpen, refreshStatus]);

  if (!isOpen) return null;

  const allGranted =
    status.storage &&
    status.notifications &&
    status.batteryUnrestricted &&
    status.bluetooth;

  const grantedCount = [
    status.storage,
    status.notifications,
    status.batteryUnrestricted,
    status.bluetooth,
  ].filter(Boolean).length;

  const handleClose = () => {
    markPermissionsOnboardingCompleted();
    setIsOpen(false);
  };

  const handleRequestSingle = async (id: AuraPermissionType) => {
    if (activeRequest) return;
    setActiveRequest(id);
    try {
      const res = await requestAppPermission(id);
      if (res?.status) setStatus(res.status);
      else await refreshStatus();
    } finally {
      setActiveRequest(null);
    }
  };

  const handleAllowAll = async () => {
    if (activeRequest) return;
    setActiveRequest('all');
    try {
      let current = await refreshStatus();
      for (const item of PERMISSION_ITEMS) {
        if (!current[item.statusKey]) {
          const res = await requestAppPermission(item.id);
          if (res?.status) current = res.status;
          else current = await refreshStatus();
          setStatus(current);
        }
      }
      if (
        current.storage &&
        current.notifications &&
        current.batteryUnrestricted &&
        current.bluetooth
      ) {
        markPermissionsOnboardingCompleted();
        setTimeout(() => setIsOpen(false), 350);
      }
    } finally {
      setActiveRequest(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-[#121216] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(var(--safe-area-bottom,0px)+1.5rem)] sm:pb-5 shadow-2xl flex flex-col gap-4 max-h-[88vh] overflow-y-auto"
      >
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#fa243c]/15 border border-[#fa243c]/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#fa243c]" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2 className="text-lg font-extrabold text-white tracking-tight leading-snug">
                App Permissions &amp; Access
              </h2>
              <span className="text-xs text-zinc-400">
                {grantedCount} of 4 enabled for uninterrupted playback
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
            aria-label="Close permissions setup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Permission Cards */}
        <div className="flex flex-col gap-2.5">
          {PERMISSION_ITEMS.map((item) => {
            const Icon = item.icon;
            const granted = Boolean(status[item.statusKey]);
            const isLoadingItem = activeRequest === item.id;
            return (
              <div
                key={item.id}
                onClick={() => {
                  if (!granted) handleRequestSingle(item.id);
                }}
                className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                  granted
                    ? 'bg-emerald-500/[0.06] border-emerald-500/25'
                    : 'bg-[#18181e] hover:bg-[#1f1f27] border-white/[0.07] cursor-pointer active:scale-[0.99]'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      granted
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-white/[0.06] text-zinc-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[13.5px] font-bold text-white leading-tight">
                        {item.title}
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-400">
                        {item.badge}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-zinc-400 leading-snug mt-1">
                      {item.description}
                    </p>
                  </div>
                </div>

                {granted ? (
                  <div className="flex items-center gap-1 text-emerald-400 text-xs font-bold shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Allowed</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={activeRequest !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRequestSingle(item.id);
                    }}
                    className="px-3 py-1.5 rounded-full bg-white text-black text-xs font-bold shrink-0 hover:bg-zinc-200 active:scale-95 transition-all disabled:opacity-60 flex items-center gap-1"
                  >
                    {isLoadingItem ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <span>Allow</span>
                        <ChevronRight className="w-3 h-3" />
                      </>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 pt-1">
          {!allGranted ? (
            <button
              type="button"
              disabled={activeRequest !== null}
              onClick={handleAllowAll}
              className="w-full py-3.5 rounded-xl bg-white text-black font-extrabold text-sm flex items-center justify-center gap-2 hover:bg-zinc-200 active:scale-[0.99] transition-all disabled:opacity-60"
            >
              {activeRequest === 'all' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Requesting Permissions...</span>
                </>
              ) : (
                <span>Allow All Recommended</span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleClose}
              className="w-full py-3.5 rounded-xl bg-emerald-500 text-black font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>All Set — Continue to AURA</span>
            </button>
          )}

          <div className="flex items-center justify-between pt-1 px-1">
            <button
              type="button"
              onClick={handleClose}
              className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
            >
              Maybe later
            </button>
            <button
              type="button"
              onClick={() => openAppSystemSettings()}
              className="text-xs font-semibold text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>System App Info</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
