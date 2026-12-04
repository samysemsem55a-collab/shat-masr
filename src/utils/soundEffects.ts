const MUTE_SEND_SOUND_KEY = 'shat_masr_mute_send_sound';
const MUTE_NOTIF_SOUND_KEY = 'shat_masr_mute_notif_sound';

// Web Audio API Synthesizer + DynamicsCompressor for rich, loud interactive audio effects
class SoundController {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private ringInterval: ReturnType<typeof setInterval> | null = null;
  private audioPools: Map<string, { els: HTMLAudioElement[]; idx: number }> = new Map();
  private iosAudioUnlocked = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        try {
          const ctx = this.getContext();
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          // iOS Safari Web Audio unlock via 1-sample silent buffer playback
          if (!this.iosAudioUnlocked) {
            try {
              const silentBuf = ctx.createBuffer(1, 1, 22050);
              const src = ctx.createBufferSource();
              src.buffer = silentBuf;
              src.connect(ctx.destination);
              src.start(0);
              this.iosAudioUnlocked = true;
            } catch {}
          }
          // Pre-warm audio pool elements silently on first gesture for mobile playback
          this.audioPools.forEach((pool) => {
            pool.els.forEach((el) => {
              try {
                if (el.readyState === 0) el.load();
              } catch {}
            });
          });
        } catch {}
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('touchstart', unlock, { passive: true });
      window.addEventListener('click', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });

      // Preload 3-slot round-robin <audio> pool per Ludo sound for zero-lag loud playback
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

  isNotifSoundMuted(): boolean {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_NOTIF_SOUND_KEY) === 'true';
    } catch {
      return false;
    }
  }

  setNotifSoundMuted(muted: boolean) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MUTE_NOTIF_SOUND_KEY, muted ? 'true' : 'false');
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

  private getOutputNode(ctx: AudioContext): AudioNode {
    if (!this.compressor || this.compressor.context !== ctx) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(16, ctx.currentTime);
      comp.ratio.setValueAtTime(4, ctx.currentTime);
      comp.attack.setValueAtTime(0.002, ctx.currentTime);
      comp.release.setValueAtTime(0.12, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(1.75, ctx.currentTime);
      comp.connect(master);
      master.connect(ctx.destination);

      this.compressor = comp;
      this.masterGain = master;
    }
    return this.compressor;
  }

  // Jingle for sending a message
  playMessageSent() {
    if (this.isSendSoundMuted()) return;
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
      gain.gain.setValueAtTime(0.26, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } catch {
      // Audio not permitted yet
    }
  }

  // Jingle for receiving a message
  playMessageReceived() {
    if (this.isNotifSoundMuted()) return;
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.36, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } catch {}
  }

  // Clear crisp three-tone notification chime for alerts & friend requests
  playNotificationChime() {
    if (this.isNotifSoundMuted()) return;
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      [659.25, 880, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.085);
        gain.gain.setValueAtTime(0.36, now + idx * 0.085);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.24);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now + idx * 0.085);
        osc.stop(now + idx * 0.085 + 0.24);
      });
    } catch {}
  }

  private playSingleRingBurst() {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      [0, 0.24].forEach((offset) => {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(523.25, now + offset);
        osc2.frequency.setValueAtTime(659.25, now + offset);
        gain.gain.setValueAtTime(0.45, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.21);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(out);
        osc1.start(now + offset);
        osc2.start(now + offset);
        osc1.stop(now + offset + 0.22);
        osc2.stop(now + offset + 0.22);
      });
    } catch {}
  }

  startCallRing() {
    this.stopCallRing();
    this.playSingleRingBurst();
    this.ringInterval = setInterval(() => {
      this.playSingleRingBurst();
    }, 1700);
  }

  stopCallRing() {
    if (this.ringInterval) {
      clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }

  // Luxury gift fanfare
  playGiftFanfare() {
    if (this.isNotifSoundMuted()) return;
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.08);
        gain.gain.setValueAtTime(0.36, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.42);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.42);
      });
    } catch {}
  }

  // Coins reward sound
  playCoinsReward() {
    if (this.isNotifSoundMuted()) return;
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      [880, 1174.66, 1760].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.32, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.32);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.32);
      });
    } catch {}
  }

  // Mic toggle sound
  playMicToggle(active: boolean) {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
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
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(out);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {}
  }

  // Tasbeeh click
  playTasbeehClick() {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1200, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      osc.connect(gain);
      gain.connect(out);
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

  // LOUD crisp ivory/acrylic dice shake & wooden board settle sound
  playDiceRoll() {
    this.playAudioAsset('/sounds/dice-roll.wav', 1.0, () => this.playDiceRollSynth());
  }

  private playDiceRollSynth() {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);
      const clacks = [
        { t: 0.0, nFreq: 2650, bodyFreq: 310, vol: 0.45, dur: 0.024 },
        { t: 0.042, nFreq: 3250, bodyFreq: 380, vol: 0.4, dur: 0.022 },
        { t: 0.088, nFreq: 2400, bodyFreq: 285, vol: 0.48, dur: 0.026 },
        { t: 0.138, nFreq: 2980, bodyFreq: 340, vol: 0.42, dur: 0.023 },
        { t: 0.192, nFreq: 2150, bodyFreq: 250, vol: 0.36, dur: 0.026 },
        { t: 0.252, nFreq: 2720, bodyFreq: 305, vol: 0.32, dur: 0.022 },
        { t: 0.325, nFreq: 1850, bodyFreq: 215, vol: 0.34, dur: 0.032 },
        { t: 0.375, nFreq: 2280, bodyFreq: 265, vol: 0.26, dur: 0.025 },
      ];
      clacks.forEach((hit) => {
        const start = now + hit.t;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(hit.nFreq, start);
        filter.Q.setValueAtTime(3.0, start);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, start);
        nGain.gain.linearRampToValueAtTime(hit.vol, start + 0.0025);
        nGain.gain.exponentialRampToValueAtTime(0.001, start + hit.dur);
        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(out);
        src.start(start);
        src.stop(start + hit.dur + 0.006);

        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hit.bodyFreq, start);
        osc.frequency.exponentialRampToValueAtTime(hit.bodyFreq * 0.52, start + hit.dur);
        oGain.gain.setValueAtTime(0.001, start);
        oGain.gain.linearRampToValueAtTime(hit.vol * 0.72, start + 0.002);
        oGain.gain.exponentialRampToValueAtTime(0.001, start + hit.dur + 0.004);
        osc.connect(oGain);
        oGain.connect(out);
        osc.start(start);
        osc.stop(start + hit.dur + 0.008);
      });
    } catch {}
  }

  // LOUD punchy wooden piece hop sound per square step
  playLudoStep(stepIndex: number = 0) {
    this.playAudioAsset('/sounds/ludo-step.wav', 1.0, () => this.playLudoStepSynth(stepIndex));
  }

  private playLudoStepSynth(stepIndex: number = 0) {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1180 + (stepIndex % 3) * 110, now);
      filter.Q.setValueAtTime(2.6, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.42, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      src.start(now);
      src.stop(now + 0.032);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const baseWood = 260 + (stepIndex % 5) * 16;
      osc.frequency.setValueAtTime(baseWood, now);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.048);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.48, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.056);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {}
  }

  // Warm acoustic marimba chime when a Ludo token lands on a star safe square
  playLudoStarLand() {
    this.playAudioAsset('/sounds/ludo-star.wav', 1.0, () => this.playLudoStarLandSynth());
  }

  private playLudoStarLandSynth() {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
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
        gain.gain.linearRampToValueAtTime(0.32, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
        overGain.gain.setValueAtTime(0.001, start);
        overGain.gain.linearRampToValueAtTime(0.09, start + 0.008);
        overGain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
        osc.connect(gain);
        overtone.connect(overGain);
        gain.connect(out);
        overGain.connect(out);
        osc.start(start);
        overtone.start(start);
        osc.stop(start + 0.36);
        overtone.stop(start + 0.18);
      });
    } catch {}
  }

  // LOUD warm celebratory chime when a Ludo token reaches the center home goal
  playLudoHomeEntry() {
    this.playAudioAsset('/sounds/ludo-home.wav', 1.0, () => this.playLudoHomeEntrySynth());
  }

  private playLudoHomeEntrySynth() {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, idx) => {
        const start = now + idx * 0.068;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.36, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
        osc.connect(gain);
        gain.connect(out);
        osc.start(start);
        osc.stop(start + 0.44);
      });
    } catch {}
  }

  // LOUD punchy wood knock + capture hit when capturing an opponent Ludo token
  playLudoCapture() {
    this.playAudioAsset('/sounds/ludo-capture.wav', 1.0, () => this.playLudoCaptureSynth());
  }

  private playLudoCaptureSynth() {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1050, now);
      filter.Q.setValueAtTime(1.8, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.55, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      src.start(now);
      src.stop(now + 0.07);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(84, now + 0.15);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.62, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.19);

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(240, now + 0.095);
      sub.frequency.exponentialRampToValueAtTime(110, now + 0.18);
      subGain.gain.setValueAtTime(0.001, now + 0.095);
      subGain.gain.linearRampToValueAtTime(0.38, now + 0.1);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      sub.connect(subGain);
      subGain.connect(out);
      sub.start(now + 0.095);
      sub.stop(now + 0.22);
    } catch {}
  }

  // LOUD rich celebratory fanfare on full Ludo match victory
  playLudoWinFanfare() {
    this.playAudioAsset('/sounds/ludo-win.wav', 1.0, () => this.playLudoWinFanfareSynth());
  }

  private playLudoWinFanfareSynth() {
    try {
      const ctx = this.getContext();
      const out = this.getOutputNode(ctx);
      const now = ctx.currentTime;
      const sequence = [
        { freq: 523.25, t: 0.0, dur: 0.28 },
        { freq: 659.25, t: 0.1, dur: 0.28 },
        { freq: 783.99, t: 0.2, dur: 0.3 },
        { freq: 1046.5, t: 0.32, dur: 0.58 },
        { freq: 783.99, t: 0.32, dur: 0.54 },
        { freq: 659.25, t: 0.32, dur: 0.54 },
      ];
      sequence.forEach((n) => {
        const start = now + n.t;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.36, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, start + n.dur);
        osc.connect(gain);
        gain.connect(out);
        osc.start(start);
        osc.stop(start + n.dur + 0.03);
      });
    } catch {}
  }
}

export const sounds = new SoundController();
