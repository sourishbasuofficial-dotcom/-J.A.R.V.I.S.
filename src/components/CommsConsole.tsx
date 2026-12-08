import { useEffect, useRef } from 'react';
import { Mic, MicOff, Send, Terminal } from 'lucide-react';
import type { ChatMessage, ExecutionStatus, ListeningMode } from '../types/jarvis';
import { formatActionSummary } from '../utils/jarvisParser';
import { HudBrackets } from './HudBrackets';

interface CommsConsoleProps {
  messages: ChatMessage[];
  inputValue: string;
  onInputChange: (val: string) => void;
  onSubmitCommand: (text: string) => void;
  isProcessing: boolean;
  isListening: boolean;
  listeningMode: ListeningMode;
  onListeningModeChange: (mode: ListeningMode) => void;
  onToggleListening: () => void;
  speechSupported: boolean;
  interimTranscript: string;
}

const ACTION_STATUS_LABEL: Record<ExecutionStatus, { label: string; color: string }> = {
  executed: { label: 'EXECUTED', color: 'text-[#00F0FF]' },
  sandbox: { label: 'SANDBOX', color: 'text-[#FF9500]' },
  pending_confirm: { label: 'AWAITING AUTH', color: 'text-[#FF9500]' },
  cancelled: { label: 'ABORTED', color: 'text-slate-400' },
  error: { label: 'ERROR', color: 'text-rose-400' },
};

export function CommsConsole({
  messages,
  inputValue,
  onInputChange,
  onSubmitCommand,
  isProcessing,
  isListening,
  listeningMode,
  onListeningModeChange,
  onToggleListening,
  speechSupported,
  interimTranscript,
}: CommsConsoleProps) {
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isProcessing]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || isProcessing) return;
    onSubmitCommand(trimmed);
  };

  return (
    <section
      aria-label="J.A.R.V.I.S. Command Transcript and Voice Console"
      className="hud-panel relative flex flex-col flex-1 min-h-0 p-4 gap-3"
    >
      <HudBrackets tone="cyan" size="sm" />

      {/* Console Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#00F0FF]/20 pb-2">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
          <h2 className="font-display text-xs font-semibold tracking-[0.18em] text-[#00F0FF]">
            COMMS TRANSCRIPT
          </h2>
        </div>

        {/* Voice Listening Mode Segmented Control */}
        <div
          className="flex items-center bg-[#040B18] border border-[#00F0FF]/25 p-0.5"
          role="group"
          aria-label="Microphone listening mode"
        >
          <button
            type="button"
            onClick={() => onListeningModeChange('ptt')}
            aria-pressed={listeningMode === 'ptt'}
            className={`px-2 py-0.5 text-[10px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
              listeningMode === 'ptt'
                ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            PTT
          </button>
          <button
            type="button"
            onClick={() => onListeningModeChange('continuous')}
            aria-pressed={listeningMode === 'continuous'}
            className={`px-2 py-0.5 text-[10px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
              listeningMode === 'continuous'
                ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            CONT
          </button>
        </div>
      </div>

      {/* Transcript Messages */}
      <div
        className="flex-1 overflow-y-auto hud-scroll pr-1.5 space-y-3 min-h-[140px]"
        data-testid="comms-transcript"
      >
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isSystem = msg.role === 'system';

          return (
            <article
              key={msg.id}
              className={`space-y-1.5 pb-2.5 border-b border-[#00F0FF]/10 last:border-b-0 ${
                isUser ? 'text-right' : 'text-left'
              }`}
            >
              <div
                className={`flex items-center gap-2 text-[10px] font-mono tracking-wider ${
                  isUser ? 'justify-end text-[#38BDF8]' : isSystem ? 'text-[#FF9500]' : 'text-[#00F0FF]'
                }`}
              >
                <span>{isUser ? 'RIK' : isSystem ? 'HUD SYSTEM' : 'J.A.R.V.I.S.'}</span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-500 tabular-nums">{msg.timestamp}</span>
              </div>

              <p
                className={`text-xs sm:text-[13px] leading-relaxed whitespace-pre-line ${
                  msg.isError
                    ? 'text-[#FF9500]'
                    : isUser
                      ? 'text-slate-100'
                      : 'text-[#DDF7FF]'
                }`}
              >
                {msg.content}
              </p>

              {/* Parsed Action Execution Cards */}
              {msg.actions && msg.actions.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {msg.actions.map((action, idx) => {
                    const status = msg.actionStatuses?.[idx] ?? 'sandbox';
                    const meta = ACTION_STATUS_LABEL[status];
                    return (
                      <div
                        key={`${msg.id}-act-${idx}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#040E1F] border border-[#00F0FF]/25 text-[11px] font-mono"
                      >
                        <div className="min-w-0 truncate">
                          <span className="text-[#00F0FF] mr-2">CMD</span>
                          <span className="text-slate-200">{formatActionSummary(action)}</span>
                        </div>
                        <span className={`font-semibold shrink-0 ${meta.color}`}>{meta.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}

        {isProcessing && (
          <div className="flex items-center gap-2 text-xs text-[#00F0FF] font-mono" role="status">
            <span className="inline-block w-1.5 h-1.5 bg-[#00F0FF] animate-pulse" aria-hidden="true" />
            <span>J.A.R.V.I.S. processing neural directive...</span>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Live Interim Voice Transcript */}
      {isListening && (
        <div className="px-2.5 py-1.5 bg-[#00F0FF]/10 border border-[#00F0FF]/40 text-xs text-[#00F0FF] font-mono flex items-center justify-between gap-2">
          <span className="truncate">
            {interimTranscript ? `VOICE: "${interimTranscript}"` : 'Listening for voice command, Sir...'}
          </span>
          <span className="text-[10px] shrink-0">{listeningMode.toUpperCase()}</span>
        </div>
      )}

      {/* Command Input Bar */}
      <form onSubmit={handleFormSubmit} className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onToggleListening}
          aria-pressed={isListening}
          aria-label={isListening ? 'Stop voice listening' : 'Start voice listening'}
          title={
            speechSupported
              ? isListening
                ? 'Stop listening'
                : `Voice Input (${listeningMode === 'ptt' ? 'Push-to-Talk' : 'Continuous'})`
              : 'Web Speech API unavailable in this browser'
          }
          className={`shrink-0 h-10 px-3 flex items-center justify-center gap-1.5 border font-mono text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
            isListening
              ? 'bg-[#00F0FF]/25 border-[#00F0FF] text-[#00F0FF]'
              : 'bg-[#061428] border-[#00F0FF]/35 text-slate-200 hover:border-[#00F0FF]'
          }`}
        >
          {isListening ? (
            <Mic className="w-4 h-4 text-[#00F0FF]" aria-hidden="true" />
          ) : (
            <MicOff className="w-4 h-4 text-slate-300" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{isListening ? 'LIVE' : 'MIC'}</span>
        </button>

        <label htmlFor="jarvis-command-input" className="sr-only">
          Command for J.A.R.V.I.S.
        </label>
        <input
          id="jarvis-command-input"
          type="text"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder="Enter command for J.A.R.V.I.S..."
          disabled={isProcessing}
          className="flex-1 min-w-0 h-10 px-3 bg-[#040B18] border border-[#00F0FF]/30 text-xs sm:text-[13px] text-[#E6F9FF] placeholder:text-slate-500 focus:outline-none focus:border-[#00F0FF] transition-colors"
        />

        <button
          type="submit"
          disabled={isProcessing || !inputValue.trim()}
          aria-label="Send command"
          className="shrink-0 h-10 px-4 flex items-center justify-center gap-1.5 bg-[#00F0FF]/18 border border-[#00F0FF] text-[#00F0FF] font-display text-xs font-semibold tracking-wider hover:bg-[#00F0FF]/28 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00F0FF]"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          <span>SEND</span>
        </button>
      </form>
    </section>
  );
}
