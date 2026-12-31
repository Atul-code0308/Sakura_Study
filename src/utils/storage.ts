import { DailyReminder, MonthlyGoal, PlannerEvent, TimetableBlock, TodoItem } from '../types';

export function todayISO(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function monthISO(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function addDaysISO(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return todayISO(d);
}

// Start completely clean with no demo data!
export const INITIAL_TODOS: TodoItem[] = [];
export const INITIAL_REMINDERS: DailyReminder[] = [];
export const INITIAL_TIMETABLE: TimetableBlock[] = [];
export const INITIAL_EVENTS: PlannerEvent[] = [];
export const INITIAL_GOALS: MonthlyGoal[] = [];

const DEMO_IDS: Record<string, Set<string>> = {
  sakura_todos: new Set(['todo-1', 'todo-2', 'todo-3']),
  sakura_reminders: new Set(['rem-1', 'rem-2', 'rem-3']),
  sakura_timetable: new Set(['tt-1', 'tt-2', 'tt-3', 'tt-4', 'tt-5', 'tt-6', 'tt-7']),
  sakura_events: new Set(['ev-1', 'ev-2', 'ev-3']),
  sakura_goals: new Set(['g-1', 'g-2', 'g-3']),
};

/**
 * One-time migration that removes previously seeded demo items while keeping
 * any tasks, classes, reminders, events, or goals the user created themselves.
 */
export function purgeLegacyDemoDataOnce() {
  try {
    if (localStorage.getItem('sakura_demo_cleared_v1')) return;
    for (const [key, idSet] of Object.entries(DEMO_IDS)) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const filtered = list.filter((item) => !item || !idSet.has(item.id));
        localStorage.setItem(key, JSON.stringify(filtered));
      }
    }
    localStorage.setItem('sakura_demo_cleared_v1', '1');
  } catch {
    // ignore storage errors
  }
}

export function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveStorage<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}
