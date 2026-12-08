import { useEffect, useState } from 'react';
import { AlertTriangle, Radio, Volume2, VolumeX, AudioLines, History } from 'lucide-react';

interface HudHeaderProps {
  bridgeOnline: boolean;
  sfxMuted: boolean;
  voiceEnabled: boolean;
  historyOpen: boolean;
  historyCount: number;
  onToggleSfx: () => void;
  onToggleVoice: () => void;
  onToggleHistory: () => void;
}

function formatClock(date: Date): string {
  return date.toTimeString().slice(0, 8);
}

export function HudHeader({
  bridgeOnline,
  sfxMuted,
  voiceEnabled,
  historyOpen,
  historyCount,
  onToggleSfx,
  onToggleVoice,
  onToggleHistory,
}: HudHeaderProps) {
  const [clock, setClock] = useState(() => formatClock(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(formatClock(new Date()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <header className="relative z-20 flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-6 h-14 border-b border-[#00F0FF]/25 bg-[#030712]/90 backdrop-blur-md shrink-0">
      {/* Zone 1: Brand Wordmark */}
      <div className="flex items-center gap-2 shrink-0">
        <span
          className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full border border-[#00F0FF] shadow-[0_0_10px_rgba(0,240,255,0.45)]"
          aria-hidden="true"
        >
          <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#00F0FF]" />
        </span>
        <h1 className="font-display text-xs sm:text-base font-bold tracking-[0.14em] sm:tracking-[0.26em] text-[#E6F9FF] whitespace-nowrap">
          J.A.R.V.I.S.
        </h1>
      </div>

      {/* Zone 2: Clean Unboxed Clock & Core Info */}
      <div className="hidden md:flex items-center gap-3 text-xs font-mono text-slate-400 whitespace-nowrap">
        <span className="tabular-nums text-[#E6F9FF]">{clock}</span>
        <span className="text-[#00F0FF]/35" aria-hidden="true">
          ·
        </span>
        <span>GEMINI NEURAL CORE</span>
      </div>

      {/* Zone 3: Bridge Status Badge + Audio & History Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        <div
          data-testid="bridge-status-badge"
          role="status"
          aria-live="polite"
          className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 text-[10px] sm:text-[11px] font-display font-semibold tracking-wider border whitespace-nowrap ${
            bridgeOnline
              ? 'text-[#00F0FF] bg-[#00F0FF]/10 border-[#00F0FF]/70 shadow-[0_0_14px_rgba(0,240,255,0.22)]'
              : 'text-[#FF9500] bg-[#FF9500]/10 border-[#FF9500]/70 shadow-[0_0_14px_rgba(255,149,0,0.2)]'
          }`}
        >
          {bridgeOnline ? (
            <Radio className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">
            {bridgeOnline ? 'PC BRIDGE: ONLINE' : 'PC BRIDGE: SANDBOX MODE'}
          </span>
          <span className="sm:hidden">{bridgeOnline ? 'ONLINE' : 'SANDBOX'}</span>
        </div>

        <button
          type="button"
          onClick={onToggleHistory}
          aria-pressed={historyOpen}
          aria-label={historyOpen ? 'Hide Command History sidebar' : 'Show Command History sidebar'}
          className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] font-mono border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
            historyOpen
              ? 'border-[#00F0FF]/60 bg-[#00F0FF]/14 text-[#00F0FF]'
              : 'border-slate-700 bg-[#061022] text-slate-300 hover:border-[#00F0FF]/50'
          }`}
        >
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden xl:inline">HISTORY</span>
          <span className="tabular-nums text-[10px] opacity-80">{historyCount}</span>
        </button>

        <button
          type="button"
          onClick={onToggleVoice}
          aria-pressed={voiceEnabled}
          aria-label={voiceEnabled ? 'Disable J.A.R.V.I.S. voice replies' : 'Enable J.A.R.V.I.S. voice replies'}
          className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] font-mono border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
            voiceEnabled
              ? 'border-[#00F0FF]/50 bg-[#00F0FF]/10 text-[#00F0FF]'
              : 'border-slate-700 bg-[#061022] text-slate-400 hover:text-slate-200'
          }`}
        >
          <AudioLines className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">{voiceEnabled ? 'VOICE ON' : 'VOICE OFF'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleSfx}
          aria-pressed={sfxMuted}
          aria-label={sfxMuted ? 'Unmute HUD sound effects' : 'Mute HUD sound effects'}
          className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] font-mono border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
            !sfxMuted
              ? 'border-[#00F0FF]/50 bg-[#00F0FF]/10 text-[#00F0FF]'
              : 'border-[#FF9500]/50 bg-[#FF9500]/10 text-[#FF9500]'
          }`}
        >
          {sfxMuted ? (
            <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span className="hidden lg:inline">{sfxMuted ? 'SFX MUTED' : 'SFX ON'}</span>
        </button>
      </div>
    </header>
  );
}
