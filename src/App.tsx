import { useCallback, useEffect, useRef, useState } from 'react';
import { ArcReactor } from './components/ArcReactor';
import { CommandHistorySidebar } from './components/CommandHistorySidebar';
import { CommsConsole } from './components/CommsConsole';
import { HudHeader } from './components/HudHeader';
import { SafetyConfirmModal } from './components/SafetyConfirmModal';
import { TelemetryPanel } from './components/TelemetryPanel';
import { VisualSensorPanel } from './components/VisualSensorPanel';
import { sendJarvisChat, sendJarvisVision } from './services/jarvisApi';
import {
  checkBridgeStatus,
  executeBridgeAction,
  fetchBridgeTelemetry,
  requestBridgeScreenshot,
} from './services/pcBridge';
import type {
  BridgeExecutionRecord,
  ChatMessage,
  CommandHistoryEntry,
  ExecutionStatus,
  JarvisAction,
  ListeningMode,
  ReactorState,
  TelemetryData,
} from './types/jarvis';
import {
  formatActionSummary,
  isDestructiveAction,
  parseJarvisResponse,
} from './utils/jarvisParser';
import { soundEngine } from './utils/soundEngine';
import {
  createSpeechRecognition,
  isSpeechRecognitionSupported,
  speakAsJarvis,
  stopJarvisSpeech,
  type SpeechRecognitionLike,
} from './utils/speech';
import { INITIAL_SIMULATED_TELEMETRY, stepSimulatedTelemetry } from './utils/telemetry';

function nowStamp(): string {
  return new Date().toTimeString().slice(0, 8);
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface PendingConfirmItem {
  action: JarvisAction;
  messageId: string;
  actionIndex: number;
}

export default function App() {
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryData>(INITIAL_SIMULATED_TELEMETRY);
  const [cpuHistory, setCpuHistory] = useState<number[]>([22, 24, 23, 25, 24]);

  const [sfxMuted, setSfxMuted] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [listeningMode, setListeningMode] = useState<ListeningMode>('ptt');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isScanning, setIsScanning] = useState(false);

  const [inputValue, setInputValue] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'jarvis-boot',
      role: 'assistant',
      content:
        'Good evening, Sir. All primary HUD telemetry circuits are initialized. How may I assist with your workstation today, Rik?',
      timestamp: nowStamp(),
    },
  ]);

  const [executionLog, setExecutionLog] = useState<BridgeExecutionRecord[]>([]);
  const [commandHistory, setCommandHistory] = useState<CommandHistoryEntry[]>([]);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmItem | null>(null);

  const [lastAnalysis, setLastAnalysis] = useState<string | null>(null);
  const [lastAnalysisTime, setLastAnalysisTime] = useState<string | null>(null);
  const [visionError, setVisionError] = useState<string | null>(null);
  const [externalSnapshotPreview, setExternalSnapshotPreview] = useState<string | null>(null);

  const tickRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const continuousActiveRef = useRef(false);
  const messagesRef = useRef(messages);
  const telemetryRef = useRef(telemetry);
  const bridgeOnlineRef = useRef(bridgeOnline);
  const voiceEnabledRef = useRef(voiceEnabled);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    bridgeOnlineRef.current = bridgeOnline;
  }, [bridgeOnline]);

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);

  const speechSupported = isSpeechRecognitionSupported();

  // Poll local Windows PC Bridge (/status and /telemetry) every 2 seconds
  useEffect(() => {
    let active = true;

    const pollBridge = async () => {
      tickRef.current += 1;
      const online = await checkBridgeStatus();
      if (!active) return;
      setBridgeOnline(online);

      if (online) {
        const live = await fetchBridgeTelemetry();
        if (!active) return;
        if (live) {
          setTelemetry(live);
          setCpuHistory((prev) => [...prev.slice(-19), live.cpu]);
          return;
        }
      }

      setTelemetry((prev) => {
        const next = stepSimulatedTelemetry(prev, tickRef.current);
        setCpuHistory((hist) => [...hist.slice(-19), next.cpu]);
        return next;
      });
    };

    void pollBridge();
    const interval = window.setInterval(() => {
      void pollBridge();
    }, 2000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  // Preload speech synthesis voices on browsers that load asynchronously
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
    return () => {
      stopJarvisSpeech();
      soundEngine.detachMicrophoneAnalyser();
      recognitionRef.current?.abort();
    };
  }, []);

  const recordExecution = useCallback(
    (action: JarvisAction, status: ExecutionStatus, detail: string) => {
      const entry: BridgeExecutionRecord = {
        id: makeId('exec'),
        timestamp: nowStamp(),
        action,
        summary: formatActionSummary(action),
        status,
        detail,
      };
      setExecutionLog((prev) => [entry, ...prev].slice(0, 20));
    },
    []
  );

  const updateMessageActionStatus = useCallback(
    (messageId: string, actionIndex: number, status: ExecutionStatus) => {
      setMessages((prev) =>
        prev.map((msg) => {
          if (msg.id !== messageId) return msg;
          return {
            ...msg,
            actionStatuses: {
              ...(msg.actionStatuses || {}),
              [actionIndex]: status,
            },
          };
        })
      );
      setCommandHistory((prev) =>
        prev.map((entry) => {
          if (entry.id !== messageId) return entry;
          return {
            ...entry,
            actions: entry.actions.map((item, idx) =>
              idx === actionIndex ? { ...item, status } : item
            ),
          };
        })
      );
    },
    []
  );

  const dispatchBridgeAction = useCallback(
    async (action: JarvisAction, messageId: string, actionIndex: number) => {
      const result = await executeBridgeAction(action);
      const status: ExecutionStatus = !result.ok
        ? 'error'
        : result.sandbox
          ? 'sandbox'
          : 'executed';
      updateMessageActionStatus(messageId, actionIndex, status);
      recordExecution(action, status, result.message);
      if (result.ok) {
        soundEngine.playSuccess();
      } else {
        soundEngine.playAlert();
      }
      return result;
    },
    [recordExecution, updateMessageActionStatus]
  );

  const speakReply = useCallback((text: string) => {
    if (!voiceEnabledRef.current || !text.trim()) return;
    speakAsJarvis(text, {
      enabled: true,
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  }, []);

  const submitCommand = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      soundEngine.playClick();
      stopJarvisSpeech();
      setIsSpeaking(false);
      setInputValue('');
      setInterimTranscript('');

      const userMsg: ChatMessage = {
        id: makeId('usr'),
        role: 'user',
        content: text,
        timestamp: nowStamp(),
      };

      const historySnapshot = messagesRef.current
        .filter((m): m is ChatMessage & { role: 'user' | 'assistant' } =>
          m.role === 'user' || m.role === 'assistant'
        )
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages((prev) => [...prev, userMsg]);
      setIsProcessing(true);

      try {
        const res = await sendJarvisChat({
          message: text,
          history: historySnapshot,
          telemetry: telemetryRef.current,
          bridgeOnline: bridgeOnlineRef.current,
        });

        const parsed = parseJarvisResponse(res.reply);
        const assistantId = makeId('jrv');
        const initialStatuses: Record<number, ExecutionStatus> = {};
        parsed.actions.forEach((act, idx) => {
          initialStatuses[idx] = isDestructiveAction(act) ? 'pending_confirm' : 'sandbox';
        });

        const ts = nowStamp();
        const assistantMsg: ChatMessage = {
          id: assistantId,
          role: 'assistant',
          content: parsed.displayText,
          timestamp: ts,
          actions: parsed.actions.length > 0 ? parsed.actions : undefined,
          actionStatuses: parsed.actions.length > 0 ? initialStatuses : undefined,
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setCommandHistory((prev) => [
          ...prev,
          {
            id: assistantId,
            timestamp: ts,
            userRequest: text,
            jarvisResponse: parsed.displayText,
            actions: parsed.actions.map((act, idx) => ({
              action: act,
              status: initialStatuses[idx],
            })),
          },
        ]);
        setIsProcessing(false);
        speakReply(parsed.spokenText);

        for (let idx = 0; idx < parsed.actions.length; idx++) {
          const action = parsed.actions[idx];
          if (isDestructiveAction(action)) {
            soundEngine.playAlert();
            recordExecution(action, 'pending_confirm', 'Awaiting operator authorization.');
            setPendingConfirm({ action, messageId: assistantId, actionIndex: idx });
          } else {
            await dispatchBridgeAction(action, assistantId, idx);
          }
        }
      } catch (err: unknown) {
        const errText =
          err instanceof Error ? err.message : 'Unable to reach J.A.R.V.I.S. neural core.';
        const ts = nowStamp();
        setIsProcessing(false);
        soundEngine.playAlert();
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('err'),
            role: 'system',
            content: `Transmission error: ${errText}`,
            timestamp: ts,
            isError: true,
          },
        ]);
        setCommandHistory((prev) => [
          ...prev,
          {
            id: makeId('hist-err'),
            timestamp: ts,
            userRequest: text,
            jarvisResponse: `Transmission error: ${errText}`,
            actions: [],
            isError: true,
          },
        ]);
      }
    },
    [dispatchBridgeAction, recordExecution, speakReply]
  );

  // Ref for latest submitCommand inside SpeechRecognition callbacks
  const submitCommandRef = useRef(submitCommand);
  useEffect(() => {
    submitCommandRef.current = submitCommand;
  }, [submitCommand]);

  const stopListening = useCallback(() => {
    continuousActiveRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop race
      }
      recognitionRef.current = null;
    }
    soundEngine.detachMicrophoneAnalyser();
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  const startListening = useCallback(async () => {
    if (!isSpeechRecognitionSupported()) {
      soundEngine.playAlert();
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('sys'),
          role: 'system',
          content:
            'Web Speech Recognition is unavailable in this browser. Type your directive in the command console below, Sir.',
          timestamp: nowStamp(),
        },
      ]);
      return;
    }

    stopJarvisSpeech();
    setIsSpeaking(false);
    soundEngine.playListenStart();

    const recognition = createSpeechRecognition();
    if (!recognition) return;

    recognition.continuous = listeningMode === 'continuous';
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    continuousActiveRef.current = listeningMode === 'continuous';

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalText += transcript;
        } else {
          interim += transcript;
        }
      }
      setInterimTranscript(interim.trim());
      if (finalText.trim()) {
        setInterimTranscript('');
        if (!continuousActiveRef.current) {
          stopListening();
        }
        void submitCommandRef.current(finalText.trim());
      }
    };

    recognition.onerror = (evt) => {
      if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed') {
        soundEngine.playAlert();
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('sys'),
            role: 'system',
            content: 'Microphone access was denied. Enable mic permissions or enter commands via keyboard.',
            timestamp: nowStamp(),
          },
        ]);
      }
      stopListening();
    };

    recognition.onend = () => {
      if (continuousActiveRef.current) {
        try {
          recognition.start();
          return;
        } catch {
          // fall through to clean stop
        }
      }
      soundEngine.detachMicrophoneAnalyser();
      setIsListening(false);
      setInterimTranscript('');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      stopListening();
    }
  }, [listeningMode, stopListening]);

  const handleToggleListening = useCallback(() => {
    if (isListening) {
      soundEngine.playListenStop();
      stopListening();
    } else {
      void startListening();
    }
  }, [isListening, startListening, stopListening]);

  const handleReactorClick = useCallback(() => {
    if (isSpeaking) {
      stopJarvisSpeech();
      setIsSpeaking(false);
      soundEngine.playClick();
      return;
    }
    handleToggleListening();
  }, [handleToggleListening, isSpeaking]);

  const handleConfirmPendingAction = useCallback(async () => {
    if (!pendingConfirm) return;
    const item = pendingConfirm;
    setPendingConfirm(null);
    await dispatchBridgeAction(item.action, item.messageId, item.actionIndex);
  }, [dispatchBridgeAction, pendingConfirm]);

  const handleCancelPendingAction = useCallback(() => {
    if (!pendingConfirm) return;
    soundEngine.playClick();
    updateMessageActionStatus(pendingConfirm.messageId, pendingConfirm.actionIndex, 'cancelled');
    recordExecution(pendingConfirm.action, 'cancelled', 'Aborted by operator.');
    setPendingConfirm(null);
    setMessages((prev) => [
      ...prev,
      {
        id: makeId('sys'),
        role: 'assistant',
        content: 'Understood, Sir. Directive aborted and workstation state left untouched.',
        timestamp: nowStamp(),
      },
    ]);
  }, [pendingConfirm, recordExecution, updateMessageActionStatus]);

  const handleScanFrame = useCallback(
    async (imageBase64: string, mimeType: string, sourceLabel: string) => {
      setIsScanning(true);
      setVisionError(null);
      try {
        const res = await sendJarvisVision({
          imageBase64,
          mimeType,
          prompt: `Inspect this ${sourceLabel} capture and deliver a concise tactical visual report to Rik.`,
        });
        const ts = nowStamp();
        setLastAnalysis(res.analysis);
        setLastAnalysisTime(ts);
        soundEngine.playSuccess();
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('vis'),
            role: 'assistant',
            content: `[Optical Inspection · ${sourceLabel}]\n${res.analysis}`,
            timestamp: ts,
          },
        ]);
        setCommandHistory((prev) => [
          ...prev,
          {
            id: makeId('hist-vis'),
            timestamp: ts,
            userRequest: `Optical Scan (${sourceLabel})`,
            jarvisResponse: res.analysis,
            actions:
              sourceLabel.includes('Screenshot') || sourceLabel.includes('Capture')
                ? [
                    {
                      action: { cmd: 'take_screenshot', target: 'desktop' },
                      status: bridgeOnlineRef.current ? 'executed' : 'sandbox',
                    },
                  ]
                : [],
          },
        ]);
        speakReply(res.analysis);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Optical scan failed.';
        setVisionError(msg);
        soundEngine.playAlert();
      } finally {
        setIsScanning(false);
      }
    },
    [speakReply]
  );

  const createHudTelemetrySnapshot = useCallback((): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const t = telemetryRef.current;
    ctx.fillStyle = '#030712';
    ctx.fillRect(0, 0, 640, 360);
    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, 608, 328);

    ctx.fillStyle = '#00F0FF';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('J.A.R.V.I.S. WORKSTATION SNAPSHOT', 36, 58);

    ctx.fillStyle = '#E6F9FF';
    ctx.font = '16px monospace';
    ctx.fillText(`BRIDGE MODE : ${bridgeOnlineRef.current ? 'ONLINE (127.0.0.1:8000)' : 'SANDBOX MODE'}`, 36, 110);
    ctx.fillText(`CPU LOAD    : ${t.cpu}%`, 36, 150);
    ctx.fillText(`RAM ALLOC   : ${t.ram}%`, 36, 190);
    ctx.fillText(`BATTERY     : ${t.battery}% (${t.isCharging ? 'AC' : 'DC'})`, 36, 230);
    ctx.fillText(`DISK USAGE  : ${t.disk}%`, 36, 270);
    ctx.fillStyle = '#FF9500';
    ctx.fillText(`CAPTURED AT : ${nowStamp()}`, 36, 315);

    return canvas.toDataURL('image/jpeg', 0.85);
  }, []);

  const handleQuickAction = useCallback(
    async (actionType: 'vscode' | 'spotify' | 'diagnostics' | 'screenshot') => {
      soundEngine.playClick();

      if (actionType === 'vscode' || actionType === 'spotify') {
        const target = actionType === 'vscode' ? 'vscode' : 'spotify';
        const label = actionType === 'vscode' ? 'Visual Studio Code' : 'Spotify';
        const action: JarvisAction = { cmd: 'open_app', target };
        const msgId = makeId('ql');
        const ts = nowStamp();
        const replyText = `Certainly, Sir. Dispatching launch directive for ${label}.`;

        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            content: replyText,
            timestamp: ts,
            actions: [action],
            actionStatuses: { 0: 'sandbox' },
          },
        ]);
        setCommandHistory((prev) => [
          ...prev,
          {
            id: msgId,
            timestamp: ts,
            userRequest: `Quick Launch: Open ${label}`,
            jarvisResponse: replyText,
            actions: [{ action, status: 'sandbox' }],
          },
        ]);
        speakReply(replyText);
        await dispatchBridgeAction(action, msgId, 0);
        return;
      }

      if (actionType === 'diagnostics') {
        const action: JarvisAction = { cmd: 'system_info', target: 'diagnostics' };
        const diagResult = await executeBridgeAction(action);
        recordExecution(
          action,
          diagResult.sandbox ? 'sandbox' : diagResult.ok ? 'executed' : 'error',
          diagResult.message
        );
        await submitCommand(
          'Run a concise system diagnostics assessment on my current CPU, RAM, Battery, and Disk telemetry.'
        );
        return;
      }

      // SCREENSHOT & ANALYZE
      soundEngine.playScan();
      const action: JarvisAction = { cmd: 'take_screenshot', target: 'desktop' };
      let frameBase64 = bridgeOnlineRef.current ? await requestBridgeScreenshot() : null;
      let sourceLabel = 'Windows Desktop Screenshot';

      if (frameBase64) {
        if (!frameBase64.startsWith('data:image/')) {
          frameBase64 = `data:image/jpeg;base64,${frameBase64}`;
        }
        recordExecution(action, 'executed', 'Captured desktop screenshot from local bridge.');
      } else {
        frameBase64 = createHudTelemetrySnapshot();
        sourceLabel = 'HUD Telemetry Capture (Sandbox)';
        recordExecution(action, 'sandbox', 'Bridge offline; captured HUD telemetry frame.');
      }

      setExternalSnapshotPreview(frameBase64);
      await handleScanFrame(frameBase64, 'image/jpeg', sourceLabel);
    },
    [createHudTelemetrySnapshot, dispatchBridgeAction, handleScanFrame, recordExecution, speakReply, submitCommand]
  );

  const handleToggleSfx = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    soundEngine.setMuted(next);
    if (!next) {
      soundEngine.playClick();
    }
  };

  const handleToggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    soundEngine.playClick();
    if (!next) {
      stopJarvisSpeech();
      setIsSpeaking(false);
    }
  };

  const reactorState: ReactorState = isProcessing
    ? 'processing'
    : isListening
      ? 'listening'
      : isSpeaking
        ? 'speaking'
        : 'idle';

  const audioActiveLabel = isListening
    ? 'MIC ANALYSER'
    : isSpeaking
      ? 'VOICE SYNTH'
      : isProcessing
        ? 'NEURAL LINK'
        : 'READY';

  return (
    <div className="hud-radar-grid relative min-h-screen lg:h-screen lg:overflow-hidden flex flex-col text-[#E6F9FF]">
      {/* Subtle full-viewport scanline overlay */}
      <div className="hud-scanlines pointer-events-none fixed inset-0 z-10" aria-hidden="true" />

      {/* Top HUD Header */}
      <HudHeader
        bridgeOnline={bridgeOnline}
        sfxMuted={sfxMuted}
        voiceEnabled={voiceEnabled}
        historyOpen={historyOpen}
        historyCount={commandHistory.length}
        onToggleSfx={handleToggleSfx}
        onToggleVoice={handleToggleVoice}
        onToggleHistory={() => {
          soundEngine.playClick();
          setHistoryOpen((prev) => !prev);
        }}
      />

      {/* Main Tactical HUD Workspace */}
      <main
        className={`relative z-20 flex-1 min-h-0 p-3 sm:p-4 grid grid-cols-1 gap-3.5 ${
          historyOpen
            ? 'lg:grid-cols-[280px_minmax(0,1fr)_295px] xl:grid-cols-[272px_minmax(0,1fr)_292px_304px]'
            : 'lg:grid-cols-[310px_minmax(0,1fr)_330px]'
        }`}
      >
        {/* Left Panel: Live PC Telemetry & Quick-Launch */}
        <div className="min-h-0 order-2 lg:order-1">
          <TelemetryPanel
            telemetry={telemetry}
            cpuHistory={cpuHistory}
            bridgeOnline={bridgeOnline}
            executionLog={executionLog}
            isBusy={isProcessing || isScanning}
            onQuickAction={handleQuickAction}
          />
        </div>

        {/* Centerpiece: SVG Audio-Reactive Arc Reactor + Comms Console */}
        <div className="flex flex-col gap-3 min-h-0 order-1 lg:order-2">
          <ArcReactor
            state={reactorState}
            onReactorClick={handleReactorClick}
            audioActiveLabel={audioActiveLabel}
          />

          <CommsConsole
            messages={messages}
            inputValue={inputValue}
            onInputChange={setInputValue}
            onSubmitCommand={submitCommand}
            isProcessing={isProcessing}
            isListening={isListening}
            listeningMode={listeningMode}
            onListeningModeChange={(mode) => {
              soundEngine.playClick();
              setListeningMode(mode);
            }}
            onToggleListening={handleToggleListening}
            speechSupported={speechSupported}
            interimTranscript={interimTranscript}
          />
        </div>

        {/* Right Panel: Visual Sensor & Optical Analysis */}
        <div className="min-h-0 order-3">
          <VisualSensorPanel
            isScanning={isScanning}
            lastAnalysis={lastAnalysis}
            lastAnalysisTime={lastAnalysisTime}
            visionError={visionError}
            onScanFrame={handleScanFrame}
            externalSnapshotPreview={externalSnapshotPreview}
          />
        </div>

        {/* Command History Sidebar */}
        {historyOpen && (
          <div className="min-h-0 order-4">
            <CommandHistorySidebar
              entries={commandHistory}
              onClearHistory={() => {
                soundEngine.playClick();
                setCommandHistory([]);
              }}
            />
          </div>
        )}
      </main>

      {/* Safety Confirmation Dialog for Destructive PC Bridge Commands */}
      <SafetyConfirmModal
        pendingAction={pendingConfirm?.action ?? null}
        onConfirm={handleConfirmPendingAction}
        onCancel={handleCancelPendingAction}
      />
    </div>
  );
}
