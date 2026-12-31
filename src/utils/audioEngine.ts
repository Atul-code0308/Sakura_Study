import { ALERT_SOUNDS, AlertSoundId, SoundLayers } from '../types';

/**
 * Zero-dependency Web Audio synthesizer for cozy offline Study Music & chimes.
 * Works inside Android WebView (Capacitor) and desktop/mobile browsers with no external MP3s!
 */
class StudyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private layerGains: Partial<Record<keyof SoundLayers, GainNode>> = {};
  private lofiTimer: number | null = null;
  private windChimeTimer: number | null = null;
  private isPlaying = false;
  private masterVolume = 0.65;
  private chimeVolume = 0.85;
  private alertSound: AlertSoundId = 'cozy_alarm';
  private activePreviewAudio: HTMLAudioElement | null = null;
  private layers: SoundLayers = {
    lofi: 0.55,
    rain: 0.35,
    fireplace: 0,
    brownNoise: 0,
    whiteNoise: 0,
    wind: 0,
    cafe: 0,
  };
  private chordIndex = 0;

  // Cozy jazzy Lo-fi chord progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7) in Hz
  private readonly chords: number[][] = [
    [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
    [164.81, 196.0, 246.94, 293.66, 392.0], // Em7
    [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
    [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
  ];

  private ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(type: 'white' | 'pink' | 'brown', seconds = 3): AudioBuffer {
    const ctx = this.ctx!;
    const bufferSize = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    } else if (type === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
        b6 = white * 0.115926;
      }
    } else {
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.8;
      }
    }
    return buffer;
  }

  private buildLoopLayer(
    key: keyof SoundLayers,
    type: 'white' | 'pink' | 'brown',
    filterType: BiquadFilterType,
    freq: number,
    q = 0.7,
    gainScale = 0.5
  ) {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.createNoiseBuffer(type, 4);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;

    const scaleGain = ctx.createGain();
    scaleGain.gain.value = gainScale;

    const userGain = ctx.createGain();
    userGain.gain.value = this.layers[key];

    source.connect(filter);
    filter.connect(scaleGain);
    scaleGain.connect(userGain);
    userGain.connect(this.masterGain!);
    source.start();

    this.layerGains[key] = userGain;
    return { source, filter, userGain };
  }

  private activeSources: AudioNode[] = [];

  private startAmbientNodes() {
    this.stopAmbientNodes();
    const ctx = this.ctx!;

    // Rain: gentle pink noise bandpass
    const rain = this.buildLoopLayer('rain', 'pink', 'bandpass', 1050, 0.5, 0.65);
    this.activeSources.push(rain.source);

    // Brown noise: deep cozy focus rumble
    const brown = this.buildLoopLayer('brownNoise', 'brown', 'lowpass', 320, 0.7, 0.42);
    this.activeSources.push(brown.source);

    // White noise: soft low-pass filtered crisp masking noise (gentle on ears)
    const white = this.buildLoopLayer('whiteNoise', 'white', 'lowpass', 3600, 0.5, 0.16);
    this.activeSources.push(white.source);

    // Fireplace: warm low crackle + rumble
    const fire = this.buildLoopLayer('fireplace', 'brown', 'bandpass', 240, 0.8, 0.55);
    this.activeSources.push(fire.source);

    // Cafe: softly muffled chatter-like mid rumble
    const cafe = this.buildLoopLayer('cafe', 'pink', 'bandpass', 520, 0.9, 0.48);
    this.activeSources.push(cafe.source);

    // Wind: breezy swept filter
    const wind = this.buildLoopLayer('wind', 'pink', 'bandpass', 620, 2.2, 0.35);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain);
    lfoGain.connect(wind.filter.frequency);
    lfo.start();
    this.activeSources.push(wind.source, lfo);

    // Lo-fi channel gain
    const lofiGain = ctx.createGain();
    lofiGain.gain.value = this.layers.lofi * 0.48;
    lofiGain.connect(this.masterGain!);
    this.layerGains.lofi = lofiGain;

    // Schedule warm Rhodes-like Lo-fi chords every 3.4s
    const playChord = () => {
      if (!this.isPlaying || !this.ctx || !this.layerGains.lofi) return;
      const now = this.ctx.currentTime;
      const chord = this.chords[this.chordIndex % this.chords.length];
      this.chordIndex++;

      const chordFilter = this.ctx.createBiquadFilter();
      chordFilter.type = 'lowpass';
      chordFilter.frequency.setValueAtTime(920, now);
      chordFilter.frequency.exponentialRampToValueAtTime(420, now + 3.2);
      chordFilter.connect(this.layerGains.lofi);

      chord.forEach((freq, idx) => {
        const osc = this.ctx!.createOscillator();
        const env = this.ctx!.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        // Tiny warm detune for vintage lo-fi feel
        osc.frequency.value = freq * (1 + (Math.random() - 0.5) * 0.004);
        const start = now + idx * 0.045;
        env.gain.setValueAtTime(0.0001, start);
        env.gain.exponentialRampToValueAtTime(idx === 0 ? 0.18 : 0.11, start + 0.09);
        env.gain.exponentialRampToValueAtTime(0.0001, start + 3.25);

        osc.connect(env);
        env.connect(chordFilter);
        osc.start(start);
        osc.stop(start + 3.35);
      });
    };

    playChord();
    this.lofiTimer = window.setInterval(playChord, 3400);

    // Occasional delicate wind chimes
    const chimeNotes = [523.25, 659.25, 783.99, 880.0, 1046.5];
    this.windChimeTimer = window.setInterval(() => {
      if (!this.isPlaying || !this.ctx || this.layers.wind <= 0.05) return;
      if (Math.random() > 0.55) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = chimeNotes[Math.floor(Math.random() * chimeNotes.length)];
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(this.layers.wind * 0.06, now + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
      osc.connect(env);
      env.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 2.2);
    }, 3200);
  }

  private stopAmbientNodes() {
    if (this.lofiTimer) {
      window.clearInterval(this.lofiTimer);
      this.lofiTimer = null;
    }
    if (this.windChimeTimer) {
      window.clearInterval(this.windChimeTimer);
      this.windChimeTimer = null;
    }
    this.activeSources.forEach((node) => {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore stopped nodes
      }
    });
    this.activeSources = [];
    this.layerGains = {};
  }

  start(layers: SoundLayers, masterVolume: number) {
    this.layers = { ...layers };
    this.masterVolume = masterVolume;
    this.ensureContext();
    this.isPlaying = true;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(masterVolume, this.ctx!.currentTime, 0.08);
    }
    this.startAmbientNodes();
  }

  stop() {
    this.isPlaying = false;
    this.stopAmbientNodes();
  }

  setMasterVolume(vol: number) {
    this.masterVolume = vol;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.06);
    }
  }

  setLayer(key: keyof SoundLayers, vol: number) {
    this.layers[key] = vol;
    const gain = this.layerGains[key];
    if (gain && this.ctx) {
      const scaled = key === 'lofi' ? vol * 0.48 : vol;
      gain.gain.setTargetAtTime(scaled, this.ctx.currentTime, 0.08);
    }
  }

  applyLayers(layers: SoundLayers) {
    this.layers = { ...layers };
    (Object.keys(layers) as (keyof SoundLayers)[]).forEach((k) => {
      this.setLayer(k, layers[k]);
    });
  }

  setAlertPreferences(sound: AlertSoundId, volume: number) {
    this.alertSound = sound;
    this.chimeVolume = Math.max(0.05, Math.min(1, volume));
  }

  /** Play the user's selected loud alert WAV (or boosted Web Audio chime fallback) */
  playChime(style: 'timer' | 'reminder' | 'check' = 'reminder', overrideSound?: AlertSoundId) {
    const soundId = overrideSound ?? this.alertSound;
    const vol = Math.max(0.05, Math.min(1, this.chimeVolume));

    if (style !== 'check' && soundId !== 'system') {
      const meta = ALERT_SOUNDS[soundId];
      if (meta.file) {
        try {
          if (this.activePreviewAudio) {
            this.activePreviewAudio.pause();
            this.activePreviewAudio.currentTime = 0;
          }
          const audio = new Audio(`/sounds/${meta.file}`);
          audio.volume = vol;
          this.activePreviewAudio = audio;
          audio.play().catch(() => this.playSynthChime(style, vol));
          return;
        } catch {
          // fallback below
        }
      }
    }

    this.playSynthChime(style, vol);
  }

  private playSynthChime(style: 'timer' | 'reminder' | 'check', vol: number) {
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes =
      style === 'check'
        ? [659.25, 880.0]
        : style === 'timer'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : [587.33, 739.99, 880.0, 1174.66];

    const peak = style === 'check' ? vol * 0.28 : vol * 0.65;

    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const env = this.ctx!.createGain();
      osc.type = style === 'check' ? 'sine' : 'triangle';
      const t = now + i * (style === 'check' ? 0.06 : 0.13);
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + (style === 'check' ? 0.22 : 0.72));
      osc.connect(env);
      env.connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.78);
    });
  }
}

export const studyAudio = new StudyAudioEngine();
