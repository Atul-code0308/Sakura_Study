import React, { useState } from 'react';
import {
  BellRing,
  Palette,
  Sparkles,
  Volume2,
  UserRound,
  Timer,
  Trash2,
  Play,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import {
  ALERT_SOUNDS,
  AlertSoundId,
  AppSettings,
  THEME_META,
  ThemeId,
} from '../types';
import { studyAudio } from '../utils/audioEngine';

interface SettingsViewProps {
  settings: AppSettings;
  notifEnabled: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onEnableNotifications: () => void;
  onBackgroundTest: () => void;
  onClearCompletedTodos: () => void;
  onResetAllData: () => void;
}

const FOCUS_OPTIONS = [15, 20, 25, 30, 45, 50, 60];
const BREAK_OPTIONS = [5, 10, 15];
const LEAD_OPTIONS = [0, 5, 10, 15, 30];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  notifEnabled,
  onUpdateSettings,
  onEnableNotifications,
  onBackgroundTest,
  onClearCompletedTodos,
  onResetAllData,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const handlePickSound = (soundId: AlertSoundId) => {
    onUpdateSettings({ alertSound: soundId });
    studyAudio.setAlertPreferences(soundId, settings.chimeVolume);
    studyAudio.playChime('reminder', soundId);
  };

  return (
    <div className="fade-in tablet-grid-2">
      <div className="tablet-col">
      {/* Cute Personalization Hero */}
      <div className="card hero">
        <div className="card-title-row" style={{ marginBottom: 8 }}>
          <h2 className="card-title">
            <UserRound size={17} color="#E06184" /> Personalize Sakura Study
          </h2>
          <span className="badge lavender">Saved automatically</span>
        </div>
        <label className="muted" style={{ fontSize: '0.73rem', display: 'block', marginBottom: 4 }}>
          What should Mochi call you?
        </label>
        <input
          className="input"
          placeholder="Your cute nickname..."
          maxLength={24}
          value={settings.nickname}
          onChange={(e) => onUpdateSettings({ nickname: e.target.value })}
        />
        <div className="muted" style={{ fontSize: '0.7rem', marginTop: 6 }}>
          Preview: <strong>Good morning, {settings.nickname.trim() || 'friend'}! 🌸</strong>
        </div>
      </div>

      {/* Theme Picker */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">
            <Palette size={16} color="#7B5FC9" /> Cute Theme
          </h3>
          <span className="badge">{THEME_META[settings.theme].label}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
          {(Object.keys(THEME_META) as ThemeId[]).map((id) => {
            const meta = THEME_META[id];
            const selected = settings.theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({ theme: id })}
                style={{
                  textAlign: 'left',
                  padding: '10px 11px',
                  borderRadius: 18,
                  border: selected ? '2px solid var(--sakura)' : '1.5px solid var(--border-soft)',
                  background: selected ? 'var(--sakura-pale)' : '#FFFFFF',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  transition: 'all 0.16s ease',
                }}
              >
                <div
                  style={{
                    height: 28,
                    borderRadius: 10,
                    background: meta.preview,
                    marginBottom: 7,
                    border: '1px solid rgba(255,255,255,0.8)',
                  }}
                />
                <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--cocoa)' }}>
                  {meta.emoji} {meta.label}
                </div>
                <div className="muted" style={{ fontSize: '0.67rem' }}>{meta.desc}</div>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.83rem' }}>Floating Sakura Petals</div>
              <div className="muted" style={{ fontSize: '0.7rem' }}>Gentle pastel petals in the background</div>
            </div>
            <button
              className={`toggle ${settings.showPetals ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ showPetals: !settings.showPetals })}
              aria-label="Toggle floating petals"
            >
              <span className="toggle-knob" />
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.83rem' }}>Mascot Bounce Animation</div>
              <div className="muted" style={{ fontSize: '0.7rem' }}>Softly bobbing bunny buddy</div>
            </div>
            <button
              className={`toggle ${settings.bounceMascot ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ bounceMascot: !settings.bounceMascot })}
              aria-label="Toggle mascot bounce"
            >
              <span className="toggle-knob" />
            </button>
          </div>
        </div>
      </div>
      </div>

      <div className="tablet-col">
      {/* Loud Notification Sound & Volume */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">
            <BellRing size={16} color="#E06184" /> Alarm & Notification Sound
          </h3>
          <span className="badge mint">Bundled in APK</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
          {(Object.keys(ALERT_SOUNDS) as AlertSoundId[]).map((soundId) => {
            const meta = ALERT_SOUNDS[soundId];
            const active = settings.alertSound === soundId;
            return (
              <div
                key={soundId}
                onClick={() => handlePickSound(soundId)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 16,
                  border: active ? '2px solid var(--sakura)' : '1.5px solid var(--border-soft)',
                  background: active ? 'var(--sakura-pale)' : '#FFFFFF',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <span style={{ fontSize: 19 }}>{meta.emoji}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{meta.label}</div>
                  <div className="muted" style={{ fontSize: '0.69rem' }}>{meta.desc}</div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 32, height: 32, borderRadius: 999 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    studyAudio.setAlertPreferences(soundId, settings.chimeVolume);
                    studyAudio.playChime('reminder', soundId);
                  }}
                  aria-label={`Preview ${meta.label}`}
                >
                  <Play size={13} />
                </button>
              </div>
            );
          })}
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
            <span style={{ fontWeight: 700, fontSize: '0.83rem', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Volume2 size={15} color="#E06184" /> In-App Chime Volume
            </span>
            <span className="badge">{Math.round(settings.chimeVolume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={settings.chimeVolume}
            onChange={(e) => {
              const v = Number(e.target.value);
              onUpdateSettings({ chimeVolume: v });
              studyAudio.setAlertPreferences(settings.alertSound, v);
            }}
            className="cute-slider"
            aria-label="In-app chime volume"
          />
          <div className="muted" style={{ fontSize: '0.68rem', marginTop: 4 }}>
            Boosted loud! Closed-app APK volume follows Android’s Notification volume slider.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.83rem' }}>Vibration with Alerts</div>
            <div className="muted" style={{ fontSize: '0.7rem' }}>Buzz gently with reminders</div>
          </div>
          <button
            className={`toggle ${settings.vibration ? 'on' : ''}`}
            onClick={() => onUpdateSettings({ vibration: !settings.vibration })}
            aria-label="Toggle vibration"
          >
            <span className="toggle-knob" />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ flex: 1, padding: '9px 12px', fontSize: '0.78rem' }}
              onClick={() => {
                studyAudio.setAlertPreferences(settings.alertSound, settings.chimeVolume);
                studyAudio.playChime('reminder', settings.alertSound);
              }}
            >
              <Play size={14} /> Preview Sound
            </button>
            <button
              type="button"
              className="btn-soft"
              style={{ flex: 1, padding: '9px 12px', fontSize: '0.78rem' }}
              onClick={onBackgroundTest}
            >
              <BellRing size={14} /> Test 10s Alarm
            </button>
          </div>
          <button
            type="button"
            className="btn-soft"
            style={{ width: '100%', padding: '9px 12px', fontSize: '0.78rem' }}
            onClick={onEnableNotifications}
          >
            <ShieldCheck size={15} color={notifEnabled ? '#2D8A6B' : '#E06184'} />
            <span>
              {notifEnabled
                ? 'Notifications Enabled · Check Exact Alarms'
                : 'Enable Notifications & Exact Alarms'}
            </span>
          </button>
        </div>
      </div>

      {/* Study Defaults */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">
            <Timer size={16} color="#2D8A6B" /> Study Defaults
          </h3>
          <span className="badge mint">Presets</span>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div className="muted" style={{ fontSize: '0.73rem', marginBottom: 6 }}>Default Focus Timer (minutes)</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {FOCUS_OPTIONS.map((m) => (
              <button
                key={m}
                type="button"
                className={`btn-soft ${settings.defaultFocusMin === m ? 'sakura-active' : ''}`}
                style={{ padding: '6px 11px', fontSize: '0.74rem' }}
                onClick={() => onUpdateSettings({ defaultFocusMin: m })}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div className="muted" style={{ fontSize: '0.73rem', marginBottom: 6 }}>Default Break Timer (minutes)</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {BREAK_OPTIONS.map((m) => (
              <button
                key={m}
                type="button"
                className={`btn-soft ${settings.defaultBreakMin === m ? 'sakura-active' : ''}`}
                style={{ padding: '6px 12px', fontSize: '0.74rem' }}
                onClick={() => onUpdateSettings({ defaultBreakMin: m })}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="muted" style={{ fontSize: '0.73rem', marginBottom: 6 }}>Default Timetable Reminder Lead Time</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {LEAD_OPTIONS.map((m) => (
              <button
                key={m}
                type="button"
                className={`btn-soft ${settings.defaultLeadMinutes === m ? 'sakura-active' : ''}`}
                style={{ padding: '6px 11px', fontSize: '0.72rem' }}
                onClick={() => onUpdateSettings({ defaultLeadMinutes: m })}
              >
                {m === 0 ? 'At start' : `${m}m early`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Data & Reset */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">
            <Sparkles size={16} color="#7B5FC9" /> Data & Tidy Up
          </h3>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className="btn-soft"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={onClearCompletedTodos}
          >
            <Trash2 size={14} /> Clear Completed Tasks
          </button>

          {!confirmReset ? (
            <button
              type="button"
              className="btn-soft"
              style={{ width: '100%', justifyContent: 'center', color: '#B03558' }}
              onClick={() => setConfirmReset(true)}
            >
              <RotateCcw size={14} /> Reset All App Data
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1, background: '#D94370' }}
                onClick={() => {
                  onResetAllData();
                  setConfirmReset(false);
                }}
              >
                Confirm Reset
              </button>
              <button
                type="button"
                className="btn-soft"
                style={{ flex: 1 }}
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};
