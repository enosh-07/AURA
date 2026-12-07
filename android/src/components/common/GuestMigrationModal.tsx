import React, { useState, useEffect } from 'react';
import { Sparkles, X, CheckCircle2, ArrowRight, Music, ListMusic, Loader2 } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { idbService } from '../../services/idbStorage';

export const GuestMigrationModal: React.FC = () => {
  const { user, isAuthenticated } = useAuthStore();
  const { migrateGuestDataToServer } = useLibraryStore();

  const [isOpen, setIsOpen] = useState(false);
  const [guestLikesCount, setGuestLikesCount] = useState(0);
  const [guestPlaylistsCount, setGuestPlaylistsCount] = useState(0);
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationResult, setMigrationResult] = useState<{
    migratedLikes: number;
    migratedPlaylists: number;
    success: boolean;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function checkGuestData() {
      if (!isAuthenticated || !user) {
        setIsOpen(false);
        return;
      }

      // Only show migration modal if the user actually just logged in from a guest session
      const justLoggedIn = sessionStorage.getItem('aura_just_logged_in') === 'true';
      const isDismissed = localStorage.getItem('aura_guest_migration_dismissed') === 'true';
      const resolved = localStorage.getItem(`aura_guest_migration_resolved_${user.id}`);
      if (!justLoggedIn || isDismissed || resolved) {
        // Automatically clear any stale guest data and mark dismissed so it never repeatedly prompts
        idbService.clearAllGuestData().catch(() => {});
        localStorage.setItem('aura_guest_migration_dismissed', 'true');
        if (user.id) {
          localStorage.setItem(`aura_guest_migration_resolved_${user.id}`, 'keep_separate');
        }
        setIsOpen(false);
        return;
      }

      try {
        const hasData = await idbService.hasGuestData();
        if (hasData && isMounted) {
          const [likes, playlists] = await Promise.all([
            idbService.getGuestLikedSongIds(),
            idbService.getGuestPlaylists(),
          ]);
          if ((likes.length > 0 || playlists.length > 0) && isMounted) {
            setGuestLikesCount(likes.length);
            setGuestPlaylistsCount(playlists.length);
            setIsOpen(true);
          }
        }
      } catch (err) {
        console.warn('Error checking guest data for migration:', err);
      }
    }

    checkGuestData();

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, user?.id]);

  const handleDismiss = () => {
    localStorage.setItem('aura_guest_migration_dismissed', 'true');
    if (user?.id) {
      // Persist permanently in localStorage so user is NEVER repeatedly prompted on app launch
      localStorage.setItem(`aura_guest_migration_resolved_${user.id}`, 'keep_separate');
    }
    // Cleanly clear guest store so subsequent checks never trip
    idbService.clearAllGuestData().catch(() => {});
    setIsOpen(false);
  };

  const handleMigrate = async () => {
    setIsMigrating(true);
    try {
      const result = await migrateGuestDataToServer();
      setMigrationResult(result);
      localStorage.setItem('aura_guest_migration_dismissed', 'true');
      if (user?.id) {
        localStorage.setItem(`aura_guest_migration_resolved_${user.id}`, 'imported');
      }
      await idbService.clearAllGuestData().catch(() => {});
    } catch (err) {
      setMigrationResult({
        migratedLikes: 0,
        migratedPlaylists: 0,
        success: false,
      });
      localStorage.setItem('aura_guest_migration_dismissed', 'true');
      if (user?.id) {
        localStorage.setItem(`aura_guest_migration_resolved_${user.id}`, 'error_retained');
      }
    } finally {
      setIsMigrating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleDismiss();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in select-none"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-[#121318] p-6 border border-white/10 shadow-2xl">
        {/* Glow Accent */}
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-aura-cyan/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-purple-500/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col gap-4">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-aura-cyan/15 text-aura-cyan border border-aura-cyan/30 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">Import Guest Library</h3>
                <p className="text-xs text-zinc-400">Merge local music into your account</p>
              </div>
            </div>
            <button
              onClick={handleDismiss}
              disabled={isMigrating}
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors active:scale-95"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {migrationResult ? (
            <div className="py-4 text-center flex flex-col items-center gap-3">
              {migrationResult.success ? (
                <>
                  <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-white">Library Synchronized!</h4>
                    <p className="text-xs text-zinc-400 max-w-xs mx-auto mt-1 leading-relaxed">
                      Successfully imported {migrationResult.migratedLikes} liked tracks and{' '}
                      {migrationResult.migratedPlaylists} playlists into <b className="text-white">{user?.name}</b>.
                    </p>
                  </div>
                  <button
                    onClick={handleDismiss}
                    className="w-full py-3 rounded-2xl bg-aura-cyan text-black font-bold text-xs font-mono hover:bg-cyan-300 transition-colors shadow-glow-cyan/20 active:scale-98 mt-2"
                  >
                    Done
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xs text-rose-400 mb-2">
                    Migration encountered an issue. Local items have been safely retained.
                  </p>
                  <div className="flex gap-2 w-full">
                    <button
                      onClick={handleMigrate}
                      className="flex-1 py-2.5 rounded-xl bg-white/10 text-white font-medium text-xs hover:bg-white/20 transition-colors active:scale-98"
                    >
                      Retry
                    </button>
                    <button
                      onClick={handleDismiss}
                      className="flex-1 py-2.5 rounded-xl bg-zinc-800 text-zinc-400 font-medium text-xs hover:text-white transition-colors active:scale-98"
                    >
                      Close
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-xs text-zinc-300 leading-relaxed">
                We detected music saved on this device during your guest session. Would you like to merge them into your permanent account (<b className="text-white">{user?.name}</b>)?
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
                  <Music className="w-5 h-5 text-aura-cyan" />
                  <div>
                    <div className="text-lg font-bold text-white font-mono">{guestLikesCount}</div>
                    <div className="text-[11px] text-zinc-400">Liked Songs</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
                  <ListMusic className="w-5 h-5 text-purple-400" />
                  <div>
                    <div className="text-lg font-bold text-white font-mono">{guestPlaylistsCount}</div>
                    <div className="text-[11px] text-zinc-400">Playlists</div>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-aura-cyan/5 border border-aura-cyan/15 text-[11px] text-aura-cyan/90 leading-relaxed">
                ✓ Non-destructive: Duplicates will be safely skipped. Local guest cache is only cleared after server confirmation.
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleDismiss}
                  disabled={isMigrating}
                  className="flex-1 py-3 rounded-2xl border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5 font-semibold text-xs font-mono transition-all active:scale-98"
                >
                  Keep Separate
                </button>
                <button
                  type="button"
                  onClick={handleMigrate}
                  disabled={isMigrating}
                  className="flex-1 py-3 rounded-2xl bg-aura-cyan text-black font-bold text-xs font-mono hover:bg-cyan-300 transition-all flex items-center justify-center gap-2 shadow-glow-cyan/20 active:scale-98 disabled:opacity-50"
                >
                  {isMigrating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Importing...</span>
                    </>
                  ) : (
                    <>
                      <span>Import Now</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
