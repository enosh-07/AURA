import { PLATFORM, isCapacitor } from '../platform/platform';
import {
  NativeBackend,
  AppPermissionsStatus,
  AuraPermissionType,
} from '../platform/nativeBackend';

export const PERMISSIONS_ONBOARDING_KEY = 'aura_permissions_onboarding_completed_v1';
export const OPEN_PERMISSIONS_MODAL_EVENT = 'aura:open-permissions-setup';

const DEFAULT_GRANTED_STATUS: AppPermissionsStatus = {
  notifications: true,
  storage: true,
  bluetooth: true,
  batteryUnrestricted: true,
  apiLevel: 0,
};

export function hasCompletedPermissionsOnboarding(): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    return localStorage.getItem(PERMISSIONS_ONBOARDING_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPermissionsOnboardingCompleted(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PERMISSIONS_ONBOARDING_KEY, '1');
  } catch {}
}

export function resetPermissionsOnboarding(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(PERMISSIONS_ONBOARDING_KEY);
  } catch {}
}

export function isAndroidNativeRuntime(): boolean {
  return isCapacitor && PLATFORM === 'android';
}

export async function getAppPermissionsStatus(): Promise<AppPermissionsStatus> {
  if (!isAndroidNativeRuntime()) {
    return { ...DEFAULT_GRANTED_STATUS };
  }
  try {
    return await NativeBackend.getAppPermissionsStatus();
  } catch (err) {
    console.warn('[PermissionsService] getAppPermissionsStatus failed:', err);
    return { ...DEFAULT_GRANTED_STATUS };
  }
}

export async function requestAppPermission(
  type: AuraPermissionType
): Promise<{ granted: boolean; status: AppPermissionsStatus }> {
  if (!isAndroidNativeRuntime()) {
    return { granted: true, status: { ...DEFAULT_GRANTED_STATUS } };
  }
  try {
    return await NativeBackend.requestAppPermission({ type });
  } catch (err) {
    console.warn(`[PermissionsService] requestAppPermission(${type}) failed:`, err);
    const status = await getAppPermissionsStatus();
    return { granted: false, status };
  }
}

export async function openAppSystemSettings(): Promise<void> {
  if (!isAndroidNativeRuntime()) return;
  try {
    await NativeBackend.openAppSystemSettings();
  } catch (err) {
    console.warn('[PermissionsService] openAppSystemSettings failed:', err);
  }
}

export async function shouldShowPermissionsOnboarding(): Promise<boolean> {
  if (!isAndroidNativeRuntime()) return false;
  if (hasCompletedPermissionsOnboarding()) return false;
  const status = await getAppPermissionsStatus();
  return (
    !status.storage ||
    !status.notifications ||
    !status.batteryUnrestricted ||
    !status.bluetooth
  );
}

export function triggerPermissionsSetupModal(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_PERMISSIONS_MODAL_EVENT));
  }
}
