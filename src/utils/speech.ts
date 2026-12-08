import { soundEngine } from './soundEngine';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function createSpeechRecognition(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;
  return new Ctor();
}

const PREFERRED_UK_MALE_VOICES = [
  'google uk english male',
  'microsoft ryan',
  'microsoft george',
  'daniel',
  'arthur',
  'oliver',
  'alfie',
  'british',
];

export function selectJarvisVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const lower = (s: string) => s.toLowerCase();

  for (const preferred of PREFERRED_UK_MALE_VOICES) {
    const match = voices.find(
      (v) => lower(v.lang).startsWith('en-gb') && lower(v.name).includes(preferred)
    );
    if (match) return match;
  }

  const anyUkVoice = voices.find((v) => lower(v.lang).startsWith('en-gb'));
  if (anyUkVoice) return anyUkVoice;

  const anyEnglish = voices.find((v) => lower(v.lang).startsWith('en'));
  return anyEnglish || voices[0];
}

export function speakAsJarvis(
  text: string,
  options: {
    enabled: boolean;
    onStart?: () => void;
    onEnd?: () => void;
  }
): void {
  if (!options.enabled || !text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onEnd?.();
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const selectedVoice = selectJarvisVoice(voices);
    if (selectedVoice) {
      utterance.voice = selectedVoice;
      utterance.lang = selectedVoice.lang;
    } else {
      utterance.lang = 'en-GB';
    }
    utterance.rate = 1.03;
    utterance.pitch = 0.92;
    utterance.volume = 1;

    utterance.onstart = () => {
      soundEngine.pulseSpeechBoundary(0.8);
      options.onStart?.();
    };
    utterance.onboundary = () => {
      soundEngine.pulseSpeechBoundary(0.65 + Math.random() * 0.3);
    };
    utterance.onend = () => {
      options.onEnd?.();
    };
    utterance.onerror = () => {
      options.onEnd?.();
    };

    window.speechSynthesis.speak(utterance);
  } catch {
    options.onEnd?.();
  }
}

export function stopJarvisSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
