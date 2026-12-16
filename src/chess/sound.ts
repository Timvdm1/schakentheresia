type SampleName = 'move' | 'capture' | 'notify' | 'lowtime';

const SAMPLE_URLS: Record<SampleName, string> = {
  move: '/sounds/move.mp3',
  capture: '/sounds/capture.mp3',
  notify: '/sounds/notify.mp3',
  lowtime: '/sounds/lowtime.mp3',
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private samples = new Map<SampleName, AudioBuffer>();
  private loadingStarted = false;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loadingStarted) {
      this.preloadSamples(this.ctx);
    }
    return this.ctx;
  }

  private preloadSamples(ctx: AudioContext): void {
    this.loadingStarted = true;
    (Object.keys(SAMPLE_URLS) as SampleName[]).forEach((name) => {
      fetch(SAMPLE_URLS[name])
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
        .then((buf) => {
          if (buf) this.samples.set(name, buf);
        })
        .catch(() => {});
    });
  }

  private playSample(name: SampleName, volume = 0.9, rate = 1.0, delaySec = 0): boolean {
    const ctx = this.getCtx();
    if (!ctx) return true; // muted cleanly
    const buf = this.samples.get(name);
    if (!buf) return false;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(ctx.currentTime + delaySec);
    return true;
  }

  private toneAt(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + Math.min(0.01, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    this.toneAt(ctx, ctx.currentTime, freq, endFreq, duration, gainPeak, type);
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private noiseBurst(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType,
    gainPeak: number,
    q = 1.4,
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.setValueAtTime(q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + Math.min(0.006, duration * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  /** Warm up audio sample buffers early on user pointer interaction */
  public warmUp(): void {
    this.getCtx();
  }

  public playMove(): void {
    if (!this.playSample('move', 0.92, 1.0)) {
      this.tone(240, 125, 0.055, 0.22, 'triangle');
    }
  }

  public playCapture(): void {
    if (!this.playSample('capture', 0.96, 1.0)) {
      this.tone(320, 95, 0.085, 0.3, 'sawtooth');
      this.tone(180, 75, 0.075, 0.2, 'triangle');
    }
  }

  public playCastle(): void {
    if (this.playSample('move', 0.85, 0.98, 0)) {
      this.playSample('move', 0.9, 1.06, 0.075);
      return;
    }
    this.tone(235, 120, 0.05, 0.18, 'triangle');
    setTimeout(() => this.tone(265, 130, 0.055, 0.2, 'triangle'), 65);
  }

  public playCheck(): void {
    const playedWood = this.playSample('capture', 0.9, 1.08);
    this.tone(540, 320, 0.095, 0.14, 'sine');
    if (!playedWood) {
      this.tone(260, 140, 0.07, 0.18, 'triangle');
    }
  }

  public playPremoveSet(): void {
    if (!this.playSample('move', 0.34, 1.32)) {
      this.tone(520, 410, 0.035, 0.08, 'sine');
    }
  }

  public playPremoveFire(): void {
    if (!this.playSample('move', 0.88, 1.1)) {
      this.tone(360, 190, 0.05, 0.18, 'triangle');
    }
  }

  public playGameStart(): void {
    if (!this.playSample('notify', 0.65, 1.05)) {
      this.tone(330, 440, 0.09, 0.12, 'sine');
    }
  }

  public playGameEnd(): void {
    if (!this.playSample('notify', 0.72, 0.92)) {
      this.tone(392, 330, 0.14, 0.15, 'sine');
      setTimeout(() => this.tone(330, 262, 0.22, 0.16, 'sine'), 120);
    }
  }

  public playLowTime(): void {
    if (!this.playSample('lowtime', 0.75, 1.0)) {
      this.tone(660, 520, 0.07, 0.12, 'sine');
    }
  }

  public playSniperWarningShot(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.toneAt(ctx, t, 1320, 1760, 0.045, 0.09, 'sine');
    const shot = t + 0.14;
    this.noiseBurst(ctx, shot, 0.12, 1650, 'bandpass', 0.24, 1.8);
    this.toneAt(ctx, shot, 420, 82, 0.09, 0.24, 'triangle');
    this.toneAt(ctx, shot + 0.04, 2350, 1850, 0.08, 0.055, 'sine');
  }

  public playSniperLockSequence(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.toneAt(ctx, t, 98, 60, 0.56, 0.13, 'sine');
    this.noiseBurst(ctx, t + 0.12, 0.025, 3200, 'highpass', 0.09, 2.4);
    this.noiseBurst(ctx, t + 0.34, 0.028, 3600, 'highpass', 0.1, 2.6);
    this.toneAt(ctx, t + 0.54, 1480, 1480, 0.06, 0.1, 'sine');
    this.toneAt(ctx, t + 0.59, 2220, 2220, 0.08, 0.11, 'sine');
  }

  public playSniperKillShot(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.toneAt(ctx, t, 180, 34, 0.28, 0.42, 'triangle');
    this.noiseBurst(ctx, t, 0.24, 1400, 'lowpass', 0.44, 0.8);
    this.noiseBurst(ctx, t, 0.09, 2600, 'bandpass', 0.36, 1.1);
    this.noiseBurst(ctx, t + 0.02, 0.16, 2200, 'highpass', 0.26, 1.5);
    this.noiseBurst(ctx, t + 0.06, 0.18, 3400, 'highpass', 0.2, 2.0);
    this.noiseBurst(ctx, t + 0.11, 0.22, 4100, 'highpass', 0.14, 2.2);
    this.toneAt(ctx, t + 0.42, 3400, 2800, 0.045, 0.06, 'sine');
    this.toneAt(ctx, t + 0.55, 3650, 3100, 0.035, 0.045, 'sine');
  }

  public playSniperMuzzleBoom(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.toneAt(ctx, t, 195, 34, 0.3, 0.44, 'triangle');
    this.noiseBurst(ctx, t, 0.24, 1350, 'lowpass', 0.46, 0.85);
    this.noiseBurst(ctx, t, 0.085, 2900, 'bandpass', 0.38, 1.15);
    this.noiseBurst(ctx, t + 0.09, 0.05, 1900, 'bandpass', 0.12, 2.0);
  }

  public playDiveWhoosh(durationSec = 0.72, reverse = false): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.8, t);
    filter.frequency.setValueAtTime(reverse ? 520 : 180, t);
    filter.frequency.exponentialRampToValueAtTime(reverse ? 180 : 620, t + durationSec * 0.85);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.09, t + durationSec * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
    src.stop(t + durationSec + 0.03);
  }

  public playBulletWhoosh(durationSec = 1.82): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, t);
    filter.frequency.setValueAtTime(300, t);
    filter.frequency.exponentialRampToValueAtTime(1250, t + durationSec * 0.58);
    filter.frequency.exponentialRampToValueAtTime(420, t + durationSec * 0.96);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.15, t + durationSec * 0.86);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
    src.stop(t + durationSec + 0.04);

    this.toneAt(ctx, t + 0.08, 66, 38, durationSec * 0.48, 0.14, 'sine');
    this.toneAt(ctx, t + durationSec * 0.52, 62, 36, durationSec * 0.42, 0.12, 'sine');
  }

  public playKingFlight(last: boolean): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Felt drags, the base lifts, then the wood catches the board again.
    this.noiseBurst(ctx, t, .19, 640, 'bandpass', .086);
    this.toneAt(ctx, t, 82, 49, .24, .16, 'sine');
    this.noiseBurst(ctx, t + .19, .23, 1350, 'bandpass', .058);
    this.toneAt(ctx, t + .33, 134, 67, .11, .13, 'triangle');
    if (last) {
      this.toneAt(ctx, t + .09, 64, 32, .36, .22, 'sine');
      this.toneAt(ctx, t + .31, 981, 960, .15, .026, 'sine');
    }
  }

  public playEscapeSeal(index: number, blocked: boolean): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const note = 392 * 2 ** ([0, 3, 5, 7, 10, 12, 14, 15][index % 8] / 12);
    this.toneAt(ctx, t, blocked ? 118 : 195, 43, .22, .22, 'triangle');
    this.noiseBurst(ctx, t, .2, blocked ? 740 : 3200, 'bandpass', .17);
    this.toneAt(ctx, t, note, note * .98, blocked ? .2 : .59, .068, 'sine');
    if (!blocked) this.toneAt(ctx, t + .035, note * 2.71, note * 2.67, .39, .03, 'sine');
  }

  public playCrownSetDown(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, .062, 800, 'lowpass', .24);
    this.toneAt(ctx, t, 122, 67, .21, .19, 'triangle');
    this.toneAt(ctx, t, 714, 709, .55, .056, 'sine');
    this.toneAt(ctx, t, 1805, 1794, .39, .021, 'sine');
  }

  public playCastleBell(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    // Inharmonic partials of a bronze bell, followed by its quieter valley echo.
    for (const [frequency, gain] of [[146, .13], [293, .08], [348, .035], [586, .055], [802, .028]]) {
      this.toneAt(ctx, ctx.currentTime, frequency, frequency, 1.65, gain, 'sine');
      this.toneAt(ctx, ctx.currentTime + .22, frequency, frequency - 2, 1.1, gain * .32, 'sine');
    }
  }

  public playCastleCollapse(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.toneAt(ctx, t, 102, 29, .94, .42, 'triangle');
    this.noiseBurst(ctx, t, .45, 870, 'bandpass', .34);
    for (let i = 0; i < 13; i++) {
      const beat = t + .035 * i + .002 * i * i;
      this.noiseBurst(ctx, beat, .43, 105 + i % 4 * 39, 'lowpass', .58);
      this.noiseBurst(ctx, beat + .012, .16, 1100 + i % 5 * 340, 'bandpass', .105);
    }
  }

  public playKingShatterImpact(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.toneAt(ctx, t, 150, 30, 0.34, 0.46, 'triangle');
    this.noiseBurst(ctx, t, 0.2, 1600, 'lowpass', 0.42, 0.9);
    this.noiseBurst(ctx, t + 0.015, 0.18, 2400, 'highpass', 0.3, 1.4);
    this.noiseBurst(ctx, t + 0.065, 0.22, 3600, 'highpass', 0.22, 1.9);
    this.noiseBurst(ctx, t + 0.13, 0.26, 4400, 'highpass', 0.16, 2.2);
    this.toneAt(ctx, t + 0.36, 2600, 1900, 0.04, 0.055, 'sine');
    this.toneAt(ctx, t + 0.48, 3300, 2700, 0.04, 0.05, 'sine');
    this.toneAt(ctx, t + 0.61, 2950, 2400, 0.03, 0.035, 'sine');
  }
}

export const soundEngine = new SoundEngine();
