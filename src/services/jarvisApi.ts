import type { TelemetryData } from '../types/jarvis';

export interface JarvisChatRequest {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  telemetry: TelemetryData;
  bridgeOnline: boolean;
}

export interface JarvisChatResponse {
  reply: string;
  model: string;
}

export interface JarvisVisionRequest {
  imageBase64: string;
  mimeType?: string;
  prompt?: string;
}

export interface JarvisVisionResponse {
  analysis: string;
  model: string;
}

export async function sendJarvisChat(payload: JarvisChatRequest): Promise<JarvisChatResponse> {
  const res = await fetch('/api/jarvis/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    reply?: string;
    model?: string;
    error?: string;
  };

  if (!res.ok || !data.reply) {
    throw new Error(data.error || `J.A.R.V.I.S. core communication failed (HTTP ${res.status}).`);
  }

  return {
    reply: data.reply,
    model: data.model || 'gemini-2.5-flash',
  };
}

export async function sendJarvisVision(payload: JarvisVisionRequest): Promise<JarvisVisionResponse> {
  const res = await fetch('/api/jarvis/vision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    analysis?: string;
    model?: string;
    error?: string;
  };

  if (!res.ok || !data.analysis) {
    throw new Error(data.error || `Optical analysis failed (HTTP ${res.status}).`);
  }

  return {
    analysis: data.analysis,
    model: data.model || 'gemini-2.5-flash',
  };
}
