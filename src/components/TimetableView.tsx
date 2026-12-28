import React, { useMemo, useState } from 'react';
import { Bell, BellRing, CalendarDays, Clock, Plus, Trash2, MapPin, Sparkles } from 'lucide-react';
import {
  DAY_NAMES_FULL,
  DAY_NAMES_SHORT,
  PASTEL_PALETTE,
  PastelColor,
  TimetableBlock,
} from '../types';
import {
  formatDurationShort,
  formatTime12h,
  getMinutesUntilOccurrence,
  subtractMinutes,
} from '../utils/notifications';

interface TimetableViewProps {
  blocks: TimetableBlock[];
  nowTick: Date;
  defaultLeadMinutes?: number;
  onAddBlock: (block: Omit<TimetableBlock, 'id'>) => void;
  onToggleBlockReminder: (id: string) => void;
  onUpdateBlockLeadTime: (id: string, mins: number) => void;
  onDeleteBlock: (id: string) => void;
  onTestAlert: (title: string, subtitle: string, source: 'timetable' | 'daily') => void;
  onBackgroundTest?: () => void;
}

const LEAD_OPTIONS = [0, 5, 10, 15, 30];
const SUBJECT_EMOJIS = ['📐', '🌿', '📖', '🧪', '🏛️', '🎨', '💻', '🎀', '🎵', '✏️'];

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export const TimetableView: React.FC<TimetableViewProps> = ({
  blocks,
  nowTick,
  defaultLeadMinutes = 10,
  onAddBlock,
  onToggleBlockReminder,
  onUpdateBlockLeadTime,
  onDeleteBlock,
  onTestAlert,
  onBackgroundTest,
}) => {
  const [selectedDay, setSelectedDay] = useState<number>(nowTick.getDay());
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'alerts'>('day');
  const [showForm, setShowForm] = useState(false);

  // Add class block form
  const [subject, setSubject] = useState('');
  const [day, setDay] = useState<number>(nowTick.getDay());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [room, setRoom] = useState('');
  const [color, setColor] = useState<PastelColor>('sakura');
  const [emoji, setEmoji] = useState('📚');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderMins, setReminderMins] = useState(defaultLeadMinutes);

  const nowDay = nowTick.getDay();
  const nowMin = nowTick.getHours() * 60 + nowTick.getMinutes();

  const dayBlocks = useMemo(
    () =>
      blocks
        .filter((b) => b.day === selectedDay)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [blocks, selectedDay]
  );

  // Derived real-time reminders directly synced to Timetable!
  const syncedAlerts = useMemo(() => {
    return blocks
      .map((b) => {
        const sub = subtractMinutes(b.startTime, b.reminderMinutesBefore);
        const alertDay = (b.day + sub.dayOffset + 7) % 7;
        const minsUntil = getMinutesUntilOccurrence(alertDay, sub.time, nowTick);
        return { block: b, alertDay, alertTime: sub.time, minsUntil };
      })
      .sort((a, b) => a.minsUntil - b.minsUntil);
  }, [blocks, nowTick]);

  const activeAlertsCount = syncedAlerts.filter((a) => a.block.reminderEnabled).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    onAddBlock({
      subject: subject.trim(),
      day,
      startTime,
      endTime,
      room: room.trim() || undefined,
      color,
      emoji,
      reminderEnabled,
      reminderMinutesBefore: reminderMins,
    });
    setSubject('');
    setRoom('');
    setSelectedDay(day);
    setShowForm(false);
  };

  return (
    <div className="fade-in">
      <div className="seg-tabs">
        <button className={`seg-tab ${viewMode === 'day' ? 'active' : ''}`} onClick={() => setViewMode('day')}>
          <Clock size={14} /> Day
        </button>
        <button className={`seg-tab ${viewMode === 'week' ? 'active' : ''}`} onClick={() => setViewMode('week')}>
          <CalendarDays size={14} /> Week
        </button>
        <button className={`seg-tab ${viewMode === 'alerts' ? 'active' : ''}`} onClick={() => setViewMode('alerts')}>
          <BellRing size={14} /> Alerts ({activeAlertsCount})
        </button>
      </div>

      {/* Add Timetable Block Button Card */}
      <div className="card hero" style={{ padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>Weekly Timetable</div>
            <div className="muted" style={{ fontSize: '0.73rem' }}>
              {activeAlertsCount} auto-synced timetable reminders active
            </div>
          </div>
          <button
            className="btn-primary"
            style={{ padding: '8px 14px', fontSize: '0.78rem' }}
            onClick={() => {
              setDay(selectedDay);
              setShowForm((v) => !v);
            }}
          >
            <Plus size={15} /> {showForm ? 'Close' : 'Add Class'}
          </button>
        </div>
      </div>

      {showForm && (
        <form className="card form-grid" onSubmit={handleSubmit}>
          <input
            className="input"
            placeholder="Subject / study block... e.g. Physics"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
          />
          <div className="form-row-2">
            <select className="select" value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {DAY_NAMES_FULL.map((name, idx) => (
                <option key={name} value={idx}>{name}</option>
              ))}
            </select>
            <input
              className="input"
              placeholder="Room / Note (optional)"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
            />
          </div>
          <div className="form-row-2">
            <div>
              <label className="muted" style={{ fontSize: '0.7rem', display: 'block', marginBottom: 3 }}>Start</label>
              <input
                type="time"
                className="input"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="muted" style={{ fontSize: '0.7rem', display: 'block', marginBottom: 3 }}>End</label>
              <input
                type="time"
                className="input"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                required
              />
            </div>
          </div>

          <div
            style={{
              background: '#FFF4F8',
              borderRadius: 14,
              padding: '9px 11px',
              border: '1px solid #F7D5E2',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Bell size={14} color="#E06184" /> Timetable Reminder
              </span>
              <button
                type="button"
                className={`toggle ${reminderEnabled ? 'on' : ''}`}
                onClick={() => setReminderEnabled((v) => !v)}
              >
                <span className="toggle-knob" />
              </button>
            </div>
            {reminderEnabled && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {LEAD_OPTIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn-soft ${reminderMins === m ? 'sakura-active' : ''}`}
                    style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                    onClick={() => setReminderMins(m)}
                  >
                    {m === 0 ? 'At start' : `${m}m before`}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="chip-scroll">
            {SUBJECT_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setEmoji(em)}
                style={{
                  width: 32,
                  height: 32,
                  flexShrink: 0,
                  borderRadius: 10,
                  border: emoji === em ? '2px solid #FF8FAB' : '1px solid #F2D8E2',
                  background: emoji === em ? '#FFE5EC' : '#FFFFFF',
                  cursor: 'pointer',
                  fontSize: 15,
                }}
              >
                {em}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="color-picker-row">
              {(Object.keys(PASTEL_PALETTE) as PastelColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`color-swatch ${color === c ? 'selected' : ''}`}
                  style={{ background: PASTEL_PALETTE[c].dot }}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
            <button type="submit" className="btn-primary" style={{ padding: '9px 18px' }}>
              Save Block
            </button>
          </div>
        </form>
      )}

      {/* === DAY VIEW === */}
      {viewMode === 'day' && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: 5,
              marginBottom: 12,
            }}
          >
            {DAY_NAMES_SHORT.map((name, idx) => {
              const count = blocks.filter((b) => b.day === idx).length;
              const isSelected = selectedDay === idx;
              const isToday = idx === nowDay;
              return (
                <button
                  key={name}
                  onClick={() => setSelectedDay(idx)}
                  style={{
                    minWidth: 0,
                    padding: '8px 2px',
                    borderRadius: 16,
                    border: isSelected ? 'none' : isToday ? '1.5px solid #FF9EB5' : '1.5px solid #F4D7E3',
                    background: isSelected ? 'linear-gradient(135deg, #FF9BB4, #C8B6FF)' : '#FFFFFF',
                    color: isSelected ? '#FFFFFF' : '#4A3540',
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 2,
                    boxShadow: isSelected ? '0 6px 14px -5px rgba(255,143,171,0.5)' : 'none',
                  }}
                >
                  <span style={{ fontSize: '0.7rem', fontWeight: 700 }}>{name}</span>
                  <span style={{ fontSize: '0.6rem', fontWeight: 700, opacity: isSelected ? 0.92 : 0.55 }}>
                    {count > 0 ? `${count}•` : '·'}
                  </span>
                </button>
              );
            })}
          </div>

          {dayBlocks.length === 0 ? (
            <div className="card empty-state">
              No classes or study blocks on {DAY_NAMES_FULL[selectedDay]}. Enjoy your cozy free day! 🌸
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {dayBlocks.map((block) => {
                const pal = PASTEL_PALETTE[block.color];
                const isLive =
                  block.day === nowDay &&
                  nowMin >= toMinutes(block.startTime) &&
                  nowMin < toMinutes(block.endTime);

                return (
                  <div
                    key={block.id}
                    className="card"
                    style={{
                      marginBottom: 0,
                      background: pal.bg,
                      borderColor: isLive ? '#FF6B93' : pal.border,
                      borderWidth: isLive ? 2 : 1.5,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11 }}>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 15,
                          background: '#FFFFFF',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 21,
                          flexShrink: 0,
                          boxShadow: '0 3px 10px rgba(74,53,64,0.08)',
                        }}
                      >
                        {block.emoji}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.94rem', color: pal.text }}>
                            {block.subject}
                          </span>
                          {isLive && (
                            <span
                              className="badge"
                              style={{ background: '#FFFFFF', color: '#D94370', fontSize: '0.65rem' }}
                            >
                              <span className="live-dot" style={{ width: 6, height: 6 }} /> Happening now
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#4A3540', marginTop: 2 }}>
                          {formatTime12h(block.startTime)} – {formatTime12h(block.endTime)}
                        </div>
                        {block.room && (
                          <div className="muted" style={{ fontSize: '0.72rem', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                            <MapPin size={11} /> {block.room}
                          </div>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                          <span
                            className="badge"
                            style={{
                              background: block.reminderEnabled ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.45)',
                              color: block.reminderEnabled ? pal.text : '#7F6372',
                              fontSize: '0.66rem',
                            }}
                          >
                            <Bell size={10} />{' '}
                            {block.reminderEnabled
                              ? block.reminderMinutesBefore === 0
                                ? 'Alert at start'
                                : `Alert ${block.reminderMinutesBefore}m before`
                              : 'Alert muted'}
                          </span>
                          {block.reminderEnabled && (
                            <select
                              value={block.reminderMinutesBefore}
                              onChange={(e) => onUpdateBlockLeadTime(block.id, Number(e.target.value))}
                              style={{
                                border: '1px solid rgba(255,255,255,0.9)',
                                borderRadius: 999,
                                padding: '2px 8px',
                                fontSize: '0.66rem',
                                fontFamily: 'inherit',
                                fontWeight: 700,
                                background: 'rgba(255,255,255,0.85)',
                                color: pal.text,
                              }}
                              aria-label="Reminder lead time"
                            >
                              {LEAD_OPTIONS.map((m) => (
                                <option key={m} value={m}>
                                  {m === 0 ? 'At start' : `${m} min before`}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 7, alignItems: 'flex-end' }}>
                        <button
                          className={`toggle ${block.reminderEnabled ? 'on' : ''}`}
                          onClick={() => onToggleBlockReminder(block.id)}
                          aria-label="Toggle timetable reminder"
                        >
                          <span className="toggle-knob" />
                        </button>
                        <button
                          className="icon-btn danger"
                          style={{ width: 29, height: 29 }}
                          onClick={() => onDeleteBlock(block.id)}
                          aria-label="Delete timetable block"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* === WEEK OVERVIEW === */}
      {viewMode === 'week' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {DAY_NAMES_FULL.map((dayName, idx) => {
            const list = blocks
              .filter((b) => b.day === idx)
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            if (list.length === 0) return null;
            return (
              <div key={dayName} className="card" style={{ marginBottom: 0, padding: 13 }}>
                <div className="card-title-row" style={{ marginBottom: 8 }}>
                  <h4 className="card-title" style={{ fontSize: '0.9rem' }}>
                    {dayName} {idx === nowDay && <span className="badge">Today</span>}
                  </h4>
                  <span className="muted" style={{ fontSize: '0.72rem' }}>{list.length} blocks</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {list.map((b) => {
                    const pal = PASTEL_PALETTE[b.color];
                    return (
                      <div
                        key={b.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 13,
                          background: pal.bg,
                          border: `1px solid ${pal.border}`,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <span>{b.emoji}</span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: '0.82rem', color: pal.text }}>{b.subject}</div>
                            <div className="muted" style={{ fontSize: '0.68rem' }}>
                              {formatTime12h(b.startTime)}–{formatTime12h(b.endTime)}
                              {b.room ? ` · ${b.room}` : ''}
                            </div>
                          </div>
                        </div>
                        {b.reminderEnabled && <BellRing size={14} color={pal.text} />}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {blocks.length === 0 && (
            <div className="card empty-state">Your week is completely open! Add classes using <strong>Add Class</strong>.</div>
          )}
        </div>
      )}

      {/* === AUTO-GENERATED TIMETABLE ALERTS === */}
      {viewMode === 'alerts' && (
        <>
          <div className="card" style={{ background: 'linear-gradient(135deg, #FFF0F5, #F0EAFF)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Sparkles size={16} color="#7B5FC9" />
              <strong style={{ fontSize: '0.88rem' }}>Auto-Synced Timetable Alerts</strong>
            </div>
            <div className="muted" style={{ fontSize: '0.75rem' }}>
              Every alert below is automatically generated from your weekly timetable and synced to Android Alarms whenever you edit a class time or lead reminder!
            </div>
            {onBackgroundTest && (
              <button
                type="button"
                className="btn-primary"
                style={{ marginTop: 10, padding: '8px 14px', fontSize: '0.76rem' }}
                onClick={onBackgroundTest}
              >
                <BellRing size={14} /> Test Closed-App Alert (10s)
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {syncedAlerts.length === 0 ? (
              <div className="card empty-state">Add timetable blocks to generate automatic reminders!</div>
            ) : (
              syncedAlerts.map(({ block, alertDay, alertTime, minsUntil }) => {
                const pal = PASTEL_PALETTE[block.color];
                const leadText =
                  block.reminderMinutesBefore === 0
                    ? 'Starting right now!'
                    : `Starts in ${block.reminderMinutesBefore} min`;
                return (
                  <div
                    key={block.id}
                    className="card"
                    style={{
                      marginBottom: 0,
                      padding: 13,
                      background: block.reminderEnabled ? '#FFFFFF' : '#F8F4F6',
                      opacity: block.reminderEnabled ? 1 : 0.68,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 14,
                          background: pal.bg,
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 19,
                          flexShrink: 0,
                        }}
                      >
                        {block.emoji}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                          {block.subject}
                        </div>
                        <div className="muted" style={{ fontSize: '0.72rem' }}>
                          Rings {DAY_NAMES_SHORT[alertDay]} at <strong>{formatTime12h(alertTime)}</strong> ({block.reminderMinutesBefore === 0 ? 'at start' : `${block.reminderMinutesBefore}m early`})
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                          {block.reminderEnabled && (
                            <span className="badge lavender" style={{ fontSize: '0.66rem' }}>
                              in {formatDurationShort(minsUntil)}
                            </span>
                          )}
                          <button
                            className="btn-soft"
                            style={{ padding: '3px 9px', fontSize: '0.66rem' }}
                            onClick={() =>
                              onTestAlert(
                                `${block.emoji} ${block.subject} — ${leadText}`,
                                `${formatTime12h(block.startTime)}–${formatTime12h(block.endTime)}${block.room ? ` · ${block.room}` : ''}`,
                                'timetable'
                              )
                            }
                          >
                            Test Alert
                          </button>
                        </div>
                      </div>
                      <button
                        className={`toggle ${block.reminderEnabled ? 'on' : ''}`}
                        onClick={() => onToggleBlockReminder(block.id)}
                      >
                        <span className="toggle-knob" />
                      </button>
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
