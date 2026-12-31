import React, { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Flag,
  Timer,
  Watch,
  Music,
  Volume2,
  Sparkles,
  Coffee,
  Brain,
  SlidersHorizontal,
} from 'lucide-react';
import { LapRecord, SoundLayers } from '../types';
import { MochiMascot } from './MochiMascot';

export type FocusMode = 'pomodoro' | 'short' | 'long' | 'custom';
export type FocusSubTab = 'timer' | 'stopwatch' | 'music';

interface FocusHubProps {
  subTab: FocusSubTab;
  onSubTabChange: (t: FocusSubTab) => void;
  // Timer state lifted to App so timer keeps ticking across tabs!
  timerMode: FocusMode;
  timerRemainingSec: number;
  timerTotalSec: number;
  timerRunning: boolean;
  timerSessionsToday: number;
  autoSwitch: boolean;
  defaultFocusMin?: number;
  defaultBreakMin?: number;
  onSelectTimerMode: (mode: FocusMode, customMinutes?: number) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onToggleAutoSwitch: () => void;
  // Stopwatch state lifted to App so it keeps ticking across tabs!
  swElapsedMs: number;
  swRunning: boolean;
  swLaps: LapRecord[];
  onToggleStopwatch: () => void;
  onLapStopwatch: () => void;
  onResetStopwatch: () => void;
  // Study Music state lifted to App so music plays continuously across tabs!
  musicPlaying: boolean;
  masterVolume: number;
  soundLayers: SoundLayers;
  stopMusicOnTimerEnd: boolean;
  onToggleMusic: () => void;
  onMasterVolumeChange: (v: number) => void;
  onLayerChange: (layer: keyof SoundLayers, v: number) => void;
  onApplyPreset: (layers: SoundLayers) => void;
  onToggleStopMusicOnTimerEnd: () => void;
}

const SOUND_META: { key: keyof SoundLayers; label: string; emoji: string; desc: string }[] = [
  { key: 'lofi', label: 'Lo-fi Chords', emoji: '🎹', desc: 'Soft dreamy electric piano' },
  { key: 'rain', label: 'Soft Rain', emoji: '🌧️', desc: 'Gentle window raindrops' },
  { key: 'whiteNoise', label: 'White Noise', emoji: '🤍', desc: 'Smooth soft static for focus' },
  { key: 'brownNoise', label: 'Brown Noise', emoji: '🧸', desc: 'Deep cozy focus blanket' },
  { key: 'fireplace', label: 'Fireplace', emoji: '🔥', desc: 'Warm evening rumble' },
  { key: 'wind', label: 'Sakura Breeze', emoji: '🍃', desc: 'Light wind & rare chimes' },
  { key: 'cafe', label: 'Study Cafe', emoji: '☕', desc: 'Soft muffled tea shop hum' },
];

const MUSIC_PRESETS: { name: string; emoji: string; layers: SoundLayers }[] = [
  {
    name: 'Sakura Afternoon',
    emoji: '🌸',
    layers: { lofi: 0.65, rain: 0.25, fireplace: 0, brownNoise: 0, whiteNoise: 0, wind: 0.35, cafe: 0 },
  },
  {
    name: 'Rainy Library',
    emoji: '🌧️',
    layers: { lofi: 0.3, rain: 0.72, fireplace: 0, brownNoise: 0.2, whiteNoise: 0, wind: 0, cafe: 0.18 },
  },
  {
    name: 'Late Night Lo-fi',
    emoji: '🌙',
    layers: { lofi: 0.75, rain: 0.15, fireplace: 0.45, brownNoise: 0, whiteNoise: 0, wind: 0, cafe: 0 },
  },
  {
    name: 'Deep Focus',
    emoji: '✨',
    layers: { lofi: 0, rain: 0.3, fireplace: 0, brownNoise: 0.7, whiteNoise: 0, wind: 0.15, cafe: 0 },
  },
  {
    name: 'White Noise',
    emoji: '🤍',
    layers: { lofi: 0, rain: 0, fireplace: 0, brownNoise: 0, whiteNoise: 0.72, wind: 0, cafe: 0 },
  },
];

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatStopwatch(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const centis = Math.floor((ms % 1000) / 10);
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export const FocusHub: React.FC<FocusHubProps> = (props) => {
  const [customMinInput, setCustomMinInput] = useState('45');

  const progress = props.timerTotalSec > 0 ? 1 - props.timerRemainingSec / props.timerTotalSec : 0;
  const radius = 96;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  const fastestLapId =
    props.swLaps.length >= 2
      ? props.swLaps.reduce((a, b) => (b.lapMs < a.lapMs ? b : a)).id
      : null;
  const slowestLapId =
    props.swLaps.length >= 2
      ? props.swLaps.reduce((a, b) => (b.lapMs > a.lapMs ? b : a)).id
      : null;

  return (
    <div className="fade-in">
      <div className="seg-tabs" role="tablist">
        <button
          className={`seg-tab ${props.subTab === 'timer' ? 'active' : ''}`}
          onClick={() => props.onSubTabChange('timer')}
        >
          <Timer size={15} /> Timer
        </button>
        <button
          className={`seg-tab ${props.subTab === 'stopwatch' ? 'active' : ''}`}
          onClick={() => props.onSubTabChange('stopwatch')}
        >
          <Watch size={15} /> Stopwatch
        </button>
        <button
          className={`seg-tab ${props.subTab === 'music' ? 'active' : ''}`}
          onClick={() => props.onSubTabChange('music')}
        >
          <Music size={15} /> Music
        </button>
      </div>

      {/* === TIMER === */}
      {props.subTab === 'timer' && (
        <div className="card hero" style={{ maxWidth: 520, marginLeft: 'auto', marginRight: 'auto' }}>
          <div className="card-title-row" style={{ marginBottom: 8 }}>
            <h2 className="card-title">
              {props.timerMode === 'pomodoro' && <Brain size={17} color="#E06184" />}
              {props.timerMode === 'short' && <Coffee size={17} color="#2D8A6B" />}
              {props.timerMode === 'long' && <Coffee size={17} color="#7B5FC9" />}
              {props.timerMode === 'custom' && <Sparkles size={17} color="#E06184" />}
              Focus Timer
            </h2>
            <span className="badge lavender">🌸 {props.timerSessionsToday} sessions</span>
          </div>

          <div className="chip-scroll" style={{ justifyContent: 'center', marginBottom: 8 }}>
            <button
              className={`btn-soft ${props.timerMode === 'pomodoro' ? 'sakura-active' : ''}`}
              onClick={() => props.onSelectTimerMode('pomodoro')}
            >
              Focus {props.defaultFocusMin ?? 25}m
            </button>
            <button
              className={`btn-soft ${props.timerMode === 'short' ? 'sakura-active' : ''}`}
              onClick={() => props.onSelectTimerMode('short')}
            >
              Break {props.defaultBreakMin ?? 5}m
            </button>
            <button
              className={`btn-soft ${props.timerMode === 'long' ? 'sakura-active' : ''}`}
              onClick={() => props.onSelectTimerMode('long')}
            >
              Rest 15m
            </button>
          </div>

          <div className="timer-ring-wrap">
            <svg width="226" height="226" viewBox="0 0 226 226" style={{ transform: 'rotate(-90deg)' }}>
              <defs>
                <linearGradient id="sakuraRing" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FF9EB5" />
                  <stop offset="55%" stopColor="#C8B6FF" />
                  <stop offset="100%" stopColor="#FFB8CB" />
                </linearGradient>
              </defs>
              <circle
                cx="113"
                cy="113"
                r={radius}
                fill="rgba(255,255,255,0.72)"
                stroke="#F6DCE6"
                strokeWidth="14"
              />
              <circle
                cx="113"
                cy="113"
                r={radius}
                fill="none"
                stroke="url(#sakuraRing)"
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                style={{ transition: 'stroke-dashoffset 0.55s ease' }}
              />
            </svg>
            <div className="timer-ring-center">
              <MochiMascot
                mood={props.timerRunning ? 'studying' : props.timerMode === 'short' || props.timerMode === 'long' ? 'sleepy' : 'happy'}
                size={52}
              />
              <div className="timer-digits">{formatTimer(props.timerRemainingSec)}</div>
              <div className="muted" style={{ fontSize: '0.72rem' }}>
                {props.timerRunning ? 'You’ve got this ✨' : 'Ready when you are'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 14 }}>
            <button className="btn-primary" style={{ minWidth: 132 }} onClick={props.onToggleTimer}>
              {props.timerRunning ? <Pause size={17} /> : <Play size={17} />}
              {props.timerRunning ? 'Pause' : 'Start Focus'}
            </button>
            <button className="btn-soft" onClick={props.onResetTimer} title="Reset timer">
              <RotateCcw size={16} /> Reset
            </button>
          </div>

          {/* Custom minutes input */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(255,255,255,0.75)',
              padding: '8px 12px',
              borderRadius: 16,
              border: '1px solid #F5D5E2',
              marginBottom: 10,
            }}
          >
            <span className="muted" style={{ whiteSpace: 'nowrap' }}>Custom min:</span>
            <input
              type="number"
              min={1}
              max={180}
              className="input"
              style={{ padding: '6px 10px', maxWidth: 80, textAlign: 'center' }}
              value={customMinInput}
              onChange={(e) => setCustomMinInput(e.target.value)}
            />
            <button
              className="btn-soft"
              style={{ padding: '7px 12px', marginLeft: 'auto' }}
              onClick={() => {
                const n = Math.max(1, Math.min(180, Number(customMinInput) || 25));
                props.onSelectTimerMode('custom', n);
              }}
            >
              Set Timer
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 2px' }}>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>Auto-switch Focus ↔ Break</div>
              <div className="muted" style={{ fontSize: '0.7rem' }}>Gently flows to your next session</div>
            </div>
            <button
              className={`toggle ${props.autoSwitch ? 'on' : ''}`}
              onClick={props.onToggleAutoSwitch}
              aria-label="Toggle auto-switch"
            >
              <span className="toggle-knob" />
            </button>
          </div>
        </div>
      )}

      {/* === STOPWATCH === */}
      {props.subTab === 'stopwatch' && (
        <div className="tablet-grid-2">
          <div className="card hero" style={{ textAlign: 'center' }}>
            <div className="card-title-row" style={{ marginBottom: 4 }}>
              <h2 className="card-title">
                <Watch size={17} color="#7B5FC9" /> Cute Stopwatch
              </h2>
              <span className="badge mint">{props.swRunning ? 'Counting...' : 'Paused'}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6 }}>
              <MochiMascot mood={props.swRunning ? 'cheering' : 'happy'} size={62} />
            </div>

            <div className="stopwatch-digits">{formatStopwatch(props.swElapsedMs)}</div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button className="btn-primary" style={{ minWidth: 112 }} onClick={props.onToggleStopwatch}>
                {props.swRunning ? <Pause size={17} /> : <Play size={17} />}
                {props.swRunning ? 'Pause' : 'Start'}
              </button>
              <button
                className="btn-soft"
                onClick={props.onLapStopwatch}
                disabled={props.swElapsedMs === 0}
                style={{ opacity: props.swElapsedMs === 0 ? 0.5 : 1 }}
              >
                <Flag size={15} /> Lap
              </button>
              <button className="btn-soft" onClick={props.onResetStopwatch} aria-label="Reset stopwatch" title="Reset stopwatch">
                <RotateCcw size={15} />
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-title-row">
              <h3 className="card-title">🏁 Lap History</h3>
              <span className="badge">{props.swLaps.length} laps</span>
            </div>
            {props.swLaps.length === 0 ? (
              <div className="empty-state">
                Tap <strong>Lap</strong> while studying or practicing speed drills to save splits here!
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                {props.swLaps.map((lap, idx) => (
                  <div
                    key={lap.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '9px 12px',
                      borderRadius: 15,
                      background:
                        lap.id === fastestLapId
                          ? '#E5F6F0'
                          : lap.id === slowestLapId
                          ? '#FFE8EE'
                          : '#FFF8FB',
                      border: '1px solid #F6DAE5',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.82rem' }}>
                        Lap {props.swLaps.length - idx}
                      </span>
                      {lap.id === fastestLapId && <span className="badge mint">Fastest</span>}
                      {lap.id === slowestLapId && <span className="badge">Slowest</span>}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>+{formatStopwatch(lap.lapMs)}</div>
                      <div className="muted" style={{ fontSize: '0.68rem' }}>Total {formatStopwatch(lap.elapsedMs)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* === STUDY MUSIC === */}
      {props.subTab === 'music' && (
        <div className="tablet-grid-2">
          <div className="tablet-col">
          <div className="card hero">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className={`vinyl-disc ${props.musicPlaying ? 'spinning' : ''}`}>
                <span style={{ fontSize: 16 }}>🌸</span>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '1rem' }}>Cozy Study Radio</div>
                <div className="muted" style={{ fontSize: '0.76rem', marginTop: 2 }}>
                  {props.musicPlaying ? 'Playing gentle offline soundscape ♪' : 'Built-in Lo-fi & ambient mixer'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                  <button
                    className="btn-primary"
                    style={{ padding: '8px 16px', fontSize: '0.82rem' }}
                    onClick={props.onToggleMusic}
                  >
                    {props.musicPlaying ? <Pause size={15} /> : <Play size={15} />}
                    {props.musicPlaying ? 'Pause' : 'Play'}
                  </button>
                  <span className="badge lavender">100% Offline</span>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
              <Volume2 size={17} color="#E06184" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={props.masterVolume}
                onChange={(e) => props.onMasterVolumeChange(Number(e.target.value))}
                className="cute-slider"
                aria-label="Master volume"
              />
              <span className="muted" style={{ minWidth: 34, textAlign: 'right' }}>
                {Math.round(props.masterVolume * 100)}%
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
              <span className="muted" style={{ fontSize: '0.76rem' }}>
                Pause music automatically when timer ends
              </span>
              <button
                className={`toggle ${props.stopMusicOnTimerEnd ? 'on' : ''}`}
                onClick={props.onToggleStopMusicOnTimerEnd}
                aria-label="Stop music when timer ends"
              >
                <span className="toggle-knob" />
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-title-row">
              <h3 className="card-title">
                <Sparkles size={16} color="#7B5FC9" /> Cozy Mood Presets
              </h3>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
              {MUSIC_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  className="btn-soft"
                  style={{
                    justifyContent: 'flex-start',
                    padding: '10px 12px',
                    borderRadius: 16,
                    fontSize: '0.78rem',
                  }}
                  onClick={() => props.onApplyPreset(preset.layers)}
                >
                  <span style={{ fontSize: 16 }}>{preset.emoji}</span>
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>
          </div>
          </div>

          <div className="card">
            <div className="card-title-row">
              <h3 className="card-title">
                <SlidersHorizontal size={16} color="#E06184" /> Sound Mixer
              </h3>
              <span className="badge mint">Blend layers</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {SOUND_META.map((sound) => (
                <div key={sound.key}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
                    <div style={{ minWidth: 0 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                        {sound.emoji} {sound.label}
                      </span>
                      <span className="muted" style={{ fontSize: '0.68rem', marginLeft: 6 }}>
                        {sound.desc}
                      </span>
                    </div>
                    <span className="muted" style={{ fontSize: '0.74rem', flexShrink: 0 }}>
                      {Math.round(props.soundLayers[sound.key] * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={props.soundLayers[sound.key]}
                    onChange={(e) => props.onLayerChange(sound.key, Number(e.target.value))}
                    className="cute-slider"
                    aria-label={`${sound.label} volume`}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
