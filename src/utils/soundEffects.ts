const MUTE_SEND_SOUND_KEY = 'shat_masr_mute_send_sound';

// Web Audio API Synthesizer for rich interactive audio effects
class SoundController {
  private ctx: AudioContext | null = null;
  private ringInterval: ReturnType<typeof setInterval> | null = null;
  private audioPools: Map<string, { els: HTMLAudioElement[]; idx: number }> = new Map();

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        try {
          this.getContext();
        } catch {}
      };
      window.addEventListener('pointerdown', unlock, { passive: true, once: true });
      window.addEventListener('keydown', unlock, { passive: true, once: true });

      // Preload 3-slot round-robin <audio> pool per Ludo sound for zero-lag playback
      try {
        [
          '/sounds/dice-roll.wav',
          '/sounds/ludo-step.wav',
          '/sounds/ludo-capture.wav',
          '/sounds/ludo-star.wav',
          '/sounds/ludo-home.wav',
          '/sounds/ludo-win.wav',
        ].forEach((src) => {
          const els = Array.from({ length: 3 }, () => {
            const el = new Audio(src);
            el.preload = 'auto';
            return el;
          });
          this.audioPools.set(src, { els, idx: 0 });
        });
      } catch {}
    }
  }

  private playAudioAsset(src: string, volume: number, fallback: () => void) {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      fallback();
      return;
    }
    try {
      let pool = this.audioPools.get(src);
      if (!pool) {
        pool = {
          els: Array.from({ length: 3 }, () => {
            const el = new Audio(src);
            el.preload = 'auto';
            return el;
          }),
          idx: 0,
        };
        this.audioPools.set(src, pool);
      }
      const instance = pool.els[pool.idx % pool.els.length];
      pool.idx = (pool.idx + 1) % pool.els.length;
      if (instance.error || instance.readyState < 2) {
        fallback();
        return;
      }
      try {
        instance.currentTime = 0;
      } catch {}
      instance.volume = Math.max(0, Math.min(1, volume));
      const p = instance.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          fallback();
        });
      }
    } catch {
      fallback();
    }
  }

  isSendSoundMuted(): boolean {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_SEND_SOUND_KEY) === 'true';
    } catch {
      return false;
    }
  }

  setSendSoundMuted(muted: boolean) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MUTE_SEND_SOUND_KEY, muted ? 'true' : 'false');
      }
    } catch {}
  }

  private getContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // Jingle for sending a message
  playMessageSent() {
    if (this.isSendSoundMuted()) return;
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // Audio not permitted yet
    }
  }

  // Jingle for receiving a message
  playMessageReceived() {
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.16, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } catch {}
  }

  // Clear two-tone notification chime for alerts & friend requests
  playNotificationChime() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [659.25, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        gain.gain.setValueAtTime(0.15, now + idx * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.22);
      });
    } catch {}
  }

  private playSingleRingBurst() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [0, 0.24].forEach((offset) => {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, now + offset);
        osc2.frequency.setValueAtTime(480, now + offset);
        gain.gain.setValueAtTime(0.16, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start(now + offset);
        osc2.start(now + offset);
        osc1.stop(now + offset + 0.19);
        osc2.stop(now + offset + 0.19);
      });
    } catch {}
  }

  startCallRing() {
    this.stopCallRing();
    this.playSingleRingBurst();
    this.ringInterval = setInterval(() => {
      this.playSingleRingBurst();
    }, 2000);
  }

  stopCallRing() {
    if (this.ringInterval) {
      clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }

  // Luxury gift fanfare
  playGiftFanfare() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.08);
        gain.gain.setValueAtTime(0.18, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.4);
      });
    } catch {}
  }

  // Coins reward sound
  playCoinsReward() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [880, 1174.66, 1760].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.15, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.3);
      });
    } catch {}
  }

  // Mic toggle sound
  playMicToggle(active: boolean) {
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      if (active) {
        osc.frequency.setValueAtTime(392, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(784, ctx.currentTime + 0.1);
      } else {
        osc.frequency.setValueAtTime(650, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.1);
      }
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {}
  }

  // Tasbeeh click
  playTasbeehClick() {
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1200, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    } catch {}
  }

  private noiseBuffer: AudioBuffer | null = null;

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.025));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  // Crisp ivory/acrylic dice shake & wooden board settle sound
  playDiceRoll() {
    this.playDiceRollSynth();
  }

  private playDiceRollSynth() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);
      const clacks = [
        { t: 0.0, nFreq: 2650, bodyFreq: 310, vol: 0.19, dur: 0.024 },
        { t: 0.042, nFreq: 3250, bodyFreq: 380, vol: 0.16, dur: 0.022 },
        { t: 0.088, nFreq: 2400, bodyFreq: 285, vol: 0.21, dur: 0.026 },
        { t: 0.138, nFreq: 2980, bodyFreq: 340, vol: 0.17, dur: 0.023 },
        { t: 0.192, nFreq: 2150, bodyFreq: 250, vol: 0.14, dur: 0.026 },
        { t: 0.252, nFreq: 2720, bodyFreq: 305, vol: 0.11, dur: 0.022 },
        { t: 0.325, nFreq: 1850, bodyFreq: 215, vol: 0.13, dur: 0.032 },
        { t: 0.375, nFreq: 2280, bodyFreq: 265, vol: 0.08, dur: 0.025 },
      ];
      clacks.forEach((hit) => {
        const start = now + hit.t;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(hit.nFreq, start);
        filter.Q.setValueAtTime(3.2, start);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, start);
        nGain.gain.linearRampToValueAtTime(hit.vol, start + 0.0025);
        nGain.gain.exponentialRampToValueAtTime(0.001, start + hit.dur);
        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(ctx.destination);
        src.start(start);
        src.stop(start + hit.dur + 0.006);

        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hit.bodyFreq, start);
        osc.frequency.exponentialRampToValueAtTime(hit.bodyFreq * 0.52, start + hit.dur);
        oGain.gain.setValueAtTime(0.001, start);
        oGain.gain.linearRampToValueAtTime(hit.vol * 0.65, start + 0.002);
        oGain.gain.exponentialRampToValueAtTime(0.001, start + hit.dur + 0.004);
        osc.connect(oGain);
        oGain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + hit.dur + 0.008);
      });
    } catch {}
  }

  // Natural wooden backgammon ("الطاولة") piece hop sound per square step
  playLudoStep(stepIndex: number = 0) {
    this.playAudioAsset('/sounds/ludo-step.wav', 0.72, () => this.playLudoStepSynth(stepIndex));
  }

  private playLudoStepSynth(stepIndex: number = 0) {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1080 + (stepIndex % 3) * 95, now);
      filter.Q.setValueAtTime(2.8, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.11, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.026);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const baseWood = 205 + (stepIndex % 5) * 12;
      osc.frequency.setValueAtTime(baseWood, now);
      osc.frequency.exponentialRampToValueAtTime(118, now + 0.042);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.052);
    } catch {}
  }

  // Warm acoustic marimba chime when a Ludo token lands on a star safe square
  playLudoStarLand() {
    this.playAudioAsset('/sounds/ludo-star.wav', 0.8, () => this.playLudoStarLandSynth());
  }

  private playLudoStarLandSynth() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [587.33, 739.99, 880, 1174.66].forEach((freq, idx) => {
        const start = now + idx * 0.06;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        const overGain = ctx.createGain();
        osc.type = 'sine';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        overtone.frequency.setValueAtTime(freq * 2, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.13, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
        overGain.gain.setValueAtTime(0.001, start);
        overGain.gain.linearRampToValueAtTime(0.035, start + 0.008);
        overGain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
        osc.connect(gain);
        overtone.connect(overGain);
        gain.connect(ctx.destination);
        overGain.connect(ctx.destination);
        osc.start(start);
        overtone.start(start);
        osc.stop(start + 0.36);
        overtone.stop(start + 0.18);
      });
    } catch {}
  }

  // Warm celebratory chime when a Ludo token reaches the center home goal
  playLudoHomeEntry() {
    this.playAudioAsset('/sounds/ludo-home.wav', 0.85, () => this.playLudoHomeEntrySynth());
  }

  private playLudoHomeEntrySynth() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, idx) => {
        const start = now + idx * 0.068;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.15, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.44);
      });
    } catch {}
  }

  // Crisp heavy wood knock + punchy knock-back pop when capturing an opponent Ludo token
  playLudoCapture() {
    this.playAudioAsset('/sounds/ludo-capture.wav', 0.92, () => this.playLudoCaptureSynth());
  }

  private playLudoCaptureSynth() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1050, now);
      filter.Q.setValueAtTime(2.0, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.24, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.06);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(380, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(240, now + 0.095);
      sub.frequency.exponentialRampToValueAtTime(115, now + 0.17);
      subGain.gain.setValueAtTime(0.001, now + 0.095);
      subGain.gain.linearRampToValueAtTime(0.16, now + 0.1);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now + 0.095);
      sub.stop(now + 0.2);
    } catch {}
  }

  // Rich warm celebratory fanfare on full Ludo match victory
  playLudoWinFanfare() {
    this.playAudioAsset('/sounds/ludo-win.wav', 0.9, () => this.playLudoWinFanfareSynth());
  }

  private playLudoWinFanfareSynth() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const sequence = [
        { freq: 523.25, t: 0.0, dur: 0.28 },
        { freq: 659.25, t: 0.1, dur: 0.28 },
        { freq: 783.99, t: 0.2, dur: 0.3 },
        { freq: 1046.5, t: 0.32, dur: 0.55 },
        { freq: 783.99, t: 0.32, dur: 0.52 },
        { freq: 659.25, t: 0.32, dur: 0.52 },
      ];
      sequence.forEach((n) => {
        const start = now + n.t;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + n.dur + 0.03);
      });
    } catch {}
  }
}

export const sounds = new SoundController();
