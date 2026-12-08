export type ReactorState = 'idle' | 'listening' | 'processing' | 'speaking';

export type ListeningMode = 'ptt' | 'continuous';

export interface TelemetryData {
  cpu: number;
  ram: number;
  battery: number;
  disk: number;
  isCharging?: boolean;
  uptime?: string;
}

export interface JarvisAction {
  cmd: string;
  target: string;
  value?: string | number | boolean;
  args?: Record<string, unknown>;
}

export type ExecutionStatus = 'executed' | 'sandbox' | 'pending_confirm' | 'cancelled' | 'error';

export interface BridgeExecutionRecord {
  id: string;
  timestamp: string;
  action: JarvisAction;
  summary: string;
  status: ExecutionStatus;
  detail: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  actions?: JarvisAction[];
  actionStatuses?: Record<number, ExecutionStatus>;
  isError?: boolean;
}

export interface CommandHistoryActionItem {
  action: JarvisAction;
  status: ExecutionStatus;
}

export interface CommandHistoryEntry {
  id: string;
  timestamp: string;
  userRequest: string;
  jarvisResponse: string;
  actions: CommandHistoryActionItem[];
  isError?: boolean;
}

