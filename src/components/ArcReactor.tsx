import { useEffect, useMemo, useRef } from 'react';
import { useAudioAnalyser } from '../hooks/useAudioAnalyser';
import type { ReactorState } from '../types/jarvis';

interface ArcReactorProps {
  state: ReactorState;
  onReactorClick: () => void;
  audioActiveLabel: string;
}

const STATE_LABELS: Record<ReactorState, { label: string; accent: string }> = {
  idle: { label: 'STANDBY', accent: 'text-[#00F0FF]' },
  listening: { label: 'LISTENING', accent: 'text-[#00F0FF]' },
  processing: { label: 'PROCESSING', accent: 'text-[#38BDF8]' },
  speaking: { label: 'SPEAKING', accent: 'text-[#00F0FF]' },
};

const CX = 150;
const CY = 150;
const SPECTRUM_BAR_COUNT = 32;

function polarToCartesian(cx: number, cy: number, radius: number, angleRad: number) {
  return {
    x: cx + Math.cos(angleRad) * radius,
    y: cy + Math.sin(angleRad) * radius,
  };
}

function describeArc(cx: number, cy: number, radius: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= Math.PI ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function ArcReactor({ state, onReactorClick, audioActiveLabel }: ArcReactorProps) {
  const { sampleFrame, metrics, isConnected } = useAudioAnalyser({
    connectMic: state === 'listening',
    reactorState: state,
    fftSize: 64,
  });

  const reactorScaleGroupRef = useRef<SVGGElement | null>(null);
  const outerTickRingRef = useRef<SVGGElement | null>(null);
  const coilRingRef = useRef<SVGGElement | null>(null);
  const orbitalRingRef = useRef<SVGGElement | null>(null);
  const coreGroupRef = useRef<SVGGElement | null>(null);
  const spectrumLineRefs = useRef<Array<SVGLineElement | null>>([]);
  const sampleFrameRef = useRef(sampleFrame);

  useEffect(() => {
    sampleFrameRef.current = sampleFrame;
  }, [sampleFrame]);

  // Precompute static SVG geometry for ticks, Stark coils, orbital arcs, and radial bars
  const geometry = useMemo(() => {
    const ticks = Array.from({ length: 60 }, (_, i) => {
      const a = (i / 60) * Math.PI * 2;
      const isMajor = i % 5 === 0;
      const r1 = isMajor ? 121 : 125;
      const r2 = 130;
      const p1 = polarToCartesian(CX, CY, r1, a);
      const p2 = polarToCartesian(CX, CY, r2, a);
      return { id: i, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, isMajor };
    });

    const coils = Array.from({ length: 10 }, (_, i) => {
      const startA = (i / 10) * Math.PI * 2 + 0.08;
      const endA = ((i + 1) / 10) * Math.PI * 2 - 0.08;
      return {
        id: i,
        outerPath: describeArc(CX, CY, 86, startA, endA),
        innerPath: describeArc(CX, CY, 79, startA, endA),
      };
    });

    const orbitals = Array.from({ length: 3 }, (_, i) => {
      const base = (i / 3) * Math.PI * 2;
      return {
        id: i,
        path: describeArc(CX, CY, 64, base, base + Math.PI * 0.44),
      };
    });

    const spectrumAngles = Array.from(
      { length: SPECTRUM_BAR_COUNT },
      (_, i) => (i / SPECTRUM_BAR_COUNT) * Math.PI * 2 - Math.PI / 2
    );

    const trianglePoints = Array.from({ length: 3 }, (_, i) => {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      const pt = polarToCartesian(CX, CY, 19, a);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }).join(' ');

    return { ticks, coils, orbitals, spectrumAngles, trianglePoints };
  }, []);

  // High-smoothness SVG ring animation driven directly by Web Audio API AnalyserNode frequency data
  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let angleOuter = 0;
    let angleCoil = 0;
    let angleOrbital = 0;
    let angleCore = 0;
    let smoothScale = 1;
    let smoothSpeed = 0.45;
    let lastTime = performance.now();
    let lastRender = 0;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      if (now - lastRender < 32) return;
      lastRender = now;

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const timeSec = now / 1000;

      const frame = sampleFrameRef.current(timeSec);
      const { metrics: frameMetrics, frequencyData } = frame;

      // Smoothly interpolate frequency-driven scale & rotation speed
      const idleBreath = Math.sin(timeSec * 2.1) * 0.012;
      const targetScale = prefersReducedMotion ? 1 : frameMetrics.ringScale + idleBreath;
      const targetSpeed = prefersReducedMotion ? 0.06 : frameMetrics.rotationSpeedMultiplier;

      smoothScale += (targetScale - smoothScale) * 0.2;
      smoothSpeed += (targetSpeed - smoothSpeed) * 0.16;

      angleOuter = (angleOuter + dt * 16 * smoothSpeed) % 360;
      angleCoil = (angleCoil - dt * 28 * smoothSpeed) % 360;
      angleOrbital = (angleOrbital + dt * 52 * smoothSpeed) % 360;
      angleCore = (angleCore - dt * 12 * smoothSpeed) % 360;

      if (reactorScaleGroupRef.current) {
        reactorScaleGroupRef.current.setAttribute(
          'transform',
          `translate(${CX} ${CY}) scale(${smoothScale.toFixed(4)}) translate(${-CX} ${-CY})`
        );
      }
      if (outerTickRingRef.current) {
        outerTickRingRef.current.setAttribute('transform', `rotate(${angleOuter.toFixed(2)} ${CX} ${CY})`);
      }
      if (coilRingRef.current) {
        coilRingRef.current.setAttribute('transform', `rotate(${angleCoil.toFixed(2)} ${CX} ${CY})`);
      }
      if (orbitalRingRef.current) {
        orbitalRingRef.current.setAttribute('transform', `rotate(${angleOrbital.toFixed(2)} ${CX} ${CY})`);
      }
      if (coreGroupRef.current) {
        const corePulse = 1 + frameMetrics.bass * 0.14;
        coreGroupRef.current.setAttribute(
          'transform',
          `translate(${CX} ${CY}) scale(${corePulse.toFixed(4)}) rotate(${angleCore.toFixed(2)}) translate(${-CX} ${-CY})`
        );
      }

      // Drive 32 radial SVG spectrum bars directly from FFT frequency bins
      const baseR = 99;
      for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
        const lineEl = spectrumLineRefs.current[i];
        if (!lineEl) continue;
        const binIdx = Math.min(frequencyData.length - 1, i);
        const norm = (frequencyData[binIdx] ?? 0) / 255;
        const barLen = 4 + norm * 19;
        const a = geometry.spectrumAngles[i];
        const x2 = CX + Math.cos(a) * (baseR + barLen);
        const y2 = CY + Math.sin(a) * (baseR + barLen);
        lineEl.setAttribute('x2', x2.toFixed(1));
        lineEl.setAttribute('y2', y2.toFixed(1));
        lineEl.setAttribute('stroke-opacity', (0.35 + norm * 0.65).toFixed(2));
      }
    };

    rafId = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [geometry.spectrumAngles]);

  const meta = STATE_LABELS[state];
  const outputPercent = Math.min(100, Math.max(8, Math.round(metrics.energy * 100 + (state === 'processing' ? 35 : 8))));
  const spinReadout = Math.round(metrics.rotationSpeedMultiplier * 100);

  return (
    <div
      className="relative flex flex-col items-center justify-center py-1 select-none"
      data-testid="arc-reactor"
      data-reactor-state={state}
      data-ring-scale={metrics.ringScale.toFixed(3)}
      data-spin-mult={metrics.rotationSpeedMultiplier.toFixed(2)}
    >
      <button
        type="button"
        onClick={onReactorClick}
        aria-label={
          state === 'listening'
            ? 'Stop voice listening'
            : state === 'speaking'
              ? 'Stop J.A.R.V.I.S. speech output'
              : 'Activate J.A.R.V.I.S. voice command'
        }
        className="group relative flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#00F0FF] cursor-pointer transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
      >
        <svg
          data-testid="arc-reactor-svg"
          viewBox="0 0 300 300"
          className="w-[236px] h-[236px] sm:w-[258px] sm:h-[258px] overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="jarvis-reactor-halo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.34" />
              <stop offset="48%" stopColor="#0080FF" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#030712" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="jarvis-core-plasma" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ECFEFF" stopOpacity="1" />
              <stop offset="38%" stopColor="#00F0FF" stopOpacity="0.92" />
              <stop offset="76%" stopColor="#0080FF" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#0080FF" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Outer static HUD targeting reticle */}
          <circle
            cx={CX}
            cy={CY}
            r="143"
            fill="none"
            stroke="#00F0FF"
            strokeOpacity="0.22"
            strokeWidth="1"
            strokeDasharray="6 10"
          />
          <line x1={CX} y1="2" x2={CX} y2="16" stroke="#00F0FF" strokeWidth="1.5" strokeOpacity="0.6" />
          <line x1={CX} y1="284" x2={CX} y2="298" stroke="#00F0FF" strokeWidth="1.5" strokeOpacity="0.6" />
          <line x1="2" y1={CY} x2="16" y2={CY} stroke="#00F0FF" strokeWidth="1.5" strokeOpacity="0.6" />
          <line x1="284" y1={CY} x2="298" y2={CY} stroke="#00F0FF" strokeWidth="1.5" strokeOpacity="0.6" />

          {/* Audio-reactive scaled reactor assembly */}
          <g ref={reactorScaleGroupRef}>
            <circle cx={CX} cy={CY} r="134" fill="url(#jarvis-reactor-halo)" />

            {/* Ring 1: Outer rotating precision tick dial */}
            <g ref={outerTickRingRef}>
              <circle
                cx={CX}
                cy={CY}
                r="130"
                fill="none"
                stroke="#00F0FF"
                strokeOpacity="0.24"
                strokeWidth="1"
              />
              {geometry.ticks.map((t) => (
                <line
                  key={t.id}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke="#00F0FF"
                  strokeOpacity={t.isMajor ? 0.78 : 0.28}
                  strokeWidth={t.isMajor ? 1.6 : 1}
                />
              ))}
            </g>

            {/* Live Web Audio FFT Radial Frequency Bars */}
            <g>
              {geometry.spectrumAngles.map((angle, i) => {
                const start = polarToCartesian(CX, CY, 99, angle);
                const end = polarToCartesian(CX, CY, 105, angle);
                return (
                  <line
                    key={i}
                    ref={(el) => {
                      spectrumLineRefs.current[i] = el;
                    }}
                    x1={start.x.toFixed(1)}
                    y1={start.y.toFixed(1)}
                    x2={end.x.toFixed(1)}
                    y2={end.y.toFixed(1)}
                    stroke="#00F0FF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeOpacity="0.45"
                  />
                );
              })}
            </g>

            {/* Ring 2: Counter-rotating 10-coil Stark containment ring */}
            <g ref={coilRingRef}>
              {geometry.coils.map((c) => (
                <g key={c.id}>
                  <path
                    d={c.outerPath}
                    fill="none"
                    stroke="#00F0FF"
                    strokeOpacity="0.22"
                    strokeWidth="13"
                    strokeLinecap="butt"
                  />
                  <path
                    d={c.outerPath}
                    fill="none"
                    stroke={state === 'processing' ? '#38BDF8' : '#00F0FF'}
                    strokeWidth="7.5"
                    strokeLinecap="butt"
                  />
                  <path
                    d={c.innerPath}
                    fill="none"
                    stroke="#E0FAFF"
                    strokeOpacity="0.72"
                    strokeWidth="1.2"
                  />
                </g>
              ))}
            </g>

            {/* Ring 3: High-velocity orbital telemetry arcs */}
            <g ref={orbitalRingRef}>
              <circle
                cx={CX}
                cy={CY}
                r="64"
                fill="none"
                stroke="#0080FF"
                strokeOpacity="0.25"
                strokeWidth="1"
              />
              {geometry.orbitals.map((arc) => (
                <path
                  key={arc.id}
                  d={arc.path}
                  fill="none"
                  stroke="#0080FF"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              ))}
            </g>

            {/* Ring 4: Bass-reactive plasma core & Stark aperture */}
            <g ref={coreGroupRef}>
              <circle cx={CX} cy={CY} r="49" fill="url(#jarvis-core-plasma)" />
              <circle
                cx={CX}
                cy={CY}
                r="33"
                fill="none"
                stroke="#DDFBFF"
                strokeOpacity="0.92"
                strokeWidth="2"
              />
              <polygon
                points={geometry.trianglePoints}
                fill="none"
                stroke="#030712"
                strokeOpacity="0.52"
                strokeWidth="1.8"
              />
            </g>
          </g>
        </svg>
      </button>

      {/* Crisp state & Web Audio AnalyserNode telemetry readout */}
      <div className="mt-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] font-mono tracking-wider">
        <span className={`font-display font-semibold tracking-[0.2em] ${meta.accent}`}>
          {meta.label}
        </span>
        <span className="text-[#00F0FF]/35" aria-hidden="true">
          ·
        </span>
        <span className="text-slate-300 tabular-nums">OUT {outputPercent}%</span>
        <span className="text-[#00F0FF]/35" aria-hidden="true">
          ·
        </span>
        <span className="text-slate-300 tabular-nums">SPIN {spinReadout}%</span>
        <span className="text-[#00F0FF]/35" aria-hidden="true">
          ·
        </span>
        <span className="text-slate-400">
          {isConnected ? 'ANALYSER LIVE' : audioActiveLabel}
        </span>
      </div>
    </div>
  );
}
