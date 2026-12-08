import { Activity, Camera, Code2, Cpu, Disc3, HardDrive, BatteryCharging, MemoryStick, Music } from 'lucide-react';
import type { BridgeExecutionRecord, TelemetryData } from '../types/jarvis';
import { HudBrackets } from './HudBrackets';

interface TelemetryPanelProps {
  telemetry: TelemetryData;
  cpuHistory: number[];
  bridgeOnline: boolean;
  executionLog: BridgeExecutionRecord[];
  isBusy: boolean;
  onQuickAction: (actionType: 'vscode' | 'spotify' | 'diagnostics' | 'screenshot') => void;
}

interface MetricRowProps {
  label: string;
  value: number;
  unit?: string;
  sublabel?: string;
  alertHigh?: boolean;
  alertLow?: boolean;
  icon: React.ReactNode;
}

function MetricRow({
  label,
  value,
  unit = '%',
  sublabel,
  alertHigh = true,
  alertLow = false,
  icon,
}: MetricRowProps) {
  const isWarning = (alertHigh && value >= 82) || (alertLow && value <= 22);
  const barColor = isWarning ? 'bg-[#FF9500]' : 'bg-[#00F0FF]';
  const textColor = isWarning ? 'text-[#FF9500]' : 'text-[#E6F9FF]';

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-300 tracking-wide">
          <span className={isWarning ? 'text-[#FF9500]' : 'text-[#00F0FF]'} aria-hidden="true">
            {icon}
          </span>
          <span>{label}</span>
          {sublabel && <span className="text-[11px] text-slate-500">{sublabel}</span>}
        </div>
        <div className="flex items-baseline gap-0.5 tabular-nums">
          <span className={`text-base font-semibold font-mono ${textColor}`}>{value}</span>
          <span className="text-[11px] text-slate-400">{unit}</span>
        </div>
      </div>

      {/* Precision segmented bar */}
      <div
        className="h-2 w-full bg-[#071326] border border-[#00F0FF]/20 overflow-hidden"
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full transition-transform duration-300 origin-left ${barColor}`}
          style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, value / 100))})` }}
        />
      </div>
    </div>
  );
}

function CpuSparkline({ history }: { history: number[] }) {
  if (history.length < 2) return null;
  const width = 264;
  const height = 38;
  const maxIdx = history.length - 1;
  const points = history
    .map((val, idx) => {
      const x = (idx / maxIdx) * width;
      const y = height - (Math.max(0, Math.min(100, val)) / 100) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="pt-1">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
        <span>CPU LOAD TRACE</span>
        <span className="tabular-nums text-[#00F0FF]">2s POLL</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[38px] bg-[#040B18]/80 border border-[#00F0FF]/15"
        aria-hidden="true"
      >
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="rgba(0,240,255,0.12)" strokeDasharray="3 4" />
        <polyline
          fill="none"
          stroke="#00F0FF"
          strokeWidth="1.6"
          points={points}
        />
      </svg>
    </div>
  );
}

const STATUS_STYLE: Record<BridgeExecutionRecord['status'], { label: string; cls: string }> = {
  executed: { label: 'OK', cls: 'text-[#00F0FF]' },
  sandbox: { label: 'SIM', cls: 'text-[#FF9500]' },
  pending_confirm: { label: 'AUTH', cls: 'text-[#FF9500]' },
  cancelled: { label: 'ABORT', cls: 'text-slate-400' },
  error: { label: 'ERR', cls: 'text-rose-400' },
};

export function TelemetryPanel({
  telemetry,
  cpuHistory,
  bridgeOnline,
  executionLog,
  isBusy,
  onQuickAction,
}: TelemetryPanelProps) {
  return (
    <aside
      aria-label="Live PC Telemetry and Quick Launch"
      className="hud-panel relative flex flex-col justify-between p-4 gap-4 h-full min-h-0"
    >
      <HudBrackets tone={bridgeOnline ? 'cyan' : 'amber'} size="sm" />

      {/* Telemetry Header & Gauges */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#00F0FF]/20 pb-2.5">
          <h2 className="font-display text-xs font-semibold tracking-[0.18em] text-[#00F0FF]">
            PC TELEMETRY
          </h2>
          <span
            className={`text-[11px] font-mono tracking-wider ${
              bridgeOnline ? 'text-[#00F0FF]' : 'text-[#FF9500]'
            }`}
          >
            {bridgeOnline ? 'LIVE FEED' : 'SIMULATED'}
          </span>
        </div>

        <div className="space-y-3">
          <MetricRow
            label="CPU LOAD"
            value={telemetry.cpu}
            icon={<Cpu className="w-3.5 h-3.5" />}
          />
          <MetricRow
            label="RAM ALLOC"
            value={telemetry.ram}
            icon={<MemoryStick className="w-3.5 h-3.5" />}
          />
          <MetricRow
            label="BATTERY"
            value={telemetry.battery}
            sublabel={telemetry.isCharging ? 'AC' : 'DC'}
            alertHigh={false}
            alertLow={true}
            icon={<BatteryCharging className="w-3.5 h-3.5" />}
          />
          <MetricRow
            label="DISK USAGE"
            value={telemetry.disk}
            icon={<HardDrive className="w-3.5 h-3.5" />}
          />
        </div>

        <CpuSparkline history={cpuHistory} />
      </div>

      {/* Quick-Launch Command Matrix */}
      <div className="border-t border-[#00F0FF]/18 pt-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-[11px] font-semibold tracking-[0.18em] text-slate-300">
            QUICK LAUNCH
          </h3>
          <span className="text-[11px] text-slate-500">127.0.0.1:8000</span>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onQuickAction('vscode')}
            className="flex items-center justify-between px-3 py-2.5 text-xs font-mono text-[#E6F9FF] bg-[#061428]/90 border border-[#00F0FF]/30 hover:border-[#00F0FF] hover:bg-[#00F0FF]/12 focus-visible:outline-2 focus-visible:outline-[#00F0FF] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <span className="flex items-center gap-2">
              <Code2 className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
              OPEN VS CODE
            </span>
            <span className="text-[10px] text-[#00F0FF]/70">APP</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onQuickAction('spotify')}
            className="flex items-center justify-between px-3 py-2.5 text-xs font-mono text-[#E6F9FF] bg-[#061428]/90 border border-[#00F0FF]/30 hover:border-[#00F0FF] hover:bg-[#00F0FF]/12 focus-visible:outline-2 focus-visible:outline-[#00F0FF] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <span className="flex items-center gap-2">
              <Music className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
              OPEN SPOTIFY
            </span>
            <span className="text-[10px] text-[#00F0FF]/70">MEDIA</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onQuickAction('diagnostics')}
            className="flex items-center justify-between px-3 py-2.5 text-xs font-mono text-[#E6F9FF] bg-[#061428]/90 border border-[#0080FF]/45 hover:border-[#00F0FF] hover:bg-[#0080FF]/15 focus-visible:outline-2 focus-visible:outline-[#00F0FF] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <span className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              SYSTEM DIAGNOSTICS
            </span>
            <span className="text-[10px] text-[#38BDF8]/80">SCAN</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onQuickAction('screenshot')}
            className="flex items-center justify-between px-3 py-2.5 text-xs font-mono text-[#E6F9FF] bg-[#061428]/90 border border-[#0080FF]/45 hover:border-[#00F0FF] hover:bg-[#0080FF]/15 focus-visible:outline-2 focus-visible:outline-[#00F0FF] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <span className="flex items-center gap-2">
              <Camera className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              SCREENSHOT &amp; ANALYZE
            </span>
            <span className="text-[10px] text-[#38BDF8]/80">VISION</span>
          </button>
        </div>
      </div>

      {/* Bridge Execution Feed */}
      <div className="border-t border-[#00F0FF]/18 pt-3 flex-1 min-h-[112px] flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-display text-[11px] font-semibold tracking-[0.18em] text-slate-300">
            BRIDGE DISPATCH LOG
          </h3>
          <Disc3 className="w-3.5 h-3.5 text-[#00F0FF]/60" aria-hidden="true" />
        </div>

        {executionLog.length === 0 ? (
          <p className="text-xs text-slate-500 leading-relaxed">
            Awaiting workstation command dispatch.
          </p>
        ) : (
          <ul className="space-y-1.5 overflow-y-auto hud-scroll pr-1 text-[11px]" data-testid="bridge-log">
            {executionLog.slice(0, 5).map((entry) => {
              const badge = STATUS_STYLE[entry.status];
              return (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 py-1 border-b border-[#00F0FF]/10 last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="truncate text-slate-200">{entry.summary}</div>
                    <div className="text-[10px] text-slate-500 tabular-nums">{entry.timestamp}</div>
                  </div>
                  <span className={`font-semibold shrink-0 ${badge.cls}`}>{badge.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
