import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

const mem = new Map<string, string>();
if (typeof globalThis.localStorage === 'undefined') {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => mem.set(k, String(v)),
    removeItem: (k: string) => mem.delete(k),
    clear: () => mem.clear(),
    key: (i: number) => Array.from(mem.keys())[i] ?? null,
    get length() {
      return mem.size;
    },
  });
}

import {
  PERMISSIONS_ONBOARDING_KEY,
  hasCompletedPermissionsOnboarding,
  markPermissionsOnboardingCompleted,
  resetPermissionsOnboarding,
  getAppPermissionsStatus,
} from '../src/services/permissionsService';

describe('AURA Fresh-Install Permissions Access & Onboarding', () => {
  beforeEach(() => {
    mem.clear();
  });

  it('1. Tracks first-install permissions onboarding flag accurately in localStorage', () => {
    expect(hasCompletedPermissionsOnboarding()).toBe(false);
    markPermissionsOnboardingCompleted();
    expect(localStorage.getItem(PERMISSIONS_ONBOARDING_KEY)).toBe('1');
    expect(hasCompletedPermissionsOnboarding()).toBe(true);
    resetPermissionsOnboarding();
    expect(hasCompletedPermissionsOnboarding()).toBe(false);
  });

  it('2. Resolves gracefully to granted defaults in non-Android test/web runtimes', async () => {
    const status = await getAppPermissionsStatus();
    expect(status.storage).toBe(true);
    expect(status.notifications).toBe(true);
    expect(status.batteryUnrestricted).toBe(true);
    expect(status.bluetooth).toBe(true);
  });

  it('3. Verifies AndroidManifest, AuraBackendPlugin, Shell, and OnboardingModal declare Storage, Notifications, Battery & Bluetooth', () => {
    const manifestPath = path.resolve(__dirname, '../android/app/src/main/AndroidManifest.xml');
    const manifest = fs.readFileSync(manifestPath, 'utf8');
    expect(manifest).toContain('android.permission.POST_NOTIFICATIONS');
    expect(manifest).toContain('android.permission.READ_MEDIA_AUDIO');
    expect(manifest).toContain('android.permission.READ_EXTERNAL_STORAGE');
    expect(manifest).toContain('android.permission.BLUETOOTH_CONNECT');
    expect(manifest).toContain('android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');

    const pluginPath = path.resolve(__dirname, '../android/app/src/main/java/com/aura/app/AuraBackendPlugin.java');
    const pluginSource = fs.readFileSync(pluginPath, 'utf8');
    expect(pluginSource).toContain('getAppPermissionsStatus');
    expect(pluginSource).toContain('requestAppPermission');
    expect(pluginSource).toContain('ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');

    const modalPath = path.resolve(__dirname, '../src/components/common/PermissionsOnboardingModal.tsx');
    const modalSource = fs.readFileSync(modalPath, 'utf8');
    expect(modalSource).toContain('Music & Storage Access');
    expect(modalSource).toContain('Notifications & Lock Screen');
    expect(modalSource).toContain('Unrestricted Background Battery');
    expect(modalSource).toContain('Bluetooth Audio & Headsets');
  });
});
