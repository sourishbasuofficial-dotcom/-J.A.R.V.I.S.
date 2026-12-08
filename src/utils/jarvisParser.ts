import type { JarvisAction } from '../types/jarvis';

export interface ParsedJarvisReply {
  displayText: string;
  spokenText: string;
  actions: JarvisAction[];
  parseErrors: string[];
}

const DESTRUCTIVE_COMMANDS = new Set([
  'shutdown',
  'shutdown_pc',
  'restart',
  'restart_pc',
  'reboot',
  'lock',
  'lock_pc',
  'sleep',
  'sleep_pc',
  'hibernate',
  'logoff',
  'sign_out',
  'delete',
  'delete_file',
  'kill_process',
  'format',
]);

const DESTRUCTIVE_TARGET_PATTERN = /\b(shutdown|restart|reboot|lock|hibernate|format|del\s|rm\s-rf)\b/i;

/**
 * Extracts balanced JSON objects inside `[ACTION: { ... }]` blocks from a J.A.R.V.I.S. response.
 */
export function parseJarvisResponse(rawText: string): ParsedJarvisReply {
  const actions: JarvisAction[] = [];
  const parseErrors: string[] = [];
  const spansToRemove: Array<{ start: number; end: number }> = [];

  const markerRegex = /\[ACTION\s*:/gi;
  let match: RegExpExecArray | null;

  while ((match = markerRegex.exec(rawText)) !== null) {
    const blockStart = match.index;
    const afterMarker = match.index + match[0].length;

    // Find opening brace
    let cursor = afterMarker;
    while (cursor < rawText.length && /\s/.test(rawText[cursor])) {
      cursor++;
    }

    if (cursor >= rawText.length || rawText[cursor] !== '{') {
      parseErrors.push(`Malformed action block at index ${blockStart}: missing JSON object.`);
      continue;
    }

    // Walk balanced JSON braces, respecting quoted strings and escapes
    let depth = 0;
    let inString = false;
    let escaped = false;
    let jsonEnd = -1;

    for (let i = cursor; i < rawText.length; i++) {
      const ch = rawText[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          jsonEnd = i;
          break;
        }
      }
    }

    if (jsonEnd === -1) {
      parseErrors.push(`Unterminated JSON object in action block at index ${blockStart}.`);
      continue;
    }

    // Find closing bracket `]`
    let closingBracket = jsonEnd + 1;
    while (closingBracket < rawText.length && /\s/.test(rawText[closingBracket])) {
      closingBracket++;
    }
    const blockEnd =
      closingBracket < rawText.length && rawText[closingBracket] === ']'
        ? closingBracket + 1
        : jsonEnd + 1;

    const jsonSlice = rawText.slice(cursor, jsonEnd + 1);
    try {
      const parsed = JSON.parse(jsonSlice) as Record<string, unknown>;
      if (typeof parsed.cmd === 'string' && parsed.cmd.trim().length > 0) {
        const action: JarvisAction = {
          cmd: parsed.cmd.trim().toLowerCase(),
          target: typeof parsed.target === 'string' ? parsed.target.trim() : String(parsed.target ?? ''),
        };
        if (parsed.value !== undefined) {
          action.value = parsed.value as string | number | boolean;
        }
        if (parsed.args && typeof parsed.args === 'object' && !Array.isArray(parsed.args)) {
          action.args = parsed.args as Record<string, unknown>;
        }
        actions.push(action);
        spansToRemove.push({ start: blockStart, end: blockEnd });
      } else {
        parseErrors.push(`Action block missing valid "cmd" field: ${jsonSlice}`);
      }
    } catch (err) {
      parseErrors.push(
        `Invalid JSON in action block: ${err instanceof Error ? err.message : 'parse failed'}`
      );
    }

    markerRegex.lastIndex = blockEnd;
  }

  // Strip parsed action blocks from clean display/spoken prose
  let cleanText = rawText;
  for (let i = spansToRemove.length - 1; i >= 0; i--) {
    const { start, end } = spansToRemove[i];
    cleanText = cleanText.slice(0, start) + cleanText.slice(end);
  }

  const normalized = cleanText.replace(/\n{3,}/g, '\n\n').trim();
  const spokenText = normalized
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    displayText: normalized || (actions.length > 0 ? 'Command queued for workstation bridge, Sir.' : ''),
    spokenText,
    actions,
    parseErrors,
  };
}

export function isDestructiveAction(action: JarvisAction): boolean {
  const cmd = action.cmd.trim().toLowerCase();
  if (DESTRUCTIVE_COMMANDS.has(cmd)) {
    return true;
  }
  if (cmd === 'run_command' && DESTRUCTIVE_TARGET_PATTERN.test(action.target)) {
    return true;
  }
  return false;
}

export function formatActionSummary(action: JarvisAction): string {
  const cmd = action.cmd.toLowerCase();
  const target = action.target || 'system';
  switch (cmd) {
    case 'open_app':
      return `Launch ${target.toUpperCase()}`;
    case 'open_url':
      return `Open URL: ${target}`;
    case 'search_youtube':
      return `YouTube Search: ${target}`;
    case 'search_web':
      return `Web Search: ${target}`;
    case 'mute_volume':
      return 'Mute System Audio';
    case 'unmute_volume':
      return 'Unmute System Audio';
    case 'set_volume':
      return `Set Volume to ${action.value ?? target}%`;
    case 'lock_pc':
    case 'lock':
      return 'Lock Windows Workstation';
    case 'shutdown_pc':
    case 'shutdown':
      return 'Shutdown Workstation';
    case 'restart_pc':
    case 'restart':
      return 'Restart Workstation';
    case 'sleep_pc':
    case 'sleep':
      return 'Put Workstation to Sleep';
    case 'system_info':
      return 'Run System Diagnostics';
    case 'open_folder':
      return `Open Folder: ${target}`;
    case 'take_screenshot':
      return 'Capture Desktop Screenshot';
    default:
      return `${cmd.replace(/_/g, ' ').toUpperCase()}: ${target}`;
  }
}
