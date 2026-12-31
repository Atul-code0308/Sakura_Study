import React, { useState } from 'react';
import { Check, Plus, Trash2, Bell, CheckSquare, Clock, Sparkles } from 'lucide-react';
import {
  DAY_NAMES_SHORT,
  DailyReminder,
  PASTEL_PALETTE,
  PastelColor,
  Priority,
  TodoCategory,
  TodoItem,
} from '../types';
import { formatTime12h } from '../utils/notifications';

interface TasksViewProps {
  todos: TodoItem[];
  onAddTodo: (todo: Omit<TodoItem, 'id' | 'createdAt' | 'completed'>) => void;
  onToggleTodo: (id: string) => void;
  onDeleteTodo: (id: string) => void;
  reminders: DailyReminder[];
  onAddReminder: (rem: Omit<DailyReminder, 'id' | 'enabled'>) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onTestReminder: (title: string, subtitle: string, source: 'daily' | 'timetable') => void;
  initialSubTab?: 'todo' | 'reminders';
}

const CATEGORIES: TodoCategory[] = ['Study', 'Homework', 'Self-care', 'Personal'];
const PRIORITY_META: Record<Priority, { label: string; bg: string; text: string }> = {
  low: { label: 'Gentle', bg: '#E5F6F0', text: '#246B55' },
  medium: { label: 'Soon', bg: '#FFF0DF', text: '#8A4A22' },
  high: { label: 'Important', bg: '#FFE0E9', text: '#9A2E50' },
};
const REMINDER_EMOJIS = ['🌸', '🍵', '📚', '💧', '🧘', '🌙', '🎀', '✨'];

export const TasksView: React.FC<TasksViewProps> = ({
  todos,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  reminders,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onTestReminder,
  initialSubTab = 'todo',
}) => {
  const [subTab, setSubTab] = useState<'todo' | 'reminders'>(initialSubTab);

  // Todo form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TodoCategory>('Study');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueTime, setDueTime] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('all');

  // Reminder form state
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState('09:00');
  const [remNote, setRemNote] = useState('');
  const [remEmoji, setRemEmoji] = useState('🌸');
  const [remColor, setRemColor] = useState<PastelColor>('sakura');
  const [remDays, setRemDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [showRemForm, setShowRemForm] = useState(false);

  const completedCount = todos.filter((t) => t.completed).length;
  const pct = todos.length > 0 ? Math.round((completedCount / todos.length) * 100) : 0;

  const visibleTodos = todos.filter((t) => {
    if (filter === 'active') return !t.completed;
    if (filter === 'done') return t.completed;
    return true;
  });

  const handleAddTodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTodo({
      title: title.trim(),
      category,
      priority,
      dueTime: dueTime || undefined,
    });
    setTitle('');
    setDueTime('');
  };

  const toggleDay = (d: number) => {
    setRemDays((prev) =>
      prev.includes(d)
        ? prev.length > 1
          ? prev.filter((x) => x !== d)
          : prev
        : [...prev, d].sort()
    );
  };

  const handleAddReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim()) return;
    onAddReminder({
      title: remTitle.trim(),
      time: remTime,
      days: remDays,
      note: remNote.trim() || undefined,
      emoji: remEmoji,
      color: remColor,
    });
    setRemTitle('');
    setRemNote('');
    setShowRemForm(false);
  };

  return (
    <div className="fade-in">
      <div className="seg-tabs">
        <button className={`seg-tab ${subTab === 'todo' ? 'active' : ''}`} onClick={() => setSubTab('todo')}>
          <CheckSquare size={15} /> To-do List
        </button>
        <button
          className={`seg-tab ${subTab === 'reminders' ? 'active' : ''}`}
          onClick={() => setSubTab('reminders')}
        >
          <Bell size={15} /> Daily Reminders
        </button>
      </div>

      {/* === TO-DO LIST === */}
      {subTab === 'todo' && (
        <div className="tablet-grid-2">
          <div className="tablet-col">
          <div className="card hero">
            <div className="card-title-row" style={{ marginBottom: 6 }}>
              <h2 className="card-title">
                <Sparkles size={16} color="#E06184" /> Today’s To-do Progress
              </h2>
              <span className="badge mint">{pct}% done</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="muted" style={{ marginTop: 6, fontSize: '0.75rem' }}>
              {completedCount} of {todos.length} cute tasks completed
              {todos.length > 0 && completedCount === todos.length ? ' — Yay! All finished! 🎉' : ''}
            </div>
          </div>

          <form className="card form-grid" onSubmit={handleAddTodo}>
            <input
              className="input"
              placeholder="Add a study task... e.g. Finish chapter 3 notes 🌸"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="form-row-2">
              <select
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as TodoCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                className="select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
              >
                <option value="low">Gentle Priority</option>
                <option value="medium">Soon Priority</option>
                <option value="high">Important Priority</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="time"
                className="input"
                style={{ flex: 1 }}
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                aria-label="Optional due time"
              />
              <button type="submit" className="btn-primary" style={{ padding: '10px 16px' }}>
                <Plus size={16} /> Add Task
              </button>
            </div>
          </form>
          </div>

          <div className="card">
            <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
              {(['all', 'active', 'done'] as const).map((f) => (
                <button
                  key={f}
                  className={`btn-soft ${filter === f ? 'sakura-active' : ''}`}
                  style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                  onClick={() => setFilter(f)}
                >
                  {f === 'all' ? `All (${todos.length})` : f === 'active' ? `Active (${todos.length - completedCount})` : `Done (${completedCount})`}
                </button>
              ))}
            </div>

            {visibleTodos.length === 0 ? (
              <div className="empty-state">No tasks in this view yet. Add a cozy goal above! 🌸</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {visibleTodos.map((todo) => {
                  const pMeta = PRIORITY_META[todo.priority];
                  return (
                    <div
                      key={todo.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '11px 12px',
                        borderRadius: 18,
                        background: todo.completed ? '#FAF5F8' : '#FFFFFF',
                        border: '1.5px solid #F6D8E4',
                        opacity: todo.completed ? 0.72 : 1,
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <button
                        onClick={() => onToggleTodo(todo.id)}
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 10,
                          border: todo.completed ? 'none' : '2px solid #FFB3C6',
                          background: todo.completed ? 'linear-gradient(135deg, #FF9BB4, #C8B6FF)' : '#FFF6F9',
                          color: '#FFFFFF',
                          display: 'grid',
                          placeItems: 'center',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                        aria-label={todo.completed ? 'Mark incomplete' : 'Mark complete'}
                      >
                        {todo.completed && <Check size={15} strokeWidth={3} />}
                      </button>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: '0.88rem',
                            textDecoration: todo.completed ? 'line-through' : 'none',
                            wordBreak: 'break-word',
                          }}
                        >
                          {todo.title}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 4 }}>
                          <span className="badge lavender" style={{ fontSize: '0.66rem', padding: '2px 8px' }}>
                            {todo.category}
                          </span>
                          <span
                            className="badge"
                            style={{
                              fontSize: '0.66rem',
                              padding: '2px 8px',
                              background: pMeta.bg,
                              color: pMeta.text,
                            }}
                          >
                            {pMeta.label}
                          </span>
                          {todo.dueTime && (
                            <span className="badge peach" style={{ fontSize: '0.66rem', padding: '2px 8px' }}>
                              <Clock size={10} /> {formatTime12h(todo.dueTime)}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        className="icon-btn danger"
                        onClick={() => onDeleteTodo(todo.id)}
                        aria-label="Delete task"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* === DAILY REMINDERS === */}
      {subTab === 'reminders' && (
        <>
          <div className="card hero">
            <div className="card-title-row" style={{ marginBottom: 6 }}>
              <h2 className="card-title">
                <Bell size={17} color="#7B5FC9" /> Daily Reminders
              </h2>
              <button
                className="btn-primary"
                style={{ padding: '7px 13px', fontSize: '0.78rem' }}
                onClick={() => setShowRemForm((v) => !v)}
              >
                <Plus size={15} /> {showRemForm ? 'Close' : 'New'}
              </button>
            </div>
            <div className="muted" style={{ fontSize: '0.76rem' }}>
              Gentle repeating nudges for water, studying, stretching, and bedtime prep. Syncs to native Android notifications on device!
            </div>
          </div>

          {showRemForm && (
            <form className="card form-grid" onSubmit={handleAddReminder}>
              <input
                className="input"
                placeholder="Reminder title... e.g. Drink warm water"
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                required
              />
              <div className="form-row-2">
                <input
                  type="time"
                  className="input"
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="Optional cozy note"
                  value={remNote}
                  onChange={(e) => setRemNote(e.target.value)}
                />
              </div>

              <div>
                <div className="muted" style={{ fontSize: '0.72rem', marginBottom: 5 }}>Repeat days:</div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {DAY_NAMES_SHORT.map((name, i) => {
                    const active = remDays.includes(i);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => toggleDay(i)}
                        style={{
                          padding: '5px 9px',
                          borderRadius: 12,
                          border: active ? '1.5px solid #FF8FAB' : '1.5px solid #F0D5DF',
                          background: active ? '#FFE5EC' : '#FFFFFF',
                          color: active ? '#8C3352' : '#7F6372',
                          fontFamily: 'inherit',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  {REMINDER_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setRemEmoji(em)}
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 10,
                        border: remEmoji === em ? '2px solid #FF8FAB' : '1px solid #F2D8E2',
                        background: remEmoji === em ? '#FFE5EC' : '#FFFFFF',
                        cursor: 'pointer',
                        fontSize: 15,
                      }}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="color-picker-row">
                  {(Object.keys(PASTEL_PALETTE) as PastelColor[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-swatch ${remColor === c ? 'selected' : ''}`}
                      style={{ background: PASTEL_PALETTE[c].dot }}
                      onClick={() => setRemColor(c)}
                      aria-label={PASTEL_PALETTE[c].label}
                    />
                  ))}
                </div>
              </div>

              <button type="submit" className="btn-primary">
                Save Daily Reminder
              </button>
            </form>
          )}

          <div className="tablet-list-grid">
            {reminders.length === 0 ? (
              <div className="card empty-state">No daily reminders yet. Tap <strong>New</strong> to add one!</div>
            ) : (
              reminders.map((rem) => {
                const pal = PASTEL_PALETTE[rem.color];
                const dayLabel =
                  rem.days.length === 7
                    ? 'Every day'
                    : rem.days.map((d) => DAY_NAMES_SHORT[d]).join(', ');
                return (
                  <div
                    key={rem.id}
                    className="card"
                    style={{
                      marginBottom: 0,
                      background: rem.enabled ? pal.bg : '#F7F3F5',
                      borderColor: rem.enabled ? pal.border : '#E8DCE1',
                      opacity: rem.enabled ? 1 : 0.72,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11 }}>
                      <div
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 15,
                          background: '#FFFFFF',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 20,
                          flexShrink: 0,
                          boxShadow: '0 3px 10px rgba(74,53,64,0.08)',
                        }}
                      >
                        {rem.emoji}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.94rem', color: pal.text }}>
                          {formatTime12h(rem.time)}
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#4A3540' }}>
                          {rem.title}
                        </div>
                        {rem.note && (
                          <div className="muted" style={{ fontSize: '0.73rem', marginTop: 2 }}>
                            {rem.note}
                          </div>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 7, flexWrap: 'wrap' }}>
                          <span
                            className="badge"
                            style={{ background: 'rgba(255,255,255,0.85)', color: pal.text, fontSize: '0.67rem' }}
                          >
                            {dayLabel}
                          </span>
                          <button
                            type="button"
                            className="btn-soft"
                            style={{ padding: '3px 9px', fontSize: '0.67rem' }}
                            onClick={() =>
                              onTestReminder(`${rem.emoji} ${rem.title}`, rem.note || 'Daily reminder chime preview', 'daily')
                            }
                          >
                            Test Alert
                          </button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                        <button
                          className={`toggle ${rem.enabled ? 'on' : ''}`}
                          onClick={() => onToggleReminder(rem.id)}
                          aria-label="Toggle reminder"
                        >
                          <span className="toggle-knob" />
                        </button>
                        <button
                          className="icon-btn danger"
                          style={{ width: 30, height: 30 }}
                          onClick={() => onDeleteReminder(rem.id)}
                          aria-label="Delete reminder"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
};
