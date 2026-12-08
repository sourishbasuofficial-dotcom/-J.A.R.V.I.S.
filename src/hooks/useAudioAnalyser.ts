import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactorState } from '../types/jarvis';
import {
  computeAudioMetrics,
  synthesizeSpeechBins,
  type AudioReactivityMetrics,
} from '../utils/audioReactivity';
import { soundEngine } from '../utils/soundEngine';

export interface UseAudioAnalyserOptions {
  /** Connects to the user's microphone MediaStream when true */
  connectMic: boolean;
  /** Current J.A.R.V.I.S. reactor state */
  reactorState: ReactorState;
  /** Optional external MediaStream or HTMLMediaElement audio source */
  audioSource?: MediaStream | HTMLMediaElement | null;
  /** FFT size (power of 2, default 64 -> 32 frequency bins) */
  fftSize?: number;
}

export interface AudioAnalyserFrame {
  frequencyData: Uint8Array;
  metrics: AudioReactivityMetrics;
  isLiveAnalyserConnected: boolean;
}

export interface UseAudioAnalyserResult {
  /** Synchronous high-frequency sampler for requestAnimationFrame animation loops */
  sampleFrame: (timeSec: number) => AudioAnalyserFrame;
  /** Throttled reactive metrics snapshot for HUD numeric readouts */
  metrics: AudioReactivityMetrics;
  /** True when a real Web Audio API AnalyserNode is attached to an active audio source */
  isConnected: boolean;
  /** Manually connect an external MediaStream or HTMLMediaElement audio source */
  connectAudioSource: (source: MediaStream | HTMLMediaElement) => Promise<boolean>;
  /** Disconnect current Web Audio AnalyserNode source cleanly */
  disconnect: () => void;
}

const DEFAULT_METRICS: AudioReactivityMetrics = {
  energy: 0,
  bass: 0,
  mid: 0,
  treble: 0,
  ringScale: 1,
  rotationSpeedMultiplier: 0.45,
  peakRatio: 0,
};

/**
 * React hook that connects a Web Audio API `AnalyserNode` to a microphone or
 * supplied audio source and returns real-time frequency data and derived
 * scale / rotation metrics for the SVG Arc Reactor.
 */
export function useAudioAnalyser({
  connectMic,
  reactorState,
  audioSource = null,
  fftSize = 64,
}: UseAudioAnalyserOptions): UseAudioAnalyserResult {
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<AudioNode | null>(null);
  const ownedStreamRef = useRef<MediaStream | null>(null);
  const binBufferRef = useRef<Uint8Array<ArrayBuffer>>(
    new Uint8Array(new ArrayBuffer(fftSize / 2))
  );
  const stateRef = useRef<ReactorState>(reactorState);

  const [isConnected, setIsConnected] = useState(false);
  const [metrics, setMetrics] = useState<AudioReactivityMetrics>(DEFAULT_METRICS);

  useEffect(() => {
    stateRef.current = reactorState;
  }, [reactorState]);

  const disconnect = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore disconnect errors
      }
      sourceNodeRef.current = null;
    }
    if (ownedStreamRef.current) {
      ownedStreamRef.current.getTracks().forEach((track) => track.stop());
      ownedStreamRef.current = null;
    }
    analyserRef.current = null;
    setIsConnected(false);
  }, []);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    if (ctxRef.current.state === 'suspended') {
      void ctxRef.current.resume().catch(() => {});
    }
    return ctxRef.current;
  }, []);

  const connectAudioSource = useCallback(
    async (source: MediaStream | HTMLMediaElement): Promise<boolean> => {
      const ctx = ensureAudioContext();
      if (!ctx) return false;

      disconnect();

      try {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = fftSize;
        analyser.smoothingTimeConstant = 0.78;

        let node: AudioNode;
        if (typeof MediaStream !== 'undefined' && source instanceof MediaStream) {
          node = ctx.createMediaStreamSource(source);
          node.connect(analyser);
        } else {
          const mediaNode = ctx.createMediaElementSource(source as HTMLMediaElement);
          mediaNode.connect(analyser);
          analyser.connect(ctx.destination);
          node = mediaNode;
        }

        sourceNodeRef.current = node;
        analyserRef.current = analyser;
        binBufferRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        setIsConnected(true);
        return true;
      } catch {
        disconnect();
        return false;
      }
    },
    [disconnect, ensureAudioContext, fftSize]
  );

  // Connect supplied external audioSource if provided
  useEffect(() => {
    if (!audioSource) return;
    void connectAudioSource(audioSource);
    return () => {
      disconnect();
    };
  }, [audioSource, connectAudioSource, disconnect]);

  // Connect live microphone stream automatically when connectMic is enabled
  useEffect(() => {
    if (audioSource) return;
    if (!connectMic) {
      disconnect();
      return;
    }

    let cancelled = false;
    const attachMic = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const ok = await connectAudioSource(stream);
        if (ok) {
          ownedStreamRef.current = stream;
        } else {
          stream.getTracks().forEach((t) => t.stop());
        }
      } catch {
        // Gracefully stay disconnected if mic permissions are unavailable
      }
    };

    void attachMic();
    return () => {
      cancelled = true;
      disconnect();
    };
  }, [audioSource, connectAudioSource, connectMic, disconnect]);

  // Cleanup AudioContext on unmount
  useEffect(() => {
    return () => {
      disconnect();
      if (ctxRef.current) {
        void ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
    };
  }, [disconnect]);

  const sampleFrame = useCallback((timeSec: number): AudioAnalyserFrame => {
    const mode = stateRef.current;
    const analyser = analyserRef.current;

    if (analyser) {
      const buf = binBufferRef.current;
      analyser.getByteFrequencyData(buf);
      return {
        frequencyData: buf,
        metrics: computeAudioMetrics(buf, mode),
        isLiveAnalyserConnected: true,
      };
    }

    if (mode === 'speaking') {
      const impulse = soundEngine.consumeSpeechPulse();
      const synth = synthesizeSpeechBins(binBufferRef.current.length, timeSec, impulse);
      return {
        frequencyData: synth,
        metrics: computeAudioMetrics(synth, mode),
        isLiveAnalyserConnected: false,
      };
    }

    if (mode === 'processing') {
      const proc = new Uint8Array(new ArrayBuffer(binBufferRef.current.length));
      for (let i = 0; i < proc.length; i++) {
        proc[i] = Math.round((0.22 + 0.25 * Math.abs(Math.sin(timeSec * 6.5 + i * 0.4))) * 255);
      }
      return {
        frequencyData: proc,
        metrics: computeAudioMetrics(proc, mode),
        isLiveAnalyserConnected: false,
      };
    }

    // Idle gentle ambient harmonics
    const idleBuf = new Uint8Array(new ArrayBuffer(binBufferRef.current.length));
    for (let i = 0; i < idleBuf.length; i++) {
      idleBuf[i] = Math.round((0.06 + 0.04 * Math.sin(timeSec * 2.2 + i * 0.35)) * 255);
    }
    return {
      frequencyData: idleBuf,
      metrics: computeAudioMetrics(idleBuf, mode),
      isLiveAnalyserConnected: false,
    };
  }, []);

  // Throttled HUD metrics refresh (every 180ms) for text telemetry display
  useEffect(() => {
    const timer = window.setInterval(() => {
      const frame = sampleFrame(performance.now() / 1000);
      setMetrics(frame.metrics);
    }, 180);
    return () => window.clearInterval(timer);
  }, [sampleFrame]);

  return {
    sampleFrame,
    metrics,
    isConnected,
    connectAudioSource,
    disconnect,
  };
}
