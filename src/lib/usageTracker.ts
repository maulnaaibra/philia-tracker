import { registerPlugin } from '@capacitor/core';

interface UsageTrackerPlugin {
  hasUsageAccess(): Promise<{ granted: boolean }>;
  openUsageSettings(): Promise<void>;
  startTracking(options: {
    token: string;
    supabaseUrl: string;
    anonKey: string;
    userId: string;
  }): Promise<void>;
  stopTracking(): Promise<void>;
  getStatus(): Promise<{ granted: boolean; enabled: boolean }>;
}

export const UsageTracker = registerPlugin<UsageTrackerPlugin>('UsageTracker');

export function isAndroidNative(): boolean {
  const capacitor = (
    window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }
  ).Capacitor;
  return Boolean(
    capacitor?.isNativePlatform?.() && capacitor?.getPlatform?.() === 'android'
  );
}
