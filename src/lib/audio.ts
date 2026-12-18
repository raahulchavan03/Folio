// Synthesized Web Audio foley engine for tactile book interactions.
// Zero external audio assets needed; generates organic wood, linen, and cotton-paper sounds.

class BookAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private muted = false;

  constructor() {
    try {
      const saved = localStorage.getItem('folio-audio-muted');
      if (saved === 'true') this.muted = true;
    } catch {
      // ignore
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      localStorage.setItem('folio-audio-muted', String(mute));
    } catch {
      // ignore
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.5;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    if (!this.pinkBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.5;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
        b6 = white * 0.115926;
      }
      this.pinkBuffer = buffer;
    }

    return this.ctx;
  }

  /** Soft wooden shelf lift + brushed cloth slide when picking up a book */
  public playPickUp(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.pinkBuffer) return;

    const now = ctx.currentTime;

    // Subtle hollow wood tap
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(148, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.09);

    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(0.16, now + 0.012);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    // Secondary muted shelf contact harmonic
    const osc2 = ctx.createOscillator();
    const osc2Gain = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(240, now);
    osc2.frequency.exponentialRampToValueAtTime(112, now + 0.07);
    osc2Gain.gain.setValueAtTime(0.0001, now);
    osc2Gain.gain.linearRampToValueAtTime(0.07, now + 0.008);
    osc2Gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc2.connect(osc2Gain);
    osc2Gain.connect(ctx.destination);
    osc2.start(now);
    osc2.stop(now + 0.09);

    // Linen spine slide brush
    const noise = ctx.createBufferSource();
    noise.buffer = this.pinkBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now + 0.02);
    filter.frequency.exponentialRampToValueAtTime(1180, now + 0.22);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.19, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now, Math.random() * 0.4, 0.34);
  }

  /** Rich hardcover swing + airy cotton paper fan settling flat */
  public playBookOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.pinkBuffer || !this.noiseBuffer) return;

    const now = ctx.currentTime;

    // 1. Subtle binding hinge creak/flex (warm filtered noise sweep)
    const hinge = ctx.createBufferSource();
    hinge.buffer = this.pinkBuffer;
    const hFilter = ctx.createBiquadFilter();
    hFilter.type = 'bandpass';
    hFilter.frequency.setValueAtTime(340, now);
    hFilter.frequency.exponentialRampToValueAtTime(680, now + 0.26);
    hFilter.frequency.exponentialRampToValueAtTime(420, now + 0.52);
    hFilter.Q.value = 2.4;

    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.0001, now);
    hGain.gain.linearRampToValueAtTime(0.24, now + 0.14);
    hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.54);

    hinge.connect(hFilter);
    hFilter.connect(hGain);
    hGain.connect(ctx.destination);
    hinge.start(now, 0.1, 0.6);

    // 2. Crisp paper fan whoosh as pages part
    const fan = ctx.createBufferSource();
    fan.buffer = this.noiseBuffer;
    const fFilter = ctx.createBiquadFilter();
    fFilter.type = 'bandpass';
    fFilter.frequency.setValueAtTime(1400, now + 0.12);
    fFilter.frequency.exponentialRampToValueAtTime(3200, now + 0.34);
    fFilter.frequency.exponentialRampToValueAtTime(980, now + 0.62);
    fFilter.Q.value = 1.1;

    const fGain = ctx.createGain();
    fGain.gain.setValueAtTime(0.0001, now + 0.08);
    fGain.gain.linearRampToValueAtTime(0.095, now + 0.25);
    fGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);

    fan.connect(fFilter);
    fFilter.connect(fGain);
    fGain.connect(ctx.destination);
    fan.start(now + 0.08, Math.random() * 0.3, 0.62);

    // 3. Soft low settle thud as back cover rests open
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(98, now + 0.44);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.58);
    tGain.gain.setValueAtTime(0.0001, now + 0.43);
    tGain.gain.linearRampToValueAtTime(0.11, now + 0.46);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

    thud.connect(tGain);
    tGain.connect(ctx.destination);
    thud.start(now + 0.43);
    thud.stop(now + 0.64);
  }

  /** Soft muffled close thud as cover shuts back onto the page block */
  public playBookClose(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.pinkBuffer) return;

    const now = ctx.currentTime;

    // Gentle air push
    const air = ctx.createBufferSource();
    air.buffer = this.pinkBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.26);

    const aGain = ctx.createGain();
    aGain.gain.setValueAtTime(0.0001, now);
    aGain.gain.linearRampToValueAtTime(0.2, now + 0.09);
    aGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    air.connect(filter);
    filter.connect(aGain);
    aGain.connect(ctx.destination);
    air.start(now, Math.random() * 0.4, 0.36);

    // Warm cover slap
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(132, now + 0.16);
    thud.frequency.exponentialRampToValueAtTime(52, now + 0.29);
    tGain.gain.setValueAtTime(0.0001, now + 0.15);
    tGain.gain.linearRampToValueAtTime(0.18, now + 0.175);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);

    thud.connect(tGain);
    tGain.connect(ctx.destination);
    thud.start(now + 0.15);
    thud.stop(now + 0.33);
  }

  /** Organic single-sheet uncoated paper turn with subtle pitch jitter */
  public playPageTurn(direction: 'next' | 'prev' = 'next'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.pinkBuffer) return;

    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.18;
    const baseFreq = direction === 'next' ? 1950 : 1720;

    // Crisp leading edge lift (short white-noise flick)
    const flick = ctx.createBufferSource();
    flick.buffer = this.noiseBuffer;
    const flickFilter = ctx.createBiquadFilter();
    flickFilter.type = 'highpass';
    flickFilter.frequency.setValueAtTime(2200 * jitter, now);

    const flickGain = ctx.createGain();
    flickGain.gain.setValueAtTime(0.0001, now);
    flickGain.gain.linearRampToValueAtTime(0.045, now + 0.025);
    flickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    flick.connect(flickFilter);
    flickFilter.connect(flickGain);
    flickGain.connect(ctx.destination);
    flick.start(now, Math.random() * 0.8, 0.12);

    // Body arch whoosh (pink noise sweeping up and down)
    const body = ctx.createBufferSource();
    body.buffer = this.pinkBuffer;
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.setValueAtTime(740 * jitter, now + 0.03);
    bodyFilter.frequency.exponentialRampToValueAtTime(baseFreq * jitter, now + 0.14);
    bodyFilter.frequency.exponentialRampToValueAtTime(520 * jitter, now + 0.36);
    bodyFilter.Q.value = 1.25;

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now + 0.02);
    bodyGain.gain.linearRampToValueAtTime(0.28, now + 0.12);
    bodyGain.gain.exponentialRampToValueAtTime(0.06, now + 0.24);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.39);

    body.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    body.start(now + 0.02, Math.random() * 0.5, 0.42);

    // Soft cotton-rag settle whisper
    const settle = ctx.createBufferSource();
    settle.buffer = this.noiseBuffer;
    const settleFilter = ctx.createBiquadFilter();
    settleFilter.type = 'bandpass';
    settleFilter.frequency.setValueAtTime(1150 * jitter, now + 0.24);
    settleFilter.frequency.exponentialRampToValueAtTime(600, now + 0.42);
    settleFilter.Q.value = 1.8;

    const settleGain = ctx.createGain();
    settleGain.gain.setValueAtTime(0.0001, now + 0.22);
    settleGain.gain.linearRampToValueAtTime(0.038, now + 0.29);
    settleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

    settle.connect(settleFilter);
    settleFilter.connect(settleGain);
    settleGain.connect(ctx.destination);
    settle.start(now + 0.22, Math.random() * 0.6, 0.26);
  }

  /** Delicate wooden-chime whisper for AI lookup / highlight define */
  public playLookup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 gentle fifth

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.032, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
}

export const bookAudio = new BookAudioEngine();
