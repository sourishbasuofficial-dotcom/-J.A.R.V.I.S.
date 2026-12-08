import type { JarvisAction, TelemetryData } from '../types/jarvis';
import { normalizeBridgeTelemetry } from '../utils/telemetry';

const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8000';

export function getBridgeBaseUrl(): string {
  const configured = import.meta.env.VITE_PC_BRIDGE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  return DEFAULT_BRIDGE_URL;
}

/**
 * When running locally on localhost/127.0.0.1 (Windows Vite dev server or container),
 * route bridge requests through the local Express proxy `/api/bridge/*` so the browser
 * never encounters CORS blocks or console noise even if the Python bridge omits CORS headers.
 */
function shouldUseLocalProxy(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 1500): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkBridgeStatus(): Promise<boolean> {
  try {
    if (shouldUseLocalProxy()) {
      const res = await fetchWithTimeout('/api/bridge/status', { method: 'GET' }, 1400);
      if (!res.ok) return false;
      const data = (await res.json()) as { online?: boolean };
      return Boolean(data.online);
    }
    const res = await fetchWithTimeout(`${getBridgeBaseUrl()}/status`, { method: 'GET' }, 1200);
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchBridgeTelemetry(): Promise<TelemetryData | null> {
  try {
    if (shouldUseLocalProxy()) {
      const res = await fetchWithTimeout('/api/bridge/telemetry', { method: 'GET' }, 1500);
      if (!res.ok) return null;
      const payload = (await res.json()) as { available?: boolean; data?: unknown };
      if (!payload.available) return null;
      return normalizeBridgeTelemetry(payload.data);
    }
    const res = await fetchWithTimeout(`${getBridgeBaseUrl()}/telemetry`, { method: 'GET' }, 1400);
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    return normalizeBridgeTelemetry(json);
  } catch {
    return null;
  }
}

export interface BridgeExecuteResult {
  ok: boolean;
  sandbox: boolean;
  message: string;
  screenshotBase64?: string;
}

export async function executeBridgeAction(action: JarvisAction): Promise<BridgeExecuteResult> {
  try {
    if (shouldUseLocalProxy()) {
      const res = await fetchWithTimeout(
        '/api/bridge/execute',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action),
        },
        3500
      );
      if (!res.ok) {
        return {
          ok: true,
          sandbox: true,
          message: `Sandbox simulated: ${action.cmd} -> ${action.target || 'system'}`,
        };
      }
      return (await res.json()) as BridgeExecuteResult;
    }

    const res = await fetchWithTimeout(
      `${getBridgeBaseUrl()}/execute`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      },
      3500
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        sandbox: false,
        message: errText || `Bridge returned HTTP ${res.status}`,
      };
    }

    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      status?: string;
      screenshot?: string;
      image_base64?: string;
    };

    return {
      ok: true,
      sandbox: false,
      message: data.message || data.status || `Dispatched ${action.cmd} (${action.target})`,
      screenshotBase64: data.screenshot || data.image_base64,
    };
  } catch {
    return {
      ok: true,
      sandbox: true,
      message: `Sandbox simulated: ${action.cmd} -> ${action.target || 'system'}`,
    };
  }
}

export async function requestBridgeScreenshot(): Promise<string | null> {
  try {
    if (shouldUseLocalProxy()) {
      const res = await fetchWithTimeout('/api/bridge/screenshot', { method: 'GET' }, 3000);
      if (!res.ok) return null;
      const data = (await res.json()) as { image?: string | null };
      return data.image || null;
    }
    const res = await fetchWithTimeout(`${getBridgeBaseUrl()}/screenshot`, { method: 'GET' }, 3000);
    if (!res.ok) return null;
    const data = (await res.json()) as { image?: string; screenshot?: string; image_base64?: string };
    return data.image || data.screenshot || data.image_base64 || null;
  } catch {
    return null;
  }
}
