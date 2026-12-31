import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Check, Trash2, CalendarHeart, Target } from 'lucide-react';
import { DAY_NAMES_SHORT, MonthlyGoal, PASTEL_PALETTE, PastelColor, PlannerEvent } from '../types';
import { formatTime12h } from '../utils/notifications';
import { todayISO } from '../utils/storage';

interface PlannerViewProps {
  events: PlannerEvent[];
  goals: MonthlyGoal[];
  onAddEvent: (ev: Omit<PlannerEvent, 'id' | 'completed'>) => void;
  onToggleEvent: (id: string) => void;
  onDeleteEvent: (id: string) => void;
  onAddGoal: (month: string, title: string) => void;
  onToggleGoal: (id: string) => void;
  onDeleteGoal: (id: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const PlannerView: React.FC<PlannerViewProps> = ({
  events,
  goals,
  onAddEvent,
  onToggleEvent,
  onDeleteEvent,
  onAddGoal,
  onToggleGoal,
  onDeleteGoal,
}) => {
  const today = todayISO();
  const [viewDate, setViewDate] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(today);

  // Add event form
  const [evTitle, setEvTitle] = useState('');
  const [evTime, setEvTime] = useState('');
  const [evNotes, setEvNotes] = useState('');
  const [evColor, setEvColor] = useState<PastelColor>('sakura');

  // Add monthly goal form
  const [goalText, setGoalText] = useState('');

  const monthKey = `${viewDate.year}-${String(viewDate.month + 1).padStart(2, '0')}`;

  const cells = useMemo(() => {
    const firstDay = new Date(viewDate.year, viewDate.month, 1).getDay();
    const daysInMonth = new Date(viewDate.year, viewDate.month + 1, 0).getDate();
    const list: (string | null)[] = [];
    for (let i = 0; i < firstDay; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      list.push(`${monthKey}-${String(d).padStart(2, '0')}`);
    }
    return list;
  }, [viewDate, monthKey]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, PlannerEvent[]> = {};
    events.forEach((ev) => {
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    });
    return map;
  }, [events]);

  const selectedEvents = (eventsByDate[selectedDate] || []).sort((a, b) =>
    (a.time || '99:99').localeCompare(b.time || '99:99')
  );
  const monthGoals = goals.filter((g) => g.month === monthKey);

  const shiftMonth = (delta: number) => {
    setViewDate((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    onAddEvent({
      date: selectedDate,
      title: evTitle.trim(),
      time: evTime || undefined,
      notes: evNotes.trim() || undefined,
      color: evColor,
    });
    setEvTitle('');
    setEvTime('');
    setEvNotes('');
  };

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalText.trim()) return;
    onAddGoal(monthKey, goalText.trim());
    setGoalText('');
  };

  const formattedSelectedDate = new Date(selectedDate + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="fade-in tablet-grid-2">
      {/* Monthly Calendar Card */}
      <div className="card hero">
        <div className="card-title-row">
          <button className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="Previous month">
            <ChevronLeft size={17} />
          </button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
              {MONTH_NAMES[viewDate.month]} {viewDate.year}
            </div>
            <button
              className="btn-soft"
              style={{ padding: '2px 9px', fontSize: '0.67rem', marginTop: 2 }}
              onClick={() => {
                const now = new Date();
                setViewDate({ year: now.getFullYear(), month: now.getMonth() });
                setSelectedDate(todayISO(now));
              }}
            >
              Jump to Today
            </button>
          </div>
          <button className="icon-btn" onClick={() => shiftMonth(1)} aria-label="Next month">
            <ChevronRight size={17} />
          </button>
        </div>

        <div className="cal-grid" style={{ marginBottom: 4 }}>
          {DAY_NAMES_SHORT.map((d) => (
            <div key={d} className="cal-day-head">{d}</div>
          ))}
        </div>

        <div className="cal-grid">
          {cells.map((iso, idx) => {
            if (!iso) return <div key={`empty-${idx}`} className="cal-cell empty" />;
            const dayNum = Number(iso.slice(-2));
            const dayEvents = eventsByDate[iso] || [];
            const isToday = iso === today;
            const isSelected = iso === selectedDate;
            return (
              <button
                key={iso}
                className={`cal-cell ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedDate(iso)}
              >
                <span>{dayNum}</span>
                <div className="cal-dots">
                  {dayEvents.slice(0, 3).map((ev) => (
                    <span
                      key={ev.id}
                      className="cal-dot"
                      style={{
                        background: isSelected ? '#FFFFFF' : PASTEL_PALETTE[ev.color].dot,
                      }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="tablet-col">
      {/* Selected Day Agenda */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">
            <CalendarHeart size={16} color="#E06184" /> {formattedSelectedDate}
          </h3>
          <span className="badge">{selectedEvents.length} plans</span>
        </div>

        <form className="form-grid" onSubmit={handleAddEvent} style={{ marginBottom: 12 }}>
          <input
            className="input"
            placeholder="Add plan, exam, or cozy event..."
            value={evTitle}
            onChange={(e) => setEvTitle(e.target.value)}
          />
          <div className="form-row-2">
            <input
              type="time"
              className="input"
              value={evTime}
              onChange={(e) => setEvTime(e.target.value)}
              aria-label="Event time"
            />
            <input
              className="input"
              placeholder="Note (optional)"
              value={evNotes}
              onChange={(e) => setEvNotes(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="color-picker-row" style={{ gap: 6 }}>
              {(Object.keys(PASTEL_PALETTE) as PastelColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`color-swatch ${evColor === c ? 'selected' : ''}`}
                  style={{ background: PASTEL_PALETTE[c].dot, width: 20, height: 20 }}
                  onClick={() => setEvColor(c)}
                  aria-label={PASTEL_PALETTE[c].label}
                />
              ))}
            </div>
            <button type="submit" className="btn-primary" style={{ padding: '8px 14px', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
              <Plus size={15} /> Save
            </button>
          </div>
        </form>

        {selectedEvents.length === 0 ? (
          <div className="empty-state">Nothing planned for this day yet. Enjoy a cozy breather or add a plan!</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {selectedEvents.map((ev) => {
              const pal = PASTEL_PALETTE[ev.color];
              return (
                <div
                  key={ev.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 16,
                    background: pal.bg,
                    border: `1.5px solid ${pal.border}`,
                    opacity: ev.completed ? 0.65 : 1,
                  }}
                >
                  <button
                    onClick={() => onToggleEvent(ev.id)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 8,
                      border: ev.completed ? 'none' : `2px solid ${pal.dot}`,
                      background: ev.completed ? pal.dot : '#FFFFFF',
                      color: '#FFFFFF',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    {ev.completed && <Check size={14} strokeWidth={3} />}
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.86rem',
                        color: pal.text,
                        textDecoration: ev.completed ? 'line-through' : 'none',
                      }}
                    >
                      {ev.title}
                    </div>
                    {(ev.time || ev.notes) && (
                      <div className="muted" style={{ fontSize: '0.72rem', marginTop: 2 }}>
                        {ev.time ? formatTime12h(ev.time) : ''}
                        {ev.time && ev.notes ? ' · ' : ''}
                        {ev.notes || ''}
                      </div>
                    )}
                  </div>
                  <button
                    className="icon-btn danger"
                    style={{ width: 28, height: 28 }}
                    onClick={() => onDeleteEvent(ev.id)}
                    aria-label="Delete event"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Monthly Mini Goals */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">
            <Target size={16} color="#7B5FC9" /> {MONTH_NAMES[viewDate.month]} Goals
          </h3>
          <span className="badge lavender">
            {monthGoals.filter((g) => g.completed).length}/{monthGoals.length}
          </span>
        </div>

        <form onSubmit={handleAddGoal} style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <input
            className="input"
            placeholder="Set a cute monthly goal..."
            value={goalText}
            onChange={(e) => setGoalText(e.target.value)}
          />
          <button type="submit" className="btn-soft sakura-active" style={{ padding: '0 14px' }}>
            <Plus size={16} />
          </button>
        </form>

        {monthGoals.length === 0 ? (
          <div className="empty-state" style={{ padding: 10 }}>Add 1–3 gentle goals for this month ✨</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {monthGoals.map((g) => (
              <div
                key={g.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '8px 10px',
                  borderRadius: 14,
                  background: '#FFF8FB',
                  border: '1px solid #F5D7E3',
                }}
              >
                <button
                  onClick={() => onToggleGoal(g.id)}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 7,
                    border: g.completed ? 'none' : '2px solid #C8B6FF',
                    background: g.completed ? '#C8B6FF' : '#FFFFFF',
                    color: '#FFFFFF',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {g.completed && <Check size={13} strokeWidth={3} />}
                </button>
                <span
                  style={{
                    flex: 1,
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    textDecoration: g.completed ? 'line-through' : 'none',
                    opacity: g.completed ? 0.6 : 1,
                  }}
                >
                  {g.title}
                </span>
                <button
                  className="icon-btn danger"
                  style={{ width: 26, height: 26 }}
                  onClick={() => onDeleteGoal(g.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
    </div>
  );
};
