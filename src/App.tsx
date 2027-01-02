import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Home,
  Timer,
  CheckSquare,
  BookOpen,
  CalendarHeart,
  CalendarDays,
  Settings,
  Bell,
  BellOff,
  Music,
  X,
  Volume2,
} from 'lucide-react';
import {
  ActiveAlert,
  AiUsageStats,
  AppSettings,
  DEFAULT_SETTINGS,
  DailyReminder,
  LapRecord,
  MonthlyGoal,
  PlannerEvent,
  SoundLayers,
  TabId,
  TimetableBlock,
  TodoItem,
} from './types';
import {
  INITIAL_EVENTS,
  INITIAL_GOALS,
  INITIAL_REMINDERS,
  INITIAL_TIMETABLE,
  INITIAL_TODOS,
  loadStorage,
  purgeLegacyDemoDataOnce,
  saveStorage,
} from './utils/storage';
import { studyAudio } from './utils/audioEngine';
import {
  cancelTimerNotification,
  checkNotificationPermission,
  requestExactAlarmPermissionIfNeeded,
  requestNotificationPermission,
  scheduleBackgroundTestNotification,
  scheduleTimerNotification,
  showBrowserNotification,
  subtractMinutes,
  syncNativeNotifications,
} from './utils/notifications';
import { FocusHub, FocusMode, FocusSubTab } from './components/FocusHub';
import { TasksView } from './components/TasksView';
import { PlannerView } from './components/PlannerView';
import { TimetableView } from './components/TimetableView';
import { HomeDashboard } from './components/HomeDashboard';
import { NotesView } from './components/NotesView';
import { SettingsView } from './components/SettingsView';
import { FloatingAiAssistant } from './components/FloatingAiAssistant';
import { MochiMascot } from './components/MochiMascot';
import { clearAllNotes } from './utils/notesDb';
import { loadAiUsage, resetAiUsage } from './utils/geminiAi';

const MODE_SECONDS: Record<Exclude<FocusMode, 'custom'>, number> = {
  pomodoro: 25 * 60,
  short: 5 * 60,
  long: 15 * 60,
};

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [focusSubTab, setFocusSubTab] = useState<FocusSubTab>('timer');
  const [nowTick, setNowTick] = useState(() => new Date());
  const [notifEnabled, setNotifEnabled] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [activeAlert, setActiveAlert] = useState<ActiveAlert | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const firedKeysRef = useRef<Set<string>>(new Set());
  const contentRef = useRef<HTMLElement | null>(null);

  const showStatusToast = useCallback((msg: string, durationMs = 3500) => {
    setStatusToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [activeTab, focusSubTab]);

  // Persisted app data
  const [todos, setTodos] = useState<TodoItem[]>(() => {
    purgeLegacyDemoDataOnce();
    return loadStorage('sakura_todos', INITIAL_TODOS);
  });
  const [reminders, setReminders] = useState<DailyReminder[]>(() => {
    purgeLegacyDemoDataOnce();
    return loadStorage('sakura_reminders', INITIAL_REMINDERS);
  });
  const [timetable, setTimetable] = useState<TimetableBlock[]>(() => {
    purgeLegacyDemoDataOnce();
    return loadStorage('sakura_timetable', INITIAL_TIMETABLE);
  });
  const [events, setEvents] = useState<PlannerEvent[]>(() => {
    purgeLegacyDemoDataOnce();
    return loadStorage('sakura_events', INITIAL_EVENTS);
  });
  const [goals, setGoals] = useState<MonthlyGoal[]>(() => {
    purgeLegacyDemoDataOnce();
    return loadStorage('sakura_goals', INITIAL_GOALS);
  });
  const [sessionsToday, setSessionsToday] = useState<number>(() =>
    loadStorage('sakura_sessions_today', 0)
  );
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadStorage<Partial<AppSettings>>('sakura_settings', DEFAULT_SETTINGS),
  }));
  const [aiUsage, setAiUsage] = useState<AiUsageStats>(() => loadAiUsage());

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.defaultFocusMin !== undefined && !timerRunningRef.current && timerModeRef.current === 'pomodoro') {
        setTimerTotalSec(patch.defaultFocusMin * 60);
        setTimerRemainingSec(patch.defaultFocusMin * 60);
      }
      if (patch.defaultBreakMin !== undefined && !timerRunningRef.current && timerModeRef.current === 'short') {
        setTimerTotalSec(patch.defaultBreakMin * 60);
        setTimerRemainingSec(patch.defaultBreakMin * 60);
      }
      return next;
    });
  }, []);

  // Timer state (lives at root so it keeps running on any tab!)
  const [timerMode, setTimerMode] = useState<FocusMode>('pomodoro');
  const [timerTotalSec, setTimerTotalSec] = useState(() => settings.defaultFocusMin * 60);
  const [timerRemainingSec, setTimerRemainingSec] = useState(() => settings.defaultFocusMin * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const timerRunningRef = useRef(timerRunning);
  const timerModeRef = useRef(timerMode);
  useEffect(() => {
    timerRunningRef.current = timerRunning;
    timerModeRef.current = timerMode;
  }, [timerRunning, timerMode]);
  const [autoSwitch, setAutoSwitch] = useState(true);
  const [stopMusicOnTimerEnd, setStopMusicOnTimerEnd] = useState(false);

  // Stopwatch state
  const [swElapsedMs, setSwElapsedMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [swLaps, setSwLaps] = useState<LapRecord[]>([]);
  const swStartRef = useRef<number>(0);
  const swBaseRef = useRef<number>(0);

  // Study Music state
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.65);
  const [soundLayers, setSoundLayers] = useState<SoundLayers>({
    lofi: 0.6,
    rain: 0.3,
    fireplace: 0,
    brownNoise: 0,
    whiteNoise: 0,
    wind: 0.2,
    cafe: 0,
  });

  // Persist to localStorage
  useEffect(() => saveStorage('sakura_todos', todos), [todos]);
  useEffect(() => saveStorage('sakura_reminders', reminders), [reminders]);
  useEffect(() => saveStorage('sakura_timetable', timetable), [timetable]);
  useEffect(() => saveStorage('sakura_events', events), [events]);
  useEffect(() => saveStorage('sakura_goals', goals), [goals]);
  useEffect(() => saveStorage('sakura_sessions_today', sessionsToday), [sessionsToday]);
  useEffect(() => {
    saveStorage('sakura_settings', settings);
    studyAudio.setAlertPreferences(settings.alertSound, settings.chimeVolume);
  }, [settings]);

  // Sync native Capacitor Local Notifications whenever reminders, timetable, or alert settings change
  useEffect(() => {
    void checkNotificationPermission().then((granted) => {
      setNotifEnabled(granted);
      if (granted) {
        void syncNativeNotifications(reminders, timetable, settings);
      }
    });
  }, [reminders, timetable, settings.alertSound, settings.vibration]);

  const triggerAlert = useCallback(
    (title: string, subtitle: string, source: 'timer' | 'daily' | 'timetable') => {
      studyAudio.playChime(source === 'timer' ? 'timer' : 'reminder');
      void showBrowserNotification(title, subtitle, settings.vibration);
      setActiveAlert({
        id: `${Date.now()}`,
        title,
        subtitle,
        source,
        timestamp: Date.now(),
      });
    },
    [settings.vibration]
  );

  // Live clock tick + in-app reminder scheduler (Daily + Timetable-synced!)
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      setNowTick(now);

      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const currentTime = `${hh}:${mm}`;
      const currentDay = now.getDay();
      const dateStamp = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${currentTime}`;

      // Check Daily Reminders
      for (const rem of reminders) {
        if (!rem.enabled) continue;
        if (!rem.days.includes(currentDay)) continue;
        if (rem.time === currentTime) {
          const key = `daily-${rem.id}-${dateStamp}`;
          if (!firedKeysRef.current.has(key)) {
            firedKeysRef.current.add(key);
            triggerAlert(`${rem.emoji} ${rem.title}`, rem.note || 'Your daily Sakura Study reminder!', 'daily');
          }
        }
      }

      // Check Timetable-synced Reminders
      for (const block of timetable) {
        if (!block.reminderEnabled) continue;
        const sub = subtractMinutes(block.startTime, block.reminderMinutesBefore);
        const alertDay = (block.day + sub.dayOffset + 7) % 7;
        if (alertDay === currentDay && sub.time === currentTime) {
          const key = `tt-${block.id}-${dateStamp}`;
          if (!firedKeysRef.current.has(key)) {
            firedKeysRef.current.add(key);
            const lead =
              block.reminderMinutesBefore === 0
                ? 'is starting now!'
                : `starts in ${block.reminderMinutesBefore} min`;
            triggerAlert(
              `${block.emoji} ${block.subject} ${lead}`,
              block.room ? `${block.startTime}–${block.endTime} · ${block.room}` : `${block.startTime}–${block.endTime}`,
              'timetable'
            );
          }
        }
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [reminders, timetable, triggerAlert]);

  const timerEndAtRef = useRef<number | null>(null);

  // Focus Timer interval (wall-clock accurate + schedules native Android alarm for closed-app alerts!)
  useEffect(() => {
    if (!timerRunning) {
      timerEndAtRef.current = null;
      void cancelTimerNotification();
      return;
    }

    const isBreak = timerMode === 'short' || timerMode === 'long';
    timerEndAtRef.current = Date.now() + timerRemainingSec * 1000;
    void scheduleTimerNotification(timerRemainingSec, isBreak, settings);

    const id = window.setInterval(() => {
      const endAt = timerEndAtRef.current;
      const nextRemaining = endAt ? Math.max(0, Math.ceil((endAt - Date.now()) / 1000)) : 0;

      if (nextRemaining <= 0) {
        window.clearInterval(id);
        timerEndAtRef.current = null;
        void cancelTimerNotification();

        if (stopMusicOnTimerEnd && musicPlaying) {
          studyAudio.stop();
          setMusicPlaying(false);
        }

        if (timerMode === 'pomodoro' || timerMode === 'custom') {
          setSessionsToday((s) => s + 1);
          triggerAlert('🌸 Focus session complete!', 'Great job! Take a cozy little break.', 'timer');
          if (autoSwitch) {
            setTimerMode('short');
            setTimerTotalSec(MODE_SECONDS.short);
            setTimerRemainingSec(MODE_SECONDS.short);
            setTimerRunning(false);
            return;
          }
        } else {
          triggerAlert('✨ Break finished!', 'Ready to blossom back into focus?', 'timer');
          if (autoSwitch) {
            setTimerMode('pomodoro');
            setTimerTotalSec(MODE_SECONDS.pomodoro);
            setTimerRemainingSec(MODE_SECONDS.pomodoro);
            setTimerRunning(false);
            return;
          }
        }
        setTimerRemainingSec(0);
        setTimerRunning(false);
        return;
      }

      setTimerRemainingSec(nextRemaining);
    }, 500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerRunning, timerMode, autoSwitch, stopMusicOnTimerEnd, musicPlaying, triggerAlert]);

  // Stopwatch high-precision ticker
  useEffect(() => {
    if (!swRunning) return;
    swStartRef.current = performance.now();
    const id = window.setInterval(() => {
      setSwElapsedMs(swBaseRef.current + (performance.now() - swStartRef.current));
    }, 35);
    return () => window.clearInterval(id);
  }, [swRunning]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => studyAudio.stop();
  }, []);

  // Handlers
  const handleSelectTimerMode = (mode: FocusMode, customMinutes?: number) => {
    setTimerRunning(false);
    setTimerMode(mode);
    const secs =
      mode === 'custom'
        ? Math.max(1, customMinutes || settings.defaultFocusMin) * 60
        : mode === 'pomodoro'
        ? settings.defaultFocusMin * 60
        : mode === 'short'
        ? settings.defaultBreakMin * 60
        : MODE_SECONDS.long;
    setTimerTotalSec(secs);
    setTimerRemainingSec(secs);
  };

  const handleToggleStopwatch = () => {
    if (swRunning) {
      swBaseRef.current = swElapsedMs;
      setSwRunning(false);
    } else {
      swStartRef.current = performance.now();
      setSwRunning(true);
    }
  };

  const handleLapStopwatch = () => {
    const prevTotal = swLaps.length > 0 ? swLaps[0].elapsedMs : 0;
    setSwLaps((prev) => [
      { id: Date.now(), elapsedMs: swElapsedMs, lapMs: Math.max(0, swElapsedMs - prevTotal) },
      ...prev,
    ]);
    studyAudio.playChime('check');
  };

  const handleResetStopwatch = () => {
    setSwRunning(false);
    swBaseRef.current = 0;
    setSwElapsedMs(0);
    setSwLaps([]);
  };

  const handleToggleMusic = () => {
    if (musicPlaying) {
      studyAudio.stop();
      setMusicPlaying(false);
    } else {
      studyAudio.start(soundLayers, masterVolume);
      setMusicPlaying(true);
    }
  };

  const handleMasterVolumeChange = (v: number) => {
    setMasterVolume(v);
    studyAudio.setMasterVolume(v);
  };

  const handleLayerChange = (layer: keyof SoundLayers, v: number) => {
    setSoundLayers((prev) => ({ ...prev, [layer]: v }));
    studyAudio.setLayer(layer, v);
  };

  const handleApplyPreset = (layers: SoundLayers) => {
    setSoundLayers(layers);
    if (musicPlaying) {
      studyAudio.applyLayers(layers);
    } else {
      studyAudio.start(layers, masterVolume);
      setMusicPlaying(true);
    }
  };

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission();
    setNotifEnabled(granted);
    if (granted) {
      await requestExactAlarmPermissionIfNeeded();
      await syncNativeNotifications(reminders, timetable, settings);
      triggerAlert('🔔 Alerts enabled!', 'Reminders & timer alarms will now fire even when closed.', 'daily');
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      triggerAlert(
        '🔕 Notifications blocked',
        'Please allow notifications & Alarms in Android Settings → Apps → Sakura Study.',
        'daily'
      );
    } else {
      triggerAlert('🌸 In-app alerts ready!', 'Cute sound + popup alerts work while this app is open.', 'daily');
    }
  };

  const handleBackgroundTest = async () => {
    const result = await scheduleBackgroundTestNotification(settings);
    if (result === 'native') {
      setNotifEnabled(true);
      setActiveAlert({
        id: `${Date.now()}`,
        title: '⏳ 10s Test Scheduled!',
        subtitle: 'Close/lock Sakura Study right now — Android will ring in 10 seconds!',
        source: 'daily',
        timestamp: Date.now(),
      });
    } else if (result === 'web') {
      setNotifEnabled(true);
      setActiveAlert({
        id: `${Date.now()}`,
        title: '⏳ 10s Browser Test Scheduled',
        subtitle: 'Keep the browser running to see the alert. For closed-app alarms, use the APK.',
        source: 'daily',
        timestamp: Date.now(),
      });
    } else {
      triggerAlert(
        '🔕 Notifications blocked',
        'Tap Allow in Android Settings → Apps → Sakura Study → Notifications.',
        'daily'
      );
    }
  };

  const handleNavigate = (tab: TabId, focusSub?: FocusSubTab) => {
    setActiveTab(tab);
    if (focusSub) setFocusSubTab(focusSub);
  };

  return (
    <div
      className="app-stage"
      data-theme={settings.theme}
      data-bounce={String(settings.bounceMascot)}
    >
      <div className="phone-shell">
        {/* Soft Floating Sakura Petals Background (paused inside Notes for silky 120Hz writing) */}
        {settings.showPetals && activeTab !== 'notes' && (
          <div className="petal-layer" aria-hidden="true">
            <span className="petal" style={{ left: '8%', animationDuration: '14s', animationDelay: '0s' }} />
            <span className="petal lav" style={{ left: '28%', animationDuration: '18s', animationDelay: '3s' }} />
            <span className="petal" style={{ left: '54%', animationDuration: '16s', animationDelay: '6s' }} />
            <span className="petal lav" style={{ left: '76%', animationDuration: '20s', animationDelay: '2s' }} />
            <span className="petal" style={{ left: '91%', animationDuration: '15s', animationDelay: '8s' }} />
          </div>
        )}

        {/* Floating Cute Alert Banner */}
        {activeAlert && (
          <div className="alert-banner" role="alert">
            <MochiMascot mood="alert" size={44} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#4A3540' }}>
                {activeAlert.title}
              </div>
              <div className="muted" style={{ fontSize: '0.75rem', marginTop: 2 }}>
                {activeAlert.subtitle}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 7 }}>
                <button
                  className="btn-soft sakura-active"
                  style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                  onClick={() => setActiveAlert(null)}
                >
                  Got it!
                </button>
              </div>
            </div>
            <button
              className="icon-btn"
              style={{ width: 28, height: 28, borderRadius: 999 }}
              onClick={() => setActiveAlert(null)}
              aria-label="Dismiss alert"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Header */}
        <header className="app-header">
          <div className="brand-row">
            <div className="brand-badge" style={{ overflow: 'hidden', padding: 0 }}>
              <img
                src="/icon-192.png"
                alt="Sakura Study panda icon"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div>
              <h1 className="brand-title">Sakura Study</h1>
              <div className="brand-sub">Cozy Android Study Buddy</div>
            </div>
          </div>
          <div className="header-actions">
            <button
              className={`icon-chip ${musicPlaying ? 'active' : ''}`}
              onClick={handleToggleMusic}
              title={musicPlaying ? 'Pause Study Music' : 'Play Study Music'}
            >
              {musicPlaying ? <Volume2 size={14} /> : <Music size={14} />}
              <span>{musicPlaying ? 'On' : 'Music'}</span>
            </button>
            <button
              className="icon-btn"
              onClick={handleEnableNotifications}
              title={notifEnabled ? 'Notifications enabled' : 'Enable reminder alerts'}
              style={{
                background: notifEnabled ? 'var(--sakura-pale)' : '#FFFFFF',
                color: notifEnabled ? 'var(--sakura-deep)' : 'var(--cocoa-muted)',
              }}
            >
              {notifEnabled ? <Bell size={16} /> : <BellOff size={16} />}
            </button>
            <button
              className="icon-btn"
              onClick={() => setActiveTab('settings')}
              title="Settings"
              aria-label="Open settings"
              style={{
                background: activeTab === 'settings' ? 'var(--sakura-pale)' : '#FFFFFF',
                color: activeTab === 'settings' ? 'var(--sakura-deep)' : 'var(--cocoa-muted)',
              }}
            >
              <Settings size={16} />
            </button>
          </div>
        </header>

        {/* Main Scrollable View */}
        <main className="app-content" ref={contentRef}>
          {activeTab === 'home' && (
            <HomeDashboard
              nickname={settings.nickname}
              nowTick={nowTick}
              todos={todos}
              timetable={timetable}
              reminders={reminders}
              timerRemainingSec={timerRemainingSec}
              timerRunning={timerRunning}
              timerSessionsToday={sessionsToday}
              musicPlaying={musicPlaying}
              onNavigate={handleNavigate}
              onToggleMusic={handleToggleMusic}
              onToggleTimer={() => setTimerRunning((v) => !v)}
            />
          )}

          {activeTab === 'focus' && (
            <FocusHub
              subTab={focusSubTab}
              onSubTabChange={setFocusSubTab}
              timerMode={timerMode}
              timerRemainingSec={timerRemainingSec}
              timerTotalSec={timerTotalSec}
              timerRunning={timerRunning}
              timerSessionsToday={sessionsToday}
              autoSwitch={autoSwitch}
              defaultFocusMin={settings.defaultFocusMin}
              defaultBreakMin={settings.defaultBreakMin}
              onSelectTimerMode={handleSelectTimerMode}
              onToggleTimer={() => setTimerRunning((v) => !v)}
              onResetTimer={() => handleSelectTimerMode(timerMode, Math.round(timerTotalSec / 60))}
              onToggleAutoSwitch={() => setAutoSwitch((v) => !v)}
              swElapsedMs={swElapsedMs}
              swRunning={swRunning}
              swLaps={swLaps}
              onToggleStopwatch={handleToggleStopwatch}
              onLapStopwatch={handleLapStopwatch}
              onResetStopwatch={handleResetStopwatch}
              musicPlaying={musicPlaying}
              masterVolume={masterVolume}
              soundLayers={soundLayers}
              stopMusicOnTimerEnd={stopMusicOnTimerEnd}
              onToggleMusic={handleToggleMusic}
              onMasterVolumeChange={handleMasterVolumeChange}
              onLayerChange={handleLayerChange}
              onApplyPreset={handleApplyPreset}
              onToggleStopMusicOnTimerEnd={() => setStopMusicOnTimerEnd((v) => !v)}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksView
              todos={todos}
              onAddTodo={(t) => {
                setTodos((prev) => [
                  { ...t, id: `todo-${Date.now()}`, completed: false, createdAt: Date.now() },
                  ...prev,
                ]);
                studyAudio.playChime('check');
              }}
              onToggleTodo={(id) => {
                setTodos((prev) =>
                  prev.map((t) => {
                    if (t.id === id) {
                      if (!t.completed) studyAudio.playChime('check');
                      return { ...t, completed: !t.completed };
                    }
                    return t;
                  })
                );
              }}
              onDeleteTodo={(id) => setTodos((prev) => prev.filter((t) => t.id !== id))}
              reminders={reminders}
              onAddReminder={(r) => {
                setReminders((prev) => [...prev, { ...r, id: `rem-${Date.now()}`, enabled: true }]);
                studyAudio.playChime('check');
              }}
              onToggleReminder={(id) =>
                setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)))
              }
              onDeleteReminder={(id) => setReminders((prev) => prev.filter((r) => r.id !== id))}
              onTestReminder={(title, subtitle, source) => triggerAlert(title, subtitle, source)}
            />
          )}

          {activeTab === 'plan' && (
            <PlannerView
              events={events}
              goals={goals}
              onAddEvent={(ev) => {
                setEvents((prev) => [...prev, { ...ev, id: `ev-${Date.now()}`, completed: false }]);
                studyAudio.playChime('check');
              }}
              onToggleEvent={(id) =>
                setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, completed: !e.completed } : e)))
              }
              onDeleteEvent={(id) => setEvents((prev) => prev.filter((e) => e.id !== id))}
              onAddGoal={(month, title) =>
                setGoals((prev) => [...prev, { id: `g-${Date.now()}`, month, title, completed: false }])
              }
              onToggleGoal={(id) =>
                setGoals((prev) => prev.map((g) => (g.id === id ? { ...g, completed: !g.completed } : g)))
              }
              onDeleteGoal={(id) => setGoals((prev) => prev.filter((g) => g.id !== id))}
            />
          )}

          {activeTab === 'timetable' && (
            <TimetableView
              blocks={timetable}
              nowTick={nowTick}
              defaultLeadMinutes={settings.defaultLeadMinutes}
              onAddBlock={(b) => {
                setTimetable((prev) => [...prev, { ...b, id: `tt-${Date.now()}` }]);
                studyAudio.playChime('check');
              }}
              onToggleBlockReminder={(id) =>
                setTimetable((prev) =>
                  prev.map((b) => (b.id === id ? { ...b, reminderEnabled: !b.reminderEnabled } : b))
                )
              }
              onUpdateBlockLeadTime={(id, mins) =>
                setTimetable((prev) =>
                  prev.map((b) => (b.id === id ? { ...b, reminderMinutesBefore: mins } : b))
                )
              }
              onDeleteBlock={(id) => setTimetable((prev) => prev.filter((b) => b.id !== id))}
              onTestAlert={(title, subtitle, source) => triggerAlert(title, subtitle, source)}
              onBackgroundTest={handleBackgroundTest}
            />
          )}

          {activeTab === 'notes' && (
            <NotesView timetable={timetable} onToast={showStatusToast} />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              aiUsage={aiUsage}
              notifEnabled={notifEnabled}
              onUpdateSettings={updateSettings}
              onAiUsageChange={setAiUsage}
              onResetAiUsage={() => {
                setAiUsage(resetAiUsage());
                showStatusToast('AI usage counter reset to 0');
              }}
              onEnableNotifications={handleEnableNotifications}
              onBackgroundTest={handleBackgroundTest}
              onClearCompletedTodos={() => {
                setTodos((prev) => prev.filter((t) => !t.completed));
                triggerAlert('✨ All tidy!', 'Completed tasks have been cleared.', 'daily');
              }}
              onResetAllData={() => {
                setTodos(INITIAL_TODOS);
                setReminders(INITIAL_REMINDERS);
                setTimetable(INITIAL_TIMETABLE);
                setEvents(INITIAL_EVENTS);
                setGoals(INITIAL_GOALS);
                setSessionsToday(0);
                setSettings(DEFAULT_SETTINGS);
                setAiUsage(resetAiUsage());
                void clearAllNotes();
                triggerAlert('🐼 App reset!', 'All data cleared and default settings restored.', 'daily');
              }}
              onToast={showStatusToast}
            />
          )}
        </main>

        {/* Compact Floating Panda AI Button & Popover */}
        <FloatingAiAssistant
          settings={settings}
          aiUsage={aiUsage}
          activeTab={activeTab}
          todos={todos}
          timetable={timetable}
          onAiUsageChange={setAiUsage}
          onOpenSettings={() => setActiveTab('settings')}
          onApplyMusicMix={handleApplyPreset}
          onToast={showStatusToast}
        />

        {/* Auto-dismissing 3.5s Status Toast */}
        {statusToast && (
          <div className="status-toast" role="status" onClick={() => setStatusToast(null)}>
            <span>{statusToast}</span>
          </div>
        )}

        {/* Bottom Android-style Navigation Bar (turns into left rail on landscape/tablets!) */}
        <div className="bottom-nav-wrap">
          <nav className="bottom-nav" aria-label="Main navigation">
            <button
              className={`nav-item ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => setActiveTab('home')}
            >
              <Home size={19} strokeWidth={activeTab === 'home' ? 2.5 : 2} />
              <span>Home</span>
            </button>
            <button
              className={`nav-item ${activeTab === 'focus' ? 'active' : ''}`}
              onClick={() => setActiveTab('focus')}
            >
              <Timer size={19} strokeWidth={activeTab === 'focus' ? 2.5 : 2} />
              <span>Focus</span>
            </button>
            <button
              className={`nav-item ${activeTab === 'tasks' ? 'active' : ''}`}
              onClick={() => setActiveTab('tasks')}
            >
              <CheckSquare size={19} strokeWidth={activeTab === 'tasks' ? 2.5 : 2} />
              <span>Tasks</span>
            </button>
            <button
              className={`nav-item ${activeTab === 'notes' ? 'active' : ''}`}
              onClick={() => setActiveTab('notes')}
            >
              <BookOpen size={19} strokeWidth={activeTab === 'notes' ? 2.5 : 2} />
              <span>Notes</span>
            </button>
            <button
              className={`nav-item ${activeTab === 'plan' ? 'active' : ''}`}
              onClick={() => setActiveTab('plan')}
            >
              <CalendarHeart size={19} strokeWidth={activeTab === 'plan' ? 2.5 : 2} />
              <span>Plan</span>
            </button>
            <button
              className={`nav-item ${activeTab === 'timetable' ? 'active' : ''}`}
              onClick={() => setActiveTab('timetable')}
            >
              <CalendarDays size={19} strokeWidth={activeTab === 'timetable' ? 2.5 : 2} />
              <span>Time</span>
            </button>
          </nav>
        </div>
      </div>

      <div className="desktop-hint">
        <span>📱</span>
        <span>Sakura Study Android Preview · Full-screen & installable on phones</span>
      </div>
    </div>
  );
}

export default App;
