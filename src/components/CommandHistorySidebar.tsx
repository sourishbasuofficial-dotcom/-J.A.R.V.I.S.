import { useEffect, useRef } from 'react';
import { History, Trash2, Code2 } from 'lucide-react';
import type { CommandHistoryEntry, ExecutionStatus } from '../types/jarvis';
import { HudBrackets } from './HudBrackets';

interface CommandHistorySidebarProps {
  entries: CommandHistoryEntry[];
  onClearHistory: () => void;
}

const STATUS_META: Record<ExecutionStatus, { label: string; cls: string }> = {
  executed: { label: 'EXECUTED', cls: 'text-[#00F0FF]' },
  sandbox: { label: 'SANDBOX', cls: 'text-[#FF9500]' },
  pending_confirm: { label: 'AWAITING AUTH', cls: 'text-[#FF9500]' },
  cancelled: { label: 'ABORTED', cls: 'text-slate-400' },
  error: { label: 'ERROR', cls: 'text-rose-400' },
};

export function CommandHistorySidebar({
  entries,
  onClearHistory,
}: CommandHistorySidebarProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll to the latest entry whenever a new command, response, or action update arrives
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: 'smooth',
      });
    }
    bottomSentinelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries]);

  return (
    <aside
      aria-label="Command History"
      data-testid="command-history-sidebar"
      className="hud-panel relative flex flex-col p-4 gap-3 h-full min-h-0"
    >
      <HudBrackets tone="cyan" size="sm" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#00F0FF]/20 pb-2.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <History className="w-3.5 h-3.5 text-[#00F0FF] shrink-0" aria-hidden="true" />
          <h2 className="font-display text-[11px] font-semibold tracking-[0.12em] text-[#00F0FF] whitespace-nowrap">
            COMMAND HISTORY
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">{entries.length}</span>
          <button
            type="button"
            onClick={onClearHistory}
            disabled={entries.length === 0}
            aria-label="Clear command history"
            className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono text-slate-300 border border-[#00F0FF]/25 hover:border-[#00F0FF] hover:text-[#00F0FF] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[#00F0FF]"
          >
            <Trash2 className="w-3 h-3" aria-hidden="true" />
            CLEAR
          </button>
        </div>
      </div>

      {/* Auto-scrolling History Feed */}
      <div
        ref={scrollContainerRef}
        data-testid="command-history-list"
        className="flex-1 overflow-y-auto hud-scroll pr-1 space-y-3 min-h-[160px]"
      >
        {entries.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-3 py-8 gap-2">
            <Code2 className="w-6 h-6 text-[#00F0FF]/40" aria-hidden="true" />
            <p className="font-display text-[11px] tracking-[0.16em] text-slate-300">
              NO DIRECTIVES LOGGED
            </p>
            <p className="text-[11px] font-mono text-slate-500 leading-relaxed">
              Every request, J.A.R.V.I.S. reply, and executed JSON action block will be archived here.
            </p>
          </div>
        ) : (
          entries.map((entry, idx) => (
            <article
              key={entry.id}
              data-testid="command-history-entry"
              className="border-b border-[#00F0FF]/15 pb-3 last:border-b-0 space-y-2"
            >
              {/* Entry Metadata */}
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                <span className="font-display tracking-widest text-[#00F0FF]">
                  #{String(idx + 1).padStart(2, '0')}
                </span>
                <span className="tabular-nums">{entry.timestamp}</span>
              </div>

              {/* User Request */}
              <div className="space-y-0.5">
                <div className="text-[10px] font-display tracking-[0.14em] text-[#38BDF8]">
                  RIK REQUEST
                </div>
                <p className="text-xs font-mono text-slate-100 leading-snug break-words">
                  {entry.userRequest}
                </p>
              </div>

              {/* J.A.R.V.I.S. Response */}
              <div className="space-y-0.5">
                <div className="text-[10px] font-display tracking-[0.14em] text-[#00F0FF]">
                  J.A.R.V.I.S. REPLY
                </div>
                <p
                  className={`text-xs font-mono leading-relaxed whitespace-pre-line break-words ${
                    entry.isError ? 'text-[#FF9500]' : 'text-slate-300'
                  }`}
                >
                  {entry.jarvisResponse}
                </p>
              </div>

              {/* Executed JSON Action Blocks */}
              {entry.actions.length > 0 && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="text-[10px] font-display tracking-[0.14em] text-slate-400">
                    JSON ACTION PAYLOAD
                  </div>
                  {entry.actions.map((item, actionIdx) => {
                    const statusMeta = STATUS_META[item.status];
                    return (
                      <div
                        key={`${entry.id}-json-${actionIdx}`}
                        className="bg-[#040B18] border border-[#00F0FF]/25 p-2 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-slate-400">ACTION [{actionIdx + 1}]</span>
                          <span className={`font-semibold ${statusMeta.cls}`}>
                            {statusMeta.label}
                          </span>
                        </div>
                        <pre className="text-[10px] font-mono text-[#00F0FF] overflow-x-auto whitespace-pre-wrap break-all leading-tight">
                          {JSON.stringify(item.action)}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          ))
        )}
        <div ref={bottomSentinelRef} />
      </div>
    </aside>
  );
}
