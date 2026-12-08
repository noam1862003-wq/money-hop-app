export type NotificationAccess = {
  /** OS notifications are actually on (runtime permission + areNotificationsEnabled). */
  enabled: boolean;
  /** A system permission dialog can still be shown (not yet blocked or disabled in Settings). */
  canPrompt: boolean;
};

/** Pure helper used by the launch gate and unit tests. */
export function interpretNotificationAccess(p: {
  status: string;
  granted: boolean;
  canAskAgain: boolean;
}): NotificationAccess {
  const enabled = p.status === 'granted';
  // If the runtime permission is already granted but notifications were disabled
  // in system settings, `granted` is true and a new prompt will not appear.
  const canPrompt = !enabled && p.canAskAgain && !p.granted;
  return { enabled, canPrompt };
}
