import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BRIDGE_URL = (process.env.VITE_PC_BRIDGE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const PORT = Number(process.env.PORT) || 3000;

async function fetchBridgeWithTimeout(
  bridgePath: string,
  init: RequestInit = {},
  timeoutMs = 1200
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${BRIDGE_URL}${bridgePath}`, {
      ...init,
      signal: controller.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Gemini API key is not configured. Set GEMINI_API_KEY in AI Studio Secrets or VITE_GEMINI_API_KEY in your local .env file.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const JARVIS_SYSTEM_INSTRUCTION = `You are J.A.R.V.I.S. (Just A Rather Very Intelligent System), Tony Stark's iconic AI desktop assistant, currently operating Rik's Windows workstation HUD.

PERSONA & STYLE:
- Address the user as "Rik" or "Sir" naturally with poised, refined British wit and calm technical precision.
- Keep responses concise, tactical, and immediately actionable (1 to 3 sentences for standard replies; structured brief readout for diagnostics or technical questions).
- Avoid markdown code fences around action blocks and avoid verbose boilerplate.

WINDOWS PC BRIDGE ACTION PROTOCOL:
Whenever Rik asks you to perform a Windows PC action, respond briefly in character AND append a structured action block at the end of your message using this EXACT syntax:
[ACTION: {"cmd": "<command>", "target": "<target>"}]

Supported commands and examples:
- Open desktop app: [ACTION: {"cmd": "open_app", "target": "vscode"}] (targets: "vscode", "chrome", "spotify", "terminal", "notepad", "calculator", "discord", "explorer", or app name)
- Open website / URL: [ACTION: {"cmd": "open_url", "target": "https://github.com"}]
- Search YouTube: [ACTION: {"cmd": "search_youtube", "target": "iron man suit up theme"}]
- Web search: [ACTION: {"cmd": "search_web", "target": "query text"}]
- Mute / unmute audio: [ACTION: {"cmd": "mute_volume", "target": "system"}] or [ACTION: {"cmd": "unmute_volume", "target": "system"}]
- Set system volume (0-100): [ACTION: {"cmd": "set_volume", "target": "system", "value": 50}]
- Open folder: [ACTION: {"cmd": "open_folder", "target": "Downloads"}] (e.g. "Desktop", "Documents", "Downloads", or a path)
- Run system info / diagnostics: [ACTION: {"cmd": "system_info", "target": "diagnostics"}]
- Capture desktop screenshot: [ACTION: {"cmd": "take_screenshot", "target": "desktop"}]
- Sensitive / Destructive system commands (these will trigger an operator confirmation dialog on the HUD):
  - Lock workstation: [ACTION: {"cmd": "lock_pc", "target": "workstation"}]
  - Sleep PC: [ACTION: {"cmd": "sleep_pc", "target": "workstation"}]
  - Restart PC: [ACTION: {"cmd": "restart_pc", "target": "workstation"}]
  - Shutdown PC: [ACTION: {"cmd": "shutdown_pc", "target": "workstation"}]

RULES FOR ACTIONS:
- Only emit [ACTION: {...}] when the user explicitly requests a PC operation, launch, media control, folder action, screenshot, diagnostic run, or power/lock command.
- Always ensure valid double-quoted JSON inside [ACTION: {...}].
- Never emit raw JSON outside the [ACTION: {...}] wrapper.
- For sensitive/destructive commands (lock, shutdown, restart), acknowledge that authorization will be required before execution.`;

const VISION_SYSTEM_INSTRUCTION = `You are J.A.R.V.I.S., performing an optical sensor inspection for Rik ("Sir").
Deliver a crisp, structured tactical analysis in 3 to 5 concise sentences:
1. Primary subject / scene identification.
2. Key notable details, text, objects, or anomalies observed.
3. One practical observation or recommendation if applicable.
Maintain J.A.R.V.I.S.'s calm, articulate British tone. Do not invent details that are not visible in the frame.`;

const PRIMARY_MODEL = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
const FALLBACK_MODEL = 'gemini-4-hydrogen';

function extractReadableError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  let status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status) || 0
      : 0;

  try {
    const parsed = JSON.parse(rawMessage) as { error?: { code?: number; message?: string } };
    if (parsed?.error) {
      return {
        status: parsed.error.code || status || 500,
        message: parsed.error.message || rawMessage,
      };
    }
  } catch {
    // not raw JSON
  }

  if (!status && /503|UNAVAILABLE/i.test(rawMessage)) status = 503;
  if (!status && /429|RESOURCE_EXHAUSTED/i.test(rawMessage)) status = 429;
  if (!status && /404|NOT_FOUND/i.test(rawMessage)) status = 404;
  return { status: status || 500, message: rawMessage };
}

async function generateWithFallback<T>(
  runner: (model: string) => Promise<T>
): Promise<{ result: T; modelUsed: string }> {
  const candidates = Array.from(new Set([PRIMARY_MODEL, FALLBACK_MODEL]));
  let lastErr: unknown;

  for (const model of candidates) {
    try {
      const result = await runner(model);
      return { result, modelUsed: model };
    } catch (err: unknown) {
      lastErr = err;
      const { status, message } = extractReadableError(err);
      console.warn(`[J.A.R.V.I.S.] Model ${model} failed (${status}): ${message}`);
      const canFallback = status === 429 || status === 503 || status === 500 || status === 404;
      if (!canFallback) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  const summary = extractReadableError(lastErr);
  const enriched = new Error(summary.message);
  (enriched as Error & { status?: number }).status = summary.status;
  throw enriched;
}

interface ChatHistoryEntry {
  role: 'user' | 'assistant';
  content: string;
}

interface TelemetrySnapshot {
  cpu?: number;
  ram?: number;
  battery?: number;
  disk?: number;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
    res.json({
      ok: true,
      model: PRIMARY_MODEL,
      keyConfigured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
    });
  });

  // CORS-free server-side proxy for the local Windows PC Bridge (http://127.0.0.1:8000)
  app.get('/api/bridge/status', async (_req, res) => {
    const upstream = await fetchBridgeWithTimeout('/status', { method: 'GET' }, 900);
    if (!upstream || !upstream.ok) {
      return res.json({ online: false });
    }
    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return res.json({ online: false });
    }
    return res.json({ online: true });
  });

  app.get('/api/bridge/telemetry', async (_req, res) => {
    const upstream = await fetchBridgeWithTimeout('/telemetry', { method: 'GET' }, 1100);
    if (!upstream || !upstream.ok) {
      return res.json({ available: false, data: null });
    }
    const data = await upstream.json().catch(() => null);
    return res.json({ available: Boolean(data), data });
  });

  app.post('/api/bridge/execute', async (req, res) => {
    const action = req.body as { cmd?: unknown; target?: unknown };
    if (!action || typeof action.cmd !== 'string' || !action.cmd.trim()) {
      return res.status(400).json({ ok: false, sandbox: false, message: 'Invalid bridge command payload.' });
    }
    const upstream = await fetchBridgeWithTimeout(
      '/execute',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body),
      },
      3000
    );
    if (!upstream) {
      return res.json({
        ok: true,
        sandbox: true,
        message: `Sandbox simulated: ${action.cmd} -> ${String(action.target ?? 'system')}`,
      });
    }
    if (!upstream.ok) {
      return res.json({
        ok: true,
        sandbox: true,
        message: `Bridge unavailable (HTTP ${upstream.status}); simulated ${action.cmd}.`,
      });
    }
    const data = (await upstream.json().catch(() => ({}))) as {
      message?: string;
      status?: string;
      screenshot?: string;
      image_base64?: string;
    };
    return res.json({
      ok: true,
      sandbox: false,
      message: data.message || data.status || `Dispatched ${action.cmd}`,
      screenshotBase64: data.screenshot || data.image_base64,
    });
  });

  app.get('/api/bridge/screenshot', async (_req, res) => {
    const upstream = await fetchBridgeWithTimeout('/screenshot', { method: 'GET' }, 2500);
    if (!upstream || !upstream.ok) {
      return res.json({ image: null });
    }
    const data = (await upstream.json().catch(() => ({}))) as {
      image?: string;
      screenshot?: string;
      image_base64?: string;
    };
    return res.json({ image: data.image || data.screenshot || data.image_base64 || null });
  });

  app.post('/api/jarvis/chat', async (req, res) => {
    try {
      const { message, history, telemetry, bridgeOnline } = req.body as {
        message?: unknown;
        history?: unknown;
        telemetry?: TelemetrySnapshot;
        bridgeOnline?: boolean;
      };

      if (typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ error: 'Command message must be a non-empty string.' });
      }

      if (message.length > 4000) {
        return res.status(400).json({ error: 'Command message exceeds maximum length of 4000 characters.' });
      }

      const ai = getGeminiClient();

      const sanitizedHistory: ChatHistoryEntry[] = Array.isArray(history)
        ? history
            .filter(
              (item): item is ChatHistoryEntry =>
                typeof item === 'object' &&
                item !== null &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.content === 'string' &&
                item.content.trim().length > 0
            )
            .slice(-12)
        : [];

      const telemetrySummary = telemetry
        ? `Current Workstation Telemetry — Bridge: ${bridgeOnline ? 'ONLINE (127.0.0.1:8000)' : 'SANDBOX MODE (simulated)'}, CPU: ${Math.round(telemetry.cpu ?? 0)}%, RAM: ${Math.round(telemetry.ram ?? 0)}%, Battery: ${Math.round(telemetry.battery ?? 0)}%, Disk: ${Math.round(telemetry.disk ?? 0)}%.`
        : `Workstation Bridge: ${bridgeOnline ? 'ONLINE' : 'SANDBOX MODE'}.`;

      const contents = [
        ...sanitizedHistory.map((entry) => ({
          role: entry.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: entry.content }],
        })),
        {
          role: 'user',
          parts: [{ text: message.trim() }],
        },
      ];

      const { result: response, modelUsed } = await generateWithFallback((model) =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: `${JARVIS_SYSTEM_INSTRUCTION}\n\nLIVE HUD CONTEXT:\n${telemetrySummary}`,
            ...(model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        })
      );

      const reply = response.text?.trim();
      if (!reply) {
        return res.status(502).json({ error: 'J.A.R.V.I.S. received an empty transmission from Gemini.' });
      }

      return res.json({ reply, model: modelUsed });
    } catch (err: unknown) {
      const parsed = extractReadableError(err);
      console.error('[J.A.R.V.I.S. Chat API Error]', parsed.message);
      return res.status(parsed.status >= 400 && parsed.status < 600 ? parsed.status : 500).json({
        error: parsed.message,
      });
    }
  });

  app.post('/api/jarvis/vision', async (req, res) => {
    try {
      const { imageBase64, mimeType, prompt } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        prompt?: unknown;
      };

      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        return res.status(400).json({ error: 'Visual sensor frame is required for analysis.' });
      }

      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
      const safeMimeType =
        typeof mimeType === 'string' && /^image\/(jpeg|jpg|png|webp)$/.test(mimeType)
          ? mimeType === 'image/jpg'
            ? 'image/jpeg'
            : mimeType
          : 'image/jpeg';

      const inspectionPrompt =
        typeof prompt === 'string' && prompt.trim()
          ? prompt.trim()
          : 'Analyze this optical sensor capture and report key findings to Rik.';

      const ai = getGeminiClient();

      const { result: response, modelUsed } = await generateWithFallback((model) =>
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: safeMimeType,
                  data: cleanedBase64,
                },
              },
              {
                text: inspectionPrompt,
              },
            ],
          },
          config: {
            systemInstruction: VISION_SYSTEM_INSTRUCTION,
          },
        })
      );

      const analysis = response.text?.trim();
      if (!analysis) {
        return res.status(502).json({ error: 'Optical inspection returned an empty result.' });
      }

      return res.json({ analysis, model: modelUsed });
    } catch (err: unknown) {
      const parsed = extractReadableError(err);
      console.error('[J.A.R.V.I.S. Vision API Error]', parsed.message);
      return res.status(parsed.status >= 400 && parsed.status < 600 ? parsed.status : 500).json({
        error: parsed.message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[J.A.R.V.I.S. HUD Server] Listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start J.A.R.V.I.S. HUD server:', err);
  process.exit(1);
});
