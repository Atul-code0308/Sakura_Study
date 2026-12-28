import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  ALERT_SOUNDS,
  AlertSoundId,
  AppSettings,
  DEFAULT_SETTINGS,
  DailyReminder,
  TimetableBlock,
} from '../types';

const TIMER_NOTIF_ID = 999001;
const TEST_NOTIF_ID = 999002;

function hashToId(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash % 900000) + 1000;
}

export async function checkNotificationPermission(): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await LocalNotifications.checkPermissions();
      return res.display === 'granted';
    }
    if ('Notification' in window) {
      return Notification.permission === 'granted';
    }
  } catch {
    // ignore
  }
  return false;
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await LocalNotifications.requestPermissions();
      if (res.display === 'granted') {
        await ensureAlertChannels(DEFAULT_SETTINGS.vibration);
        return true;
      }
      return false;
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

export async function requestExactAlarmPermissionIfNeeded(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const status = await LocalNotifications.checkExactNotificationSetting();
    if (status.exact_alarm === 'granted') return true;
    const updated = await LocalNotifications.changeExactNotificationSetting();
    return updated.exact_alarm === 'granted';
  } catch {
    return true;
  }
}

/**
 * Android 8+ locks each channel's sound when first created, so we register one
 * high-importance channel per selectable sound. Switching sound in Settings
 * immediately routes new scheduled alarms to that channel!
 */
export async function ensureAlertChannels(vibration = true) {
  if (!Capacitor.isNativePlatform()) return;
  for (const id of Object.keys(ALERT_SOUNDS) as AlertSoundId[]) {
    const meta = ALERT_SOUNDS[id];
    await LocalNotifications.createChannel({
      id: meta.channelId,
      name: `Sakura — ${meta.label}`,
      description: meta.desc,
      importance: 5,
      visibility: 1,
      vibration,
      ...(meta.file ? { sound: meta.file } : {}),
    }).catch(() => {});
  }
}

export function getChannelForSound(soundId: AlertSoundId): { channelId: string; sound?: string } {
  const meta = ALERT_SOUNDS[soundId] || ALERT_SOUNDS.cozy_alarm;
  return {
    channelId: meta.channelId,
    ...(meta.file ? { sound: meta.file } : {}),
  };
}

export async function scheduleTimerNotification(
  remainingSec: number,
  isBreak: boolean,
  settings: Pick<AppSettings, 'alertSound' | 'vibration'> = DEFAULT_SETTINGS
) {
  if (!Capacitor.isNativePlatform() || remainingSec <= 0) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await ensureAlertChannels(settings.vibration);
    await LocalNotifications.cancel({ notifications: [{ id: TIMER_NOTIF_ID }] }).catch(() => {});
    const fireAt = new Date(Date.now() + remainingSec * 1000);
    const ch = getChannelForSound(settings.alertSound);
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TIMER_NOTIF_ID,
          title: isBreak ? '✨ Break finished!' : '🌸 Focus session complete!',
          body: isBreak ? 'Ready to blossom back into focus?' : 'Great job! Take a cozy little break.',
          channelId: ch.channelId,
          sound: ch.sound,
          schedule: {
            at: fireAt,
            allowWhileIdle: true,
          },
        },
      ],
    });
  } catch {
    // ignore
  }
}

export async function cancelTimerNotification() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: TIMER_NOTIF_ID }] });
  } catch {
    // ignore
  }
}

export async function scheduleBackgroundTestNotification(
  settings: Pick<AppSettings, 'alertSound' | 'vibration'> = DEFAULT_SETTINGS
): Promise<'native' | 'web' | 'denied'> {
  const granted = await requestNotificationPermission();
  if (!granted) return 'denied';

  if (Capacitor.isNativePlatform()) {
    await ensureAlertChannels(settings.vibration);
    await requestExactAlarmPermissionIfNeeded();
    await LocalNotifications.cancel({ notifications: [{ id: TEST_NOTIF_ID }] }).catch(() => {});
    const ch = getChannelForSound(settings.alertSound);
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIF_ID,
          title: '🐼 Sakura Study Alarm Test',
          body: `Playing ${ALERT_SOUNDS[settings.alertSound].label}! Closed-app alerts work!`,
          channelId: ch.channelId,
          sound: ch.sound,
          schedule: {
            at: new Date(Date.now() + 10 * 1000),
            allowWhileIdle: true,
          },
        },
      ],
    });
    return 'native';
  }

  window.setTimeout(() => {
    void showBrowserNotification(
      '🐼 Sakura Study Test Alert',
      'Browser notification fired! For closed-app loud alarms, use the Android APK.',
      settings.vibration
    );
  }, 10 * 1000);
  return 'web';
}

export async function showBrowserNotification(title: string, body: string, vibration = true) {
  if (Capacitor.isNativePlatform()) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const options: NotificationOptions = {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: `sakura-${Date.now()}`,
    requireInteraction: false,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          ...options,
          ...(vibration ? { vibrate: [220, 100, 220] } : {}),
        } as NotificationOptions & { vibrate?: number[] });
        return;
      }
    }
  } catch {
    // fallback below
  }

  try {
    new Notification(title, options);
  } catch {
    // ignore
  }
}

/**
 * Syncs Daily Reminders & Timetable-based Reminders into native Android Local Notifications
 * using the user's selected loud notification sound channel.
 */
export async function syncNativeNotifications(
  dailyReminders: DailyReminder[],
  timetable: TimetableBlock[],
  settings: Pick<AppSettings, 'alertSound' | 'vibration'> = DEFAULT_SETTINGS
) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    await ensureAlertChannels(settings.vibration);

    const pending = await LocalNotifications.getPending();
    const toCancel = pending.notifications.filter(
      (n) => n.id !== TIMER_NOTIF_ID && n.id !== TEST_NOTIF_ID
    );
    if (toCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: toCancel });
    }

    const ch = getChannelForSound(settings.alertSound);
    const notifications: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];

    for (const rem of dailyReminders) {
      if (!rem.enabled) continue;
      const [hour, minute] = rem.time.split(':').map(Number);
      for (const day of rem.days) {
        notifications.push({
          id: hashToId(`daily-${rem.id}-${day}`),
          title: `${rem.emoji} ${rem.title}`,
          body: rem.note || 'Daily Sakura Study reminder',
          channelId: ch.channelId,
          sound: ch.sound,
          schedule: {
            on: { weekday: day + 1, hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        });
      }
    }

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
        channelId: ch.channelId,
        sound: ch.sound,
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
    // ignore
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
