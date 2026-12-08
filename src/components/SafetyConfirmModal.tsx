import { AlertTriangle, ShieldAlert } from 'lucide-react';
import type { JarvisAction } from '../types/jarvis';
import { formatActionSummary } from '../utils/jarvisParser';
import { HudBrackets } from './HudBrackets';

interface SafetyConfirmModalProps {
  pendingAction: JarvisAction | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function SafetyConfirmModal({
  pendingAction,
  onConfirm,
  onCancel,
}: SafetyConfirmModalProps) {
  if (!pendingAction) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-modal-title"
    >
      <div className="hud-panel-amber relative w-full max-w-md p-5 space-y-4">
        <HudBrackets tone="amber" size="md" />

        <div className="flex items-start gap-3">
          <ShieldAlert className="w-6 h-6 text-[#FF9500] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2
              id="safety-modal-title"
              className="font-display text-sm font-bold tracking-[0.16em] text-[#FF9500]"
            >
              AUTHORIZATION REQUIRED
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              This command affects workstation power, session lock, or protected system state. Confirm
              execution before J.A.R.V.I.S. dispatches it to the local PC bridge.
            </p>
          </div>
        </div>

        <div className="bg-[#0B0805] border border-[#FF9500]/35 p-3 space-y-1.5 text-xs font-mono">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">DIRECTIVE</span>
            <span className="text-[#FF9500] font-semibold">{formatActionSummary(pendingAction)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">PAYLOAD</span>
            <code className="text-slate-200 text-[11px] truncate max-w-[260px]">
              {JSON.stringify(pendingAction)}
            </code>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-mono text-slate-200 bg-[#0A1324] border border-slate-600 hover:border-slate-400 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#FF9500]"
          >
            ABORT
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-display font-semibold tracking-wider text-[#030712] bg-[#FF9500] hover:bg-[#FFA826] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF9500]"
          >
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            CONFIRM EXECUTION
          </button>
        </div>
      </div>
    </div>
  );
}
