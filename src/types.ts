export type TabId = 'home' | 'focus' | 'tasks' | 'notes' | 'plan' | 'timetable' | 'settings';

export type PaperStyle = 'plain' | 'lined' | 'dotted' | 'grid';
export type NoteToolMode = 'type' | 'pen' | 'fountain' | 'highlighter' | 'shape' | 'lasso' | 'eraser';
export type ShapeKind = 'line' | 'rect' | 'circle';

/** A single captured stylus/mouse/touch point in normalized A4 coordinates (x/y in 0..1 of page width/height, p = pressure, t = tilt 0..1) */
export interface InkPoint {
  x: number;
  y: number;
  p: number;
  t?: number;
}

/** Vector stroke stored directly in IndexedDB so ink stays razor-sharp at any zoom or rotation! */
export interface InkStroke {
  id: string;
  tool: 'pen' | 'fountain' | 'highlighter';
  color: string;
  size: number;
  points: InkPoint[];
}

/** Vector snapped shape (normalized 0..1 coordinates) */
export interface NoteShape {
  id: string;
  kind: ShapeKind;
  color: string;
  size: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Draggable cute sticker (normalized 0..1 coordinates) */
export interface NoteSticker {
  id: string;
  emoji: string;
  x: number;
  y: number;
  scale?: number;
}

export interface NoteVoiceMemo {
  id: string;
  label: string;
  durationSec: number;
  dataUrl: string;
  createdAt: number;
}

export interface NotePage {
  id: string;
  html: string;
  strokes: InkStroke[];
  shapes?: NoteShape[];
  stickers?: NoteSticker[];
  /** Optional rendered PDF slide background image (data URL, legacy pre-rendered PDFs) */
  bgImage?: string;
  /** 1-indexed PDF page number when rendered on-demand from IndexedDB raw pdf_blobs store */
  pdfPageNum?: number;
  /** Natural width/height aspect ratio of bgImage/pdfPage so PDF pages fit edge-to-edge */
  bgAspect?: number;
}

export interface StudyNote {
  id: string;
  title: string;
  folder: string;
  color: PastelColor;
  paper: PaperStyle;
  pinned: boolean;
  darkPaper?: boolean;
  linkedSubject?: string;
  isPdf?: boolean;
  /** True when the original raw PDF binary is stored in IndexedDB pdf_blobs (lazy on-demand!) */
  hasPdfBlob?: boolean;
  /** Cached total page count for fast library display */
  pdfPageCount?: number;
  memos?: NoteVoiceMemo[];
  pages: NotePage[];
  createdAt: number;
  updatedAt: number;
}

export type ThemeId = 'sakura' | 'matcha' | 'lavender' | 'peach';

export type AlertSoundId = 'sakura_chime' | 'cozy_alarm' | 'panda_bell' | 'system';

export type AiModelId = 'gemini-3.5-flash-lite' | 'gemini-3.6-flash';

export const AI_MODELS: Record<AiModelId, { label: string; desc: string; defaultDailyLimit: number }> = {
  'gemini-3.5-flash-lite': {
    label: 'Gemini 3.5 Flash-Lite',
    desc: 'Fastest & highest free allowance',
    defaultDailyLimit: 250,
  },
  'gemini-3.6-flash': {
    label: 'Gemini 3.6 Flash',
    desc: 'Smarter reasoning & vision',
    defaultDailyLimit: 100,
  },
};

export interface AiUsageStats {
  date: string; // YYYY-MM-DD
  requestsToday: number;
  tokensToday: number;
  minuteTimestamps: number[];
  rateLimitedUntil: number | null;
  lastOkAt: number | null;
  lastError: string | null;
}

export interface AppSettings {
  nickname: string;
  theme: ThemeId;
  alertSound: AlertSoundId;
  chimeVolume: number; // 0.1 to 1.0 (default 0.85 - boosted!)
  vibration: boolean;
  showPetals: boolean;
  bounceMascot: boolean;
  defaultFocusMin: number;
  defaultBreakMin: number;
  defaultLeadMinutes: number;
  geminiApiKey: string;
  aiModel: AiModelId;
  aiDailyLimit: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  nickname: '',
  theme: 'sakura',
  alertSound: 'cozy_alarm',
  chimeVolume: 0.85,
  vibration: true,
  showPetals: true,
  bounceMascot: true,
  defaultFocusMin: 25,
  defaultBreakMin: 5,
  defaultLeadMinutes: 10,
  geminiApiKey: '',
  aiModel: 'gemini-3.5-flash-lite',
  aiDailyLimit: 250,
};

export const THEME_META: Record<
  ThemeId,
  { label: string; emoji: string; preview: string; desc: string }
> = {
  sakura: { label: 'Pastel Sakura', emoji: '🌸', preview: 'linear-gradient(135deg, #FFB3C6, #EDE4FF)', desc: 'Blush pink & lavender' },
  matcha: { label: 'Matcha Cafe', emoji: '🍵', preview: 'linear-gradient(135deg, #A8DEC9, #FFF3DC)', desc: 'Sage green & oat latte' },
  lavender: { label: 'Starry Lavender', emoji: '🌙', preview: 'linear-gradient(135deg, #C8B6FF, #FFF5CC)', desc: 'Soft lilac & buttercream' },
  peach: { label: 'Peach Milk', emoji: '🍑', preview: 'linear-gradient(135deg, #FFC4A3, #FFF4E6)', desc: 'Warm peach & vanilla' },
};

export const ALERT_SOUNDS: Record<
  AlertSoundId,
  { label: string; emoji: string; desc: string; file?: string; channelId: string }
> = {
  cozy_alarm: {
    label: 'Cozy Alarm (Loud)',
    emoji: '⏰',
    desc: '4.6s unmistakable melody',
    file: 'cozy_alarm.wav',
    channelId: 'sakura-reminders-alarm',
  },
  sakura_chime: {
    label: 'Sakura Chime',
    emoji: '🎵',
    desc: '3.4s bright music box',
    file: 'sakura_chime.wav',
    channelId: 'sakura-reminders-chime',
  },
  panda_bell: {
    label: 'Panda Bell',
    emoji: '🔔',
    desc: '2.8s crisp double bell',
    file: 'panda_bell.wav',
    channelId: 'sakura-reminders-bell',
  },
  system: {
    label: 'System Default',
    emoji: '📱',
    desc: 'Your phone’s default tone',
    channelId: 'sakura-reminders-system',
  },
};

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
  whiteNoise: number;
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
