const MUTE_SEND_SOUND_KEY = 'shat_masr_mute_send_sound';

// Web Audio API Synthesizer for rich interactive audio effects
class SoundController {
  private ctx: AudioContext | null = null;
  private ringInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        try {
          this.getContext();
        } catch {}
      };
      window.addEventListener('pointerdown', unlock, { passive: true, once: true });
      window.addEventListener('keydown', unlock, { passive: true, once: true });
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

  // Ludo realistic dice rattle & wooden board bounce sound
  playDiceRoll() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);
      const clacks = [
        { t: 0.0, freq: 1450, vol: 0.22 },
        { t: 0.055, freq: 1850, vol: 0.19 },
        { t: 0.115, freq: 1250, vol: 0.2 },
        { t: 0.18, freq: 2050, vol: 0.17 },
        { t: 0.245, freq: 1550, vol: 0.15 },
        { t: 0.315, freq: 1180, vol: 0.13 },
        { t: 0.39, freq: 980, vol: 0.1 },
      ];
      clacks.forEach((hit, idx) => {
        // Crispy wooden rattle transient
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(hit.freq, now + hit.t);
        filter.Q.setValueAtTime(2.6, now + hit.t);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(hit.vol, now + hit.t);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + hit.t + 0.045);
        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(ctx.destination);
        src.start(now + hit.t);
        src.stop(now + hit.t + 0.05);

        // Warm board body knock
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220 + (idx % 3) * 55, now + hit.t);
        osc.frequency.exponentialRampToValueAtTime(85, now + hit.t + 0.04);
        oGain.gain.setValueAtTime(hit.vol * 0.55, now + hit.t);
        oGain.gain.exponentialRampToValueAtTime(0.001, now + hit.t + 0.045);
        osc.connect(oGain);
        oGain.connect(ctx.destination);
        osc.start(now + hit.t);
        osc.stop(now + hit.t + 0.05);
      });
    } catch {}
  }

  // Realistic tactile wooden pawn hop sound per square step
  playLudoStep(stepIndex: number = 0) {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);

      // Subtle tactile tap
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600 + (stepIndex % 4) * 140, now);
      filter.Q.setValueAtTime(3.2, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.11, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.032);

      // Clean woodblock resonant thump
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const pitch = 430 + (stepIndex % 6) * 38;
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 1.28, now + 0.048);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.072);
    } catch {}
  }

  // Sparkling chime when a Ludo token lands on a star safe square
  playLudoStarLand() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [659.25, 830.61, 987.77, 1318.51].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.055);
        gain.gain.setValueAtTime(0.13, now + idx * 0.055);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.055);
        osc.stop(now + idx * 0.055 + 0.25);
      });
    } catch {}
  }

  // Rewarding fanfare when a Ludo token reaches the center home goal
  playLudoHomeEntry() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.065);
        gain.gain.setValueAtTime(0.16, now + idx * 0.065);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.065);
        osc.stop(now + idx * 0.065 + 0.35);
      });
    } catch {}
  }

  // Crisp knock/pop when capturing an opponent Ludo token
  playLudoCapture() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.16);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } catch {}
  }
}

export const sounds = new SoundController();
