import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { useSettingsStore } from '../stores/useSettingsStore';

class HapticService {
  private isSupported: boolean | null = null;
  private lastHapticTime = 0;
  private throttleMs = 35; // Minimum interval between rapid haptics (e.g. fast seeking)

  /**
   * Check whether native or web haptics are enabled and supported
   */
  private canTrigger(): boolean {
    const appearance = useSettingsStore.getState().appearance;
    if (appearance?.reducedMotion) return false;

    if (this.isSupported === false) return false;

    // Throttle rapid successive haptics to protect motor and battery
    const now = performance.now();
    if (now - this.lastHapticTime < this.throttleMs) {
      return false;
    }
    this.lastHapticTime = now;
    return true;
  }

  /**
   * Subtle tick for scrubber dragging, volume adjusting, EQ slider notch
   */
  public async tick(): Promise<void> {
    if (!this.canTrigger()) return;
    try {
      await Haptics.selectionChanged().catch(() => {
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.(6);
        }
      });
      this.isSupported = true;
    } catch {
      this.fallbackVibrate(6);
    }
  }

  /**
   * Light impact for tab switches, segmented buttons, minor toggles
   */
  public async impactLight(): Promise<void> {
    if (!this.canTrigger()) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Light }).catch(() => {
        this.fallbackVibrate(12);
      });
      this.isSupported = true;
    } catch {
      this.fallbackVibrate(12);
    }
  }

  /**
   * Medium impact for primary controls (Play/Pause, Skip Next/Prev, Shuffle, Repeat)
   */
  public async impactMedium(): Promise<void> {
    if (!this.canTrigger()) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {
        this.fallbackVibrate(22);
      });
      this.isSupported = true;
    } catch {
      this.fallbackVibrate(22);
    }
  }

  /**
   * Heavy impact for expanding/collapsing player modals, Dynamic Island morph
   */
  public async impactHeavy(): Promise<void> {
    if (!this.canTrigger()) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {
        this.fallbackVibrate(36);
      });
      this.isSupported = true;
    } catch {
      this.fallbackVibrate(36);
    }
  }

  /**
   * Notification success vibration (e.g. downloaded song, applied preset)
   */
  public async notificationSuccess(): Promise<void> {
    if (!this.canTrigger()) return;
    try {
      await Haptics.notification({ type: NotificationType.Success }).catch(() => {
        this.fallbackVibrate([15, 60, 20]);
      });
      this.isSupported = true;
    } catch {
      this.fallbackVibrate([15, 60, 20]);
    }
  }

  /**
   * Notification warning vibration (e.g. storage low, non-lossless fallback)
   */
  public async notificationWarning(): Promise<void> {
    if (!this.canTrigger()) return;
    try {
      await Haptics.notification({ type: NotificationType.Warning }).catch(() => {
        this.fallbackVibrate([25, 40, 25]);
      });
      this.isSupported = true;
    } catch {
      this.fallbackVibrate([25, 40, 25]);
    }
  }

  /**
   * Notification error vibration
   */
  public async notificationError(): Promise<void> {
    if (!this.canTrigger()) return;
    try {
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {
        this.fallbackVibrate([40, 40, 40, 40, 40]);
      });
      this.isSupported = true;
    } catch {
      this.fallbackVibrate([40, 40, 40, 40, 40]);
    }
  }

  /**
   * Selection changed haptic
   */
  public async selection(): Promise<void> {
    if (!this.canTrigger()) return;
    try {
      await Haptics.selectionChanged().catch(() => {
        this.fallbackVibrate(8);
      });
      this.isSupported = true;
    } catch {
      this.fallbackVibrate(8);
    }
  }

  private fallbackVibrate(pattern: number | number[]): void {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate?.(pattern as any);
      } catch {}
    }
  }
}

export const haptic = new HapticService();
