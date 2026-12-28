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

export const INITIAL_TODOS: TodoItem[] = [
  {
    id: 'todo-1',
    title: 'Review biology flashcards 🌸',
    completed: false,
    category: 'Study',
    priority: 'high',
    dueTime: '16:00',
    createdAt: Date.now() - 3600000,
  },
  {
    id: 'todo-2',
    title: 'Finish algebra worksheet problems',
    completed: false,
    category: 'Homework',
    priority: 'medium',
    dueTime: '18:30',
    createdAt: Date.now() - 2600000,
  },
  {
    id: 'todo-3',
    title: 'Drink 2 glasses of warm tea or water',
    completed: true,
    category: 'Self-care',
    priority: 'low',
    createdAt: Date.now() - 1600000,
  },
];

export const INITIAL_REMINDERS: DailyReminder[] = [
  {
    id: 'rem-1',
    title: 'Morning stretch & water',
    time: '08:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    enabled: true,
    note: 'Start your day cozy & hydrated',
    emoji: '🌸',
    color: 'sakura',
  },
  {
    id: 'rem-2',
    title: 'Afternoon deep study check-in',
    time: '15:30',
    days: [1, 2, 3, 4, 5],
    enabled: true,
    note: 'Turn on Lo-fi music and start a 25m timer',
    emoji: '🍵',
    color: 'mint',
  },
  {
    id: 'rem-3',
    title: 'Pack bag & plan tomorrow',
    time: '21:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    enabled: true,
    note: 'Check tomorrow’s timetable before bed',
    emoji: '🌙',
    color: 'lavender',
  },
];

export const INITIAL_TIMETABLE: TimetableBlock[] = [
  {
    id: 'tt-1',
    subject: 'Mathematics',
    day: 1,
    startTime: '09:00',
    endTime: '10:15',
    room: 'Room 204',
    color: 'sakura',
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    emoji: '📐',
  },
  {
    id: 'tt-2',
    subject: 'Biology Lab',
    day: 1,
    startTime: '11:00',
    endTime: '12:30',
    room: 'Lab B',
    color: 'mint',
    reminderEnabled: true,
    reminderMinutesBefore: 15,
    emoji: '🌿',
  },
  {
    id: 'tt-3',
    subject: 'Literature Essay',
    day: 2,
    startTime: '10:00',
    endTime: '11:15',
    room: 'Library Cozy Corner',
    color: 'lavender',
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    emoji: '📖',
  },
  {
    id: 'tt-4',
    subject: 'Chemistry Review',
    day: 3,
    startTime: '14:00',
    endTime: '15:30',
    room: 'Room 108',
    color: 'peach',
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    emoji: '🧪',
  },
  {
    id: 'tt-5',
    subject: 'History Seminar',
    day: 4,
    startTime: '09:30',
    endTime: '11:00',
    room: 'Hall A',
    color: 'butter',
    reminderEnabled: true,
    reminderMinutesBefore: 15,
    emoji: '🏛️',
  },
  {
    id: 'tt-6',
    subject: 'Art & Design Studio',
    day: 5,
    startTime: '13:30',
    endTime: '15:00',
    room: 'Studio 3',
    color: 'sky',
    reminderEnabled: true,
    reminderMinutesBefore: 5,
    emoji: '🎨',
  },
  {
    id: 'tt-7',
    subject: 'Cozy Self-Study',
    day: new Date().getDay(),
    startTime: '17:00',
    endTime: '18:00',
    room: 'My Desk',
    color: 'sakura',
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    emoji: '🎀',
  },
];

export const INITIAL_EVENTS: PlannerEvent[] = [
  {
    id: 'ev-1',
    date: todayISO(),
    title: 'Organize study desk & notes',
    time: '16:30',
    notes: 'Fresh stationery & pastel highlighters',
    color: 'sakura',
    completed: false,
  },
  {
    id: 'ev-2',
    date: addDaysISO(2),
    title: 'Math quiz practice test',
    time: '10:00',
    notes: 'Chapters 4 and 5',
    color: 'lavender',
    completed: false,
  },
  {
    id: 'ev-3',
    date: addDaysISO(5),
    title: 'Monthly self-care & library day',
    time: '14:00',
    color: 'mint',
    completed: false,
  },
];

export const INITIAL_GOALS: MonthlyGoal[] = [
  { id: 'g-1', month: monthISO(), title: 'Complete 20 cozy focus timer sessions', completed: false },
  { id: 'g-2', month: monthISO(), title: 'Finish reading 1 study or hobby book', completed: false },
  { id: 'g-3', month: monthISO(), title: 'Stay consistent with weekly timetable', completed: true },
];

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
