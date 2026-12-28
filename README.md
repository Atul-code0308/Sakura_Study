# Sakura Study — Cute Android Study App

A cozy pastel-sakura Android study companion built with **React + TypeScript + Vite + Capacitor**.

## Included Features
- **Timer**: Pomodoro (25m focus / 5m break / 15m rest) + custom duration timer, circular progress ring, cute Mochi bunny mascot moods, session counter, auto-switch, and gentle completion chime.
- **Stop watch**: High-precision stopwatch with Start/Pause/Lap/Reset and lap history highlighting fastest & slowest laps.
- **Study Music**: 100% offline built-in Web Audio API ambient soundscape mixer (Lo-fi chords, soft rain, brown noise, fireplace, sakura breeze & chimes, study cafe) with one-tap mood presets, vinyl disc animation, master volume, and auto-pause on timer end.
- **To-do list**: Add/complete/delete tasks with categories (`Study`, `Homework`, `Self-care`, `Personal`), cute priority badges, optional due time, filters, and live progress bar.
- **Daily reminder**: Recurring daily reminders with custom weekday selection, emoji/color themes, enable/disable toggle, and Test Alert preview.
- **Monthly planner**: Interactive pastel calendar grid with event dots, day agenda CRUD, and monthly mini-goals tracker.
- **Timetable**: Weekly class/study schedule with Day selector, full Week overview, live "Happening now" indicator, and pastel color blocks.
- **Reminder according to timetable**: Automatic reminders derived directly from your weekly timetable with customizable lead time (at start, 5m, 10m, 15m, or 30m before), live countdowns in the **Alerts** tab, and instant Test Alert preview.
- **Cute interface**: Cozy Pastel Sakura design system with rounded cards, floating petals, expressive inline SVG Mochi bunny mascot, and Android-style bottom navigation bar.

## Run Locally (Preview in Browser)
```bash
npm install
npm run dev
```
Open the local URL shown in your terminal. On desktop it previews inside a cozy phone frame; on Android phones it runs full-screen.

## Install Immediately on Android (PWA)
1. Deploy or serve the built `dist/` folder over HTTPS (or localhost tunnel).
2. Open it in **Chrome on Android**.
3. Tap the menu (`⋮`) → **Install app / Add to Home screen**.

## Build a Native Android APK with Capacitor
Once **Android Studio** (with Android SDK & Java JDK 17+) is installed:
```bash
npm run build
npx cap sync android
npx cap open android
```
In Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

Native Android **Local Notifications** are already wired up in `src/utils/notifications.ts` via `@capacitor/local-notifications`, so daily reminders and timetable-synced reminders will automatically schedule as native Android repeating notifications when running inside the APK!
