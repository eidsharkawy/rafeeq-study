/**
 * Pure logic for the local daily reminder (phase 5).
 *
 * This is deliberately NOT a push notification: there is no VAPID/push server,
 * so the reminder can only fire while the app/PWA is open (scheduled timer)
 * or right when it is opened after the chosen time. The UI says so plainly.
 */

export const DEFAULT_REMINDER_TIME = "17:00";

/** "HH:MM" -> minutes since midnight, or null when malformed. */
export function reminderMinutes(time: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((time || "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function shouldShowReminder(input: {
  enabled: boolean;
  permission: string; // Notification.permission
  nowMinutes: number;
  time: string;
  lastShownDay: string; // local day key, "" when never shown
  today: string;
  dueCount: number; // items waiting in today's review; -1 = unknown
}): boolean {
  if (!input.enabled || input.permission !== "granted") return false;
  if (input.lastShownDay === input.today) return false;
  if (input.dueCount === 0) return false; // nothing to review: stay quiet
  const at = reminderMinutes(input.time);
  if (at === null) return false;
  return input.nowMinutes >= at;
}

/** Milliseconds from `now` until today's reminder time, or null if it already passed. */
export function msUntilReminder(now: Date, time: string): number | null {
  const at = reminderMinutes(time);
  if (at === null) return null;
  const target = new Date(now);
  target.setHours(Math.floor(at / 60), at % 60, 0, 0);
  const diff = target.getTime() - now.getTime();
  return diff > 0 ? diff : null;
}
