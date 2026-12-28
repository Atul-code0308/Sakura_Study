export type TabId = 'home' | 'focus' | 'tasks' | 'plan' | 'timetable';

export type Priority = 'low' | 'medium' | 'high';
export type TodoCategory = 'Study' | 'Homework' | 'Self-care' | 'Personal';

export interface TodoItem {
  id: string;
  title: string;
  completed: boolean;
  category: TodoCategory;
  priority: Priority;
  dueTime?: string;
  createdAt: number;
}

export interface DailyReminder {
  id: string;
  title: string;
  time: string; // HH:MM
  days: number[]; // 0=Sun..6=Sat
  enabled: boolean;
  note?: string;
  emoji: string;
  color: PastelColor;
}

export type PastelColor = 'sakura' | 'lavender' | 'peach' | 'mint' | 'butter' | 'sky';

export interface TimetableBlock {
  id: string;
  subject: string;
  day: number; // 0=Sun..6=Sat
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  room?: string;
  color: PastelColor;
  reminderEnabled: boolean;
  reminderMinutesBefore: number; // 0, 5, 10, 15, 30
  emoji: string;
}

export interface PlannerEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  time?: string;
  notes?: string;
  color: PastelColor;
  completed: boolean;
}

export interface MonthlyGoal {
  id: string;
  month: string; // YYYY-MM
  title: string;
  completed: boolean;
}

export interface LapRecord {
  id: number;
  elapsedMs: number;
  lapMs: number;
}

export interface ActiveAlert {
  id: string;
  title: string;
  subtitle: string;
  source: 'timer' | 'daily' | 'timetable';
  timestamp: number;
}

export interface SoundLayers {
  lofi: number;
  rain: number;
  fireplace: number;
  brownNoise: number;
  wind: number;
  cafe: number;
}

export type MascotMood = 'happy' | 'studying' | 'sleepy' | 'cheering' | 'alert';

export const PASTEL_PALETTE: Record<
  PastelColor,
  { bg: string; border: string; text: string; dot: string; label: string }
> = {
  sakura: { bg: '#FFE5EC', border: '#FFB3C6', text: '#8C3352', dot: '#FF8FAB', label: 'Sakura' },
  lavender: { bg: '#EDE4FF', border: '#C8B6FF', text: '#4E378A', dot: '#A78BFA', label: 'Lavender' },
  peach: { bg: '#FFECDB', border: '#FFCAA0', text: '#8A4A22', dot: '#FFA86B', label: 'Peach' },
  mint: { bg: '#E0F5EE', border: '#A8DEC9', text: '#246B55', dot: '#6CC4A1', label: 'Mint' },
  butter: { bg: '#FFF6D6', border: '#F5DA82', text: '#7C6218', dot: '#F4C44E', label: 'Butter' },
  sky: { bg: '#E2F1FF', border: '#A8D4FF', text: '#24588A', dot: '#74B9FF', label: 'Sky' },
};

export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_NAMES_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
