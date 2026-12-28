import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { DailyReminder, TimetableBlock } from '../types';

function hashToId(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash % 900000) + 1000;
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted';
    }
    if ('Notification' in window) {
      if (Notification.permission === 'granted') return true;
      if (Notification.permission === 'denied') return false;
      const perm = await Notification.requestPermission();
      return perm === 'granted';
    }
  } catch {
    // ignore
  }
  return false;
}

export async function showBrowserNotification(title: string, body: string) {
  if (Capacitor.isNativePlatform()) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const options: NotificationOptions = {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag: `sakura-${Date.now()}`,
    requireInteraction: false,
  };

  // Android Chrome & installed PWAs require ServiceWorkerRegistration.showNotification()
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          ...options,
          vibrate: [180, 90, 180],
        } as NotificationOptions & { vibrate?: number[] });
        return;
      }
    }
  } catch {
    // fallback below
  }

  // Fallback for desktop browsers without an active service worker
  try {
    new Notification(title, options);
  } catch {
    // ignore on platforms that forbid the Notification constructor
  }
}

/**
 * Syncs Daily Reminders & Timetable-based Reminders into native Android Local Notifications
 * when running inside Capacitor Android. Gracefully no-ops in regular browsers (where our
 * live in-app scheduler handles alerts + chimes + web Notification API).
 */
export async function syncNativeNotifications(
  dailyReminders: DailyReminder[],
  timetable: TimetableBlock[]
) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    // Ensure a high-importance channel exists so Android 8+ shows heads-up banners with sound
    await LocalNotifications.createChannel({
      id: 'sakura-reminders',
      name: 'Sakura Study Reminders',
      description: 'Daily and timetable-synced study alerts',
      importance: 5,
      visibility: 1,
      vibration: true,
    }).catch(() => {});

    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({ notifications: pending.notifications });
    }

    const notifications: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];

    // Daily recurring reminders (Capacitor weekday: 1=Sun .. 7=Sat)
    for (const rem of dailyReminders) {
      if (!rem.enabled) continue;
      const [hour, minute] = rem.time.split(':').map(Number);
      for (const day of rem.days) {
        notifications.push({
          id: hashToId(`daily-${rem.id}-${day}`),
          title: `${rem.emoji} ${rem.title}`,
          body: rem.note || 'Daily Sakura Study reminder',
          channelId: 'sakura-reminders',
          schedule: {
            on: { weekday: day + 1, hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        });
      }
    }

    // Timetable-synced reminders
    for (const block of timetable) {
      if (!block.reminderEnabled) continue;
      const [h, m] = block.startTime.split(':').map(Number);
      let totalMin = h * 60 + m - block.reminderMinutesBefore;
      let weekday = block.day;
      if (totalMin < 0) {
        totalMin += 1440;
        weekday = (weekday + 6) % 7;
      }
      const hour = Math.floor(totalMin / 60);
      const minute = totalMin % 60;
      const lead =
        block.reminderMinutesBefore === 0
          ? 'is starting now!'
          : `starts in ${block.reminderMinutesBefore} min`;
      notifications.push({
        id: hashToId(`tt-${block.id}`),
        title: `${block.emoji} ${block.subject} ${lead}`,
        body: block.room ? `${block.startTime}–${block.endTime} · ${block.room}` : `${block.startTime}–${block.endTime}`,
        channelId: 'sakura-reminders',
        schedule: {
          on: { weekday: weekday + 1, hour, minute },
          repeats: true,
          allowWhileIdle: true,
        },
      });
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // Gracefully fail if notifications unavailable
  }
}

export function subtractMinutes(timeHHMM: string, mins: number): { time: string; dayOffset: number } {
  const [h, m] = timeHHMM.split(':').map(Number);
  let total = h * 60 + m - mins;
  let dayOffset = 0;
  if (total < 0) {
    total += 1440;
    dayOffset = -1;
  }
  const nh = String(Math.floor(total / 60)).padStart(2, '0');
  const nm = String(total % 60).padStart(2, '0');
  return { time: `${nh}:${nm}`, dayOffset };
}

export function formatTime12h(timeHHMM: string): string {
  const [hRaw, mRaw] = timeHHMM.split(':').map(Number);
  if (Number.isNaN(hRaw) || Number.isNaN(mRaw)) return timeHHMM;
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h}:${String(mRaw).padStart(2, '0')} ${period}`;
}

export function getMinutesUntilOccurrence(dayOfWeek: number, timeHHMM: string, now = new Date()): number {
  const [h, m] = timeHHMM.split(':').map(Number);
  const currentDay = now.getDay();
  const currentTotalMin = now.getHours() * 60 + now.getMinutes();
  const targetTotalMin = h * 60 + m;

  let dayDiff = (dayOfWeek - currentDay + 7) % 7;
  let diff = dayDiff * 1440 + (targetTotalMin - currentTotalMin);
  if (diff < 0) diff += 7 * 1440;
  return diff;
}

export function formatDurationShort(mins: number): string {
  if (mins <= 0) return 'Now';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${d}d ${rh}h` : `${d}d`;
}
