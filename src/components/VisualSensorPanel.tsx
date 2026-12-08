import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Eye, ScanLine, Upload } from 'lucide-react';
import { HudBrackets } from './HudBrackets';
import { soundEngine } from '../utils/soundEngine';

interface VisualSensorPanelProps {
  isScanning: boolean;
  lastAnalysis: string | null;
  lastAnalysisTime: string | null;
  visionError: string | null;
  onScanFrame: (imageBase64: string, mimeType: string, sourceLabel: string) => Promise<void>;
  externalSnapshotPreview: string | null;
}

export function VisualSensorPanel({
  isScanning,
  lastAnalysis,
  lastAnalysisTime,
  visionError,
  onScanFrame,
  externalSnapshotPreview,
}: VisualSensorPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadedPreview, setUploadedPreview] = useState<{ dataUrl: string; mimeType: string } | null>(
    null
  );

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const toggleCamera = async () => {
    soundEngine.playClick();
    if (cameraActive) {
      stopCamera();
      return;
    }

    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable in this browser environment. Load an image frame below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setUploadedPreview(null);
      window.requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Optical feed denied or no webcam detected. Load a still frame to inspect.');
      setCameraActive(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    soundEngine.playClick();
    stopCamera();
    setCameraError(null);

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedPreview({
          dataUrl: reader.result,
          mimeType: file.type || 'image/jpeg',
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const generateDiagnosticTestFrame = (): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#030712';
    ctx.fillRect(0, 0, 640, 360);

    // Tactical grid
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.16)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 640; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 360);
      ctx.stroke();
    }
    for (let y = 0; y < 360; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(640, y);
      ctx.stroke();
    }

    // Center reticle
    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(320, 180, 74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#E6F9FF';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('J.A.R.V.I.S. OPTICAL CALIBRATION PATTERN', 320, 174);
    ctx.fillStyle = '#00F0FF';
    ctx.font = '14px monospace';
    ctx.fillText(`TIMESTAMP ${new Date().toISOString().slice(11, 19)} UTC`, 320, 202);

    return canvas.toDataURL('image/jpeg', 0.85);
  };

  const handleScanAnalyze = async () => {
    soundEngine.playScan();

    // 1. Live webcam frame
    if (cameraActive && videoRef.current && videoRef.current.videoWidth > 0) {
      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        await onScanFrame(dataUrl, 'image/jpeg', 'Live Webcam Visor');
        return;
      }
    }

    // 2. Uploaded static image frame
    if (uploadedPreview) {
      await onScanFrame(uploadedPreview.dataUrl, uploadedPreview.mimeType, 'Loaded Optical Frame');
      return;
    }

    // 3. External desktop screenshot preview
    if (externalSnapshotPreview) {
      await onScanFrame(externalSnapshotPreview, 'image/jpeg', 'Desktop Capture');
      return;
    }

    // 4. Fallback optical calibration capture so button always works end-to-end without hardware camera
    const testFrame = generateDiagnosticTestFrame();
    setUploadedPreview({ dataUrl: testFrame, mimeType: 'image/jpeg' });
    await onScanFrame(testFrame, 'image/jpeg', 'Optical Calibration Frame');
  };

  const activeStaticPreview = uploadedPreview?.dataUrl || externalSnapshotPreview;
  const visorStatus = cameraActive
    ? 'OPTICS LIVE'
    : activeStaticPreview
      ? 'FRAME LOCKED'
      : 'STANDBY';

  return (
    <aside
      aria-label="Visual Sensor and Optical Analysis"
      className="hud-panel relative flex flex-col justify-between p-4 gap-3.5 h-full min-h-0"
    >
      <HudBrackets tone="cyan" size="sm" />

      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-[#00F0FF]/20 pb-2.5">
          <div className="flex items-center gap-2">
            <Eye className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
            <h2 className="font-display text-xs font-semibold tracking-[0.18em] text-[#00F0FF]">
              VISUAL SENSOR
            </h2>
          </div>
          <span
            className={`text-[11px] font-mono tracking-wider ${
              cameraActive ? 'text-[#00F0FF]' : 'text-slate-400'
            }`}
          >
            {visorStatus}
          </span>
        </div>

        {/* Visor Viewport */}
        <div className="relative aspect-[4/3] w-full bg-[#040B18] border border-[#00F0FF]/30 overflow-hidden">
          {cameraActive ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          ) : activeStaticPreview ? (
            <img
              src={activeStaticPreview}
              alt="Loaded optical sensor frame"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-center px-4 gap-2">
              <ScanLine className="w-8 h-8 text-[#00F0FF]/45" aria-hidden="true" />
              <p className="text-xs text-slate-300 font-mono">OPTICAL VISOR STANDBY</p>
              <p className="text-[11px] text-slate-500 max-w-[230px]">
                Activate webcam or load a frame for Gemini optical inspection.
              </p>
            </div>
          )}

          {/* Targeting Reticle Overlay */}
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {/* Corner ticks */}
            <span className="absolute top-2 left-2 w-4 h-4 border-t border-l border-[#00F0FF]/80" />
            <span className="absolute top-2 right-2 w-4 h-4 border-t border-r border-[#00F0FF]/80" />
            <span className="absolute bottom-2 left-2 w-4 h-4 border-b border-l border-[#00F0FF]/80" />
            <span className="absolute bottom-2 right-2 w-4 h-4 border-b border-r border-[#00F0FF]/80" />

            {/* Center crosshair only when optical frame or webcam is active */}
            {(cameraActive || activeStaticPreview) && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-10 h-10 rounded-full border border-[#00F0FF]/45 flex items-center justify-center">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#00F0FF]/75" />
                </div>
              </div>
            )}

            {/* Active scan sweep bar */}
            {isScanning && (
              <div className="hud-optical-sweep absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-transparent via-[#00F0FF]/35 to-transparent border-b border-[#00F0FF]" />
            )}

            {/* Visor metadata overlay */}
            <div className="absolute bottom-1.5 left-3 right-3 flex items-center justify-between text-[10px] font-mono text-[#00F0FF]/80 bg-[#030712]/65 px-2 py-0.5">
              <span>MARK VII OPTICS</span>
              <span>{isScanning ? 'ANALYZING...' : 'READY'}</span>
            </div>
          </div>
        </div>

        {cameraError && (
          <p className="text-[11px] text-[#FF9500] leading-snug" role="status">
            {cameraError}
          </p>
        )}

        {/* Visor Controls */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={toggleCamera}
            aria-pressed={cameraActive}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-mono border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
              cameraActive
                ? 'bg-[#00F0FF]/18 border-[#00F0FF] text-[#00F0FF]'
                : 'bg-[#061428]/90 border-[#00F0FF]/30 text-slate-200 hover:border-[#00F0FF]'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="w-3.5 h-3.5" aria-hidden="true" />
                DISABLE CAM
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                ACTIVATE CAM
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-mono bg-[#061428]/90 border border-[#00F0FF]/30 text-slate-200 hover:border-[#00F0FF] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00F0FF]"
          >
            <Upload className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
            LOAD FRAME
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileUpload}
            className="hidden"
            aria-label="Upload image frame for optical inspection"
          />
        </div>

        {/* Primary Optical Scan CTA */}
        <button
          type="button"
          disabled={isScanning}
          onClick={handleScanAnalyze}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-display font-semibold tracking-[0.16em] bg-[#00F0FF]/18 text-[#00F0FF] border border-[#00F0FF] hover:bg-[#00F0FF]/28 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00F0FF]"
        >
          <ScanLine className="w-4 h-4" aria-hidden="true" />
          {isScanning ? 'SCANNING OPTICS...' : 'SCAN & ANALYZE'}
        </button>
      </div>

      {/* Optical Assessment Readout */}
      <div className="border-t border-[#00F0FF]/18 pt-3 flex-1 min-h-[150px] flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-display text-[11px] font-semibold tracking-[0.18em] text-slate-300">
            OPTICAL REPORT
          </h3>
          {lastAnalysisTime && (
            <span className="text-[10px] text-slate-400 tabular-nums">{lastAnalysisTime}</span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto hud-scroll pr-1 text-xs leading-relaxed">
          {visionError ? (
            <p className="text-[#FF9500]" role="alert">
              {visionError}
            </p>
          ) : lastAnalysis ? (
            <p className="text-slate-200 whitespace-pre-line">{lastAnalysis}</p>
          ) : (
            <p className="text-slate-500">
              No optical scan recorded yet. Engage the visor or press SCAN &amp; ANALYZE to inspect a frame.
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
