export interface AudioReactivityMetrics {
  /** Normalized overall RMS/average energy (0..1) */
  energy: number;
  /** Low-frequency energy (0..1) driving SVG ring scale */
  bass: number;
  /** Mid-frequency energy (0..1) driving primary coil glow & spin */
  mid: number;
  /** High-frequency energy (0..1) driving orbital ring spin velocity */
  treble: number;
  /** Target SVG ring scale multiplier (1.0 .. 1.16) */
  ringScale: number;
  /** Target SVG rotation speed multiplier (0.45 .. 5.2) */
  rotationSpeedMultiplier: number;
  /** Estimated dominant frequency index normalized (0..1) */
  peakRatio: number;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

/**
 * Pure FFT frequency-bin analyzer that translates Web Audio AnalyserNode
 * `getByteFrequencyData` output into reactive SVG scale & rotation metrics.
 */
export function computeAudioMetrics(
  bins: ArrayLike<number>,
  mode: 'idle' | 'listening' | 'processing' | 'speaking' = 'idle'
): AudioReactivityMetrics {
  const len = bins.length;
  if (len === 0) {
    const baseSpeed = mode === 'processing' ? 3.4 : mode === 'speaking' ? 1.5 : 0.45;
    return {
      energy: 0,
      bass: 0,
      mid: 0,
      treble: 0,
      ringScale: 1,
      rotationSpeedMultiplier: baseSpeed,
      peakRatio: 0,
    };
  }

  const bassEnd = Math.max(1, Math.floor(len * 0.25));
  const midEnd = Math.max(bassEnd + 1, Math.floor(len * 0.65));

  let total = 0;
  let bassSum = 0;
  let midSum = 0;
  let trebleSum = 0;
  let peakVal = -1;
  let peakIdx = 0;

  for (let i = 0; i < len; i++) {
    const raw = bins[i] ?? 0;
    const norm = clamp01(raw / 255);
    total += norm;
    if (norm > peakVal) {
      peakVal = norm;
      peakIdx = i;
    }
    if (i < bassEnd) {
      bassSum += norm;
    } else if (i < midEnd) {
      midSum += norm;
    } else {
      trebleSum += norm;
    }
  }

  const energy = clamp01(total / len);
  const bass = clamp01(bassSum / bassEnd);
  const mid = clamp01(midSum / Math.max(1, midEnd - bassEnd));
  const treble = clamp01(trebleSum / Math.max(1, len - midEnd));

  const modeBoostScale = mode === 'processing' ? 0.03 : 0;
  const ringScale = Number((1 + Math.min(0.16, bass * 0.11 + energy * 0.05 + modeBoostScale)).toFixed(4));

  const baseSpeed =
    mode === 'processing'
      ? 3.2
      : mode === 'speaking'
        ? 1.35
        : mode === 'listening'
          ? 0.95
          : 0.45;

  const reactiveBoost = mid * 2.1 + treble * 1.45 + energy * 0.9;
  const rotationSpeedMultiplier = Number(Math.min(5.2, baseSpeed + reactiveBoost).toFixed(3));

  return {
    energy: Number(energy.toFixed(4)),
    bass: Number(bass.toFixed(4)),
    mid: Number(mid.toFixed(4)),
    treble: Number(treble.toFixed(4)),
    ringScale,
    rotationSpeedMultiplier,
    peakRatio: Number((peakIdx / Math.max(1, len - 1)).toFixed(4)),
  };
}

/**
 * Generates synthetic formant-shaped frequency bins when SpeechSynthesis is active
 * (since browser speechSynthesis does not expose a direct MediaStreamAudioSourceNode).
 */
export function synthesizeSpeechBins(
  binCount: number,
  timeSec: number,
  impulseLevel: number
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(binCount));
  const cadence =
    0.34 +
    0.26 * Math.abs(Math.sin(timeSec * 8.2)) +
    0.18 * Math.abs(Math.sin(timeSec * 13.7 + 1.3)) +
    clamp01(impulseLevel) * 0.35;

  for (let i = 0; i < binCount; i++) {
    const ratio = i / Math.max(1, binCount - 1);
    const formantEnvelope =
      Math.exp(-Math.pow((ratio - 0.18) / 0.16, 2)) * 0.95 +
      Math.exp(-Math.pow((ratio - 0.48) / 0.22, 2)) * 0.72 +
      Math.exp(-Math.pow((ratio - 0.78) / 0.18, 2)) * 0.38;
    const ripple = 0.72 + 0.28 * Math.sin(timeSec * 12 + i * 0.65);
    out[i] = Math.min(255, Math.max(0, Math.round(cadence * formantEnvelope * ripple * 255)));
  }
  return out;
}
