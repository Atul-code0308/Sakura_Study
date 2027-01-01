import React from 'react';
import { Play, Pause, Timer, Music, CheckSquare, BellRing, CalendarDays, Watch, BookOpen, Sparkles } from 'lucide-react';
import { DailyReminder, PASTEL_PALETTE, TabId, TimetableBlock, TodoItem } from '../types';
import { formatDurationShort, formatTime12h, getMinutesUntilOccurrence, subtractMinutes } from '../utils/notifications';
import { MochiMascot } from './MochiMascot';
import { FocusSubTab } from './FocusHub';

interface HomeDashboardProps {
  nickname: string;
  nowTick: Date;
  todos: TodoItem[];
  timetable: TimetableBlock[];
  reminders: DailyReminder[];
  timerRemainingSec: number;
  timerRunning: boolean;
  timerSessionsToday: number;
  musicPlaying: boolean;
  onNavigate: (tab: TabId, focusSub?: FocusSubTab) => void;
  onToggleMusic: () => void;
  onToggleTimer: () => void;
}

function formatTimerShort(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  nickname,
  nowTick,
  todos,
  timetable,
  reminders,
  timerRemainingSec,
  timerRunning,
  timerSessionsToday,
  musicPlaying,
  onNavigate,
  onToggleMusic,
  onToggleTimer,
}) => {
  const hour = nowTick.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Cozy afternoon' : 'Sweet evening';

  const doneTodos = todos.filter((t) => t.completed).length;
  const pctTodos = todos.length > 0 ? Math.round((doneTodos / todos.length) * 100) : 0;

  // Next upcoming timetable alert
  const nextAlert = timetable
    .filter((b) => b.reminderEnabled)
    .map((b) => {
      const sub = subtractMinutes(b.startTime, b.reminderMinutesBefore);
      const alertDay = (b.day + sub.dayOffset + 7) % 7;
      return {
        block: b,
        alertTime: sub.time,
        minsUntil: getMinutesUntilOccurrence(alertDay, sub.time, nowTick),
      };
    })
    .sort((a, b) => a.minsUntil - b.minsUntil)[0];

  const todayBlocks = timetable
    .filter((b) => b.day === nowTick.getDay())
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const activeDailyCount = reminders.filter((r) => r.enabled).length;

  return (
    <div className="fade-in tablet-grid-2">
      {/* Hero Mascot Greeting */}
      <div className="card hero tablet-span-full" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <MochiMascot
          mood={timerRunning ? 'studying' : musicPlaying ? 'sleepy' : 'happy'}
          size={76}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#E06184' }}>
            {nowTick.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
          </div>
          <h2 style={{ margin: '2px 0 4px', fontSize: '1.18rem', fontWeight: 700 }}>
            {greeting}, {nickname.trim() || 'friend'}! 🌸
          </h2>
          <div className="muted" style={{ fontSize: '0.77rem' }}>
            {timerRunning
              ? 'Focusing together right now ✨'
              : `${timerSessionsToday} focus ${timerSessionsToday === 1 ? 'session' : 'sessions'} today · ${todos.length - doneTodos} ${todos.length - doneTodos === 1 ? 'task' : 'tasks'} left`}
          </div>
        </div>
      </div>

      {/* Quick Focus Timer & Study Music Duo */}
      <div className="tablet-span-full" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 11, marginBottom: 14 }}>
        <div
          className="card"
          style={{
            marginBottom: 0,
            padding: 13,
            background: 'linear-gradient(145deg, #FFF0F5, #FFFFFF)',
            cursor: 'pointer',
          }}
          onClick={() => onNavigate('focus', 'timer')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="badge" style={{ fontSize: '0.66rem' }}>
              <Timer size={11} /> Timer
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleTimer();
              }}
              className="icon-btn"
              style={{
                width: 30,
                height: 30,
                borderRadius: 999,
                background: '#FF8FAB',
                color: '#FFFFFF',
                border: 'none',
              }}
              aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
            >
              {timerRunning ? <Pause size={13} /> : <Play size={13} />}
            </button>
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, marginTop: 10, fontVariantNumeric: 'tabular-nums' }}>
            {formatTimerShort(timerRemainingSec)}
          </div>
          <div className="muted" style={{ fontSize: '0.7rem' }}>
            {timerRunning ? 'Ticking...' : 'Tap to focus'}
          </div>
        </div>

        <div
          className="card"
          style={{
            marginBottom: 0,
            padding: 13,
            background: 'linear-gradient(145deg, #F1EAFF, #FFFFFF)',
            cursor: 'pointer',
          }}
          onClick={() => onNavigate('focus', 'music')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="badge lavender" style={{ fontSize: '0.66rem' }}>
              <Music size={11} /> Music
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleMusic();
              }}
              className="icon-btn"
              style={{
                width: 30,
                height: 30,
                borderRadius: 999,
                background: '#A78BFA',
                color: '#FFFFFF',
                border: 'none',
              }}
              aria-label={musicPlaying ? 'Pause study music' : 'Play study music'}
            >
              {musicPlaying ? <Pause size={13} /> : <Play size={13} />}
            </button>
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 700, marginTop: 14 }}>
            {musicPlaying ? 'Lo-fi On ♪' : 'Study Radio'}
          </div>
          <div className="muted" style={{ fontSize: '0.7rem' }}>
            {musicPlaying ? 'Cozy rain & piano' : 'Offline ambient'}
          </div>
        </div>
      </div>

      {/* Next Timetable Alert Card */}
      <div
        className="card"
        style={{ cursor: 'pointer', background: 'linear-gradient(135deg, #FFF7E8, #FFF0F6)' }}
        onClick={() => onNavigate('timetable')}
      >
        <div className="card-title-row" style={{ marginBottom: 7 }}>
          <h3 className="card-title">
            <BellRing size={16} color="#E06184" /> Next Timetable Reminder
          </h3>
          <span className="badge peach">
            {nextAlert ? `in ${formatDurationShort(nextAlert.minsUntil)}` : 'None'}
          </span>
        </div>
        {nextAlert ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 14,
                background: PASTEL_PALETTE[nextAlert.block.color].bg,
                display: 'grid',
                placeItems: 'center',
                fontSize: 19,
              }}
            >
              {nextAlert.block.emoji}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{nextAlert.block.subject}</div>
              <div className="muted" style={{ fontSize: '0.73rem' }}>
                Alert at {formatTime12h(nextAlert.alertTime)} · Class {formatTime12h(nextAlert.block.startTime)}
              </div>
            </div>
          </div>
        ) : (
          <div className="muted">Add a class to your timetable for automatic reminders!</div>
        )}
      </div>

      {/* Today's Tasks Progress */}
      <div className="card" style={{ cursor: 'pointer' }} onClick={() => onNavigate('tasks')}>
        <div className="card-title-row" style={{ marginBottom: 8 }}>
          <h3 className="card-title">
            <CheckSquare size={16} color="#2D8A6B" /> Today’s To-do List
          </h3>
          <span className="badge mint">{doneTodos}/{todos.length}</span>
        </div>
        <div className="progress-track" style={{ marginBottom: 8 }}>
          <div className="progress-fill" style={{ width: `${pctTodos}%` }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {todos.slice(0, 2).map((t) => (
            <div key={t.id} style={{ fontSize: '0.82rem', fontWeight: 600, opacity: t.completed ? 0.55 : 1 }}>
              {t.completed ? '✅' : '🩷'} {t.title}
            </div>
          ))}
          {todos.length === 0 && <div className="muted">Tap to add your first cute task!</div>}
        </div>
      </div>

      {/* Today's Timetable Preview */}
      <div className="card" style={{ cursor: 'pointer' }} onClick={() => onNavigate('timetable')}>
        <div className="card-title-row" style={{ marginBottom: 8 }}>
          <h3 className="card-title">
            <CalendarDays size={16} color="#7B5FC9" /> Today’s Schedule
          </h3>
          <span className="badge lavender">{todayBlocks.length} blocks</span>
        </div>
        {todayBlocks.length === 0 ? (
          <div className="muted">Free day today — time to relax or catch up gently!</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {todayBlocks.slice(0, 3).map((b) => {
              const pal = PASTEL_PALETTE[b.color];
              return (
                <div
                  key={b.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 11px',
                    borderRadius: 14,
                    background: pal.bg,
                    border: `1px solid ${pal.border}`,
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: '0.82rem', color: pal.text }}>
                    {b.emoji} {b.subject}
                  </span>
                  <span className="muted" style={{ fontSize: '0.72rem' }}>
                    {formatTime12h(b.startTime)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cute Feature Shortcuts */}
      <div className="card tablet-span-full" style={{ padding: 12 }}>
        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#7F6372', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
          <Sparkles size={13} color="#E06184" /> Quick Shortcuts
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 7 }}>
          <button className="btn-soft" style={{ flexDirection: 'column', padding: '10px 4px', borderRadius: 16, fontSize: '0.68rem' }} onClick={() => onNavigate('notes')}>
            <BookOpen size={16} color="#E06184" />
            <span>Notes</span>
          </button>
          <button className="btn-soft" style={{ flexDirection: 'column', padding: '10px 4px', borderRadius: 16, fontSize: '0.68rem' }} onClick={() => onNavigate('focus', 'stopwatch')}>
            <Watch size={16} color="#7B5FC9" />
            <span>Stopwatch</span>
          </button>
          <button className="btn-soft" style={{ flexDirection: 'column', padding: '10px 4px', borderRadius: 16, fontSize: '0.68rem' }} onClick={() => onNavigate('tasks')}>
            <BellRing size={16} color="#E06184" />
            <span>{activeDailyCount} Alerts</span>
          </button>
          <button className="btn-soft" style={{ flexDirection: 'column', padding: '10px 4px', borderRadius: 16, fontSize: '0.68rem' }} onClick={() => onNavigate('plan')}>
            <CalendarDays size={16} color="#2D8A6B" />
            <span>Planner</span>
          </button>
        </div>
      </div>
    </div>
  );
};
