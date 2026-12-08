/**
 * Web Audio API HUD Sound Effects Engine & Live Microphone Analyser Bridge.
 * Generates clean sci-fi tactical audio cues without external audio files.
 */
class HudSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuffer: Uint8Array<ArrayBuffer> | null = null;
  private speechPulseLevel = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Trigger subtle speech amplitude bump when speechSynthesis fires word boundaries */
  pulseSpeechBoundary(strength = 0.72): void {
    this.speechPulseLevel = Math.min(1, Math.max(this.speechPulseLevel, strength));
  }

  /** Reads and smoothly decays the current speech synthesis boundary impulse (0..1) */
  consumeSpeechPulse(): number {
    const current = this.speechPulseLevel;
    this.speechPulseLevel *= 0.9;
    return current;
  }

  playClick(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1280, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.045);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playListenStart(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [520, 880];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const start = now + idx * 0.07;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  playListenStop(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.14);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playScan(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.24);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  playSuccess(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.05, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  playAlert(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [0, 0.15].forEach((offset) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, now + offset);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, now + offset);
      gain.gain.setValueAtTime(0.055, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    });
  }

  async attachMicrophoneAnalyser(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return false;
    }
    try {
      const ctx = this.ensureContext();
      if (!ctx) return false;
      this.detachMicrophoneAnalyser();

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      this.micStream = stream;
      this.micSource = source;
      this.analyser = analyser;
      this.freqBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      return true;
    } catch {
      return false;
    }
  }

  detachMicrophoneAnalyser(): void {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => track.stop());
      this.micStream = null;
    }
    this.analyser = null;
    this.freqBuffer = null;
  }

  /**
   * Returns normalized audio energy (0..1) and 32-band spectrum from either live Mic AnalyserNode
   * or speech synthesis cadence envelope so the Arc Reactor reacts dynamically.
   */
  sampleAudioFrame(isSpeaking: boolean, timeSec: number): { level: number; bands: number[] } {
    const bandCount = 32;
    const bands = new Array<number>(bandCount).fill(0);

    if (this.analyser && this.freqBuffer) {
      this.analyser.getByteFrequencyData(this.freqBuffer);
      let sum = 0;
      const step = Math.max(1, Math.floor(this.freqBuffer.length / bandCount));
      for (let i = 0; i < bandCount; i++) {
        const val = (this.freqBuffer[Math.min(i * step, this.freqBuffer.length - 1)] ?? 0) / 255;
        bands[i] = val;
        sum += val;
      }
      const level = Math.min(1, (sum / bandCount) * 1.85);
      return { level, bands };
    }

    if (isSpeaking) {
      // Decay boundary impulse smoothly while weaving natural British speech formant cadence
      this.speechPulseLevel *= 0.91;
      const cadence =
        0.28 +
        0.22 * Math.abs(Math.sin(timeSec * 8.4)) +
        0.16 * Math.abs(Math.sin(timeSec * 14.1 + 1.1)) +
        this.speechPulseLevel * 0.42;
      const clamped = Math.min(1, cadence);
      for (let i = 0; i < bandCount; i++) {
        const formant = Math.sin((i / bandCount) * Math.PI) * (0.65 + 0.35 * Math.sin(timeSec * 11 + i * 0.7));
        bands[i] = Math.max(0.05, Math.min(1, clamped * formant));
      }
      return { level: clamped, bands };
    }

    this.speechPulseLevel *= 0.85;
    return { level: 0, bands };
  }
}

export const soundEngine = new HudSoundEngine();
