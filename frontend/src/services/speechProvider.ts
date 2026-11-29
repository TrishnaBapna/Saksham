import { SpeechService } from './speechService.js';

export type VisemeShape = 'neutral' | 'aa' | 'ee' | 'ih' | 'oh' | 'oo';

export interface SpeechSpeakOptions {
  language?: string;
  rate?: number;
  pitch?: number;
  onStart?: () => void;
  onViseme?: (viseme: VisemeShape) => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}

export interface SpeechProvider {
  readonly id: 'web-speech' | 'kokoro-onnx';
  readonly name: string;
  isAvailable(): boolean;
  supportsLanguage(lang: string): boolean;
  speak(text: string, options?: SpeechSpeakOptions): boolean;
  stop(): void;
}

export function wordToViseme(word: string): VisemeShape {
  const w = (word || '').toLowerCase();
  if (!w) return 'neutral';
  for (const ch of w) {
    if (/[aāआअा]/.test(ch)) return 'aa';
    if (/[eyएऐईइेै]/.test(ch)) return 'ee';
    if (/[iिी]/.test(ch)) return 'ih';
    if (/[oओऔोौ]/.test(ch)) return 'oh';
    if (/[uwउऊुू]/.test(ch)) return 'oo';
  }
  return 'neutral';
}

export class WebSpeechProvider implements SpeechProvider {
  public readonly id = 'web-speech' as const;
  public readonly name = 'Web Speech API';
  private activeGeneration = 0;

  public isAvailable(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  public supportsLanguage(lang: string): boolean {
    return Boolean(SpeechService.getBCP47(lang || 'en'));
  }

  public speak(text: string, options: SpeechSpeakOptions = {}): boolean {
    if (!this.isAvailable()) {
      options.onError?.('speech_synthesis_unavailable');
      return false;
    }

    const gen = ++this.activeGeneration;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = SpeechService.getBCP47(options.language || 'en');
      utterance.rate = options.rate ?? 0.9;
      utterance.pitch = options.pitch ?? 1.05;

      const voice = SpeechService.findBestVoice(options.language || 'en');
      if (voice) {
        utterance.voice = voice;
      }

      utterance.onstart = () => {
        if (gen !== this.activeGeneration) return;
        options.onStart?.();
      };

      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        if (gen !== this.activeGeneration) return;
        if (event.name === 'word' && typeof event.charIndex === 'number') {
          const slice = text.slice(event.charIndex, event.charIndex + (event.charLength || 6));
          options.onViseme?.(wordToViseme(slice));
        }
      };

      utterance.onend = () => {
        if (gen !== this.activeGeneration) return;
        options.onViseme?.('neutral');
        options.onEnd?.();
      };

      utterance.onerror = () => {
        if (gen !== this.activeGeneration) return;
        options.onViseme?.('neutral');
        options.onError?.('speech_synthesis_error');
      };

      options.onStart?.();
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      if (gen === this.activeGeneration) {
        options.onViseme?.('neutral');
        options.onError?.('speech_synthesis_exception');
      }
      return false;
    }
  }

  public stop(): void {
    this.activeGeneration++;
    if (this.isAvailable()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors in restricted environments
      }
    }
  }
}

/**
 * Evaluated Kokoro-82M ONNX TTS Adapter.
 *
 * Technical evaluation for Saksham NeuroCare:
 * - Model size: ~86 MB (q8) to ~326 MB (fp32) ONNX weights + WASM/WebGPU runtime.
 * - Device impact: High RAM (300-600+ MB) and slow cold downloads on low-end mobile devices.
 * - Language gap: Lacks coverage for 21 of Saksham's 23 supported Indian languages.
 *
 * Therefore Kokoro is kept disabled by default (`isAvailable() === false`) and
 * `getActiveSpeechProvider()` falls back cleanly to `WebSpeechProvider`.
 */
export class KokoroSpeechProvider implements SpeechProvider {
  public readonly id = 'kokoro-onnx' as const;
  public readonly name = 'Kokoro-82M (Disabled — Model Not Bundled)';
  private static readonly SUPPORTED_LANGS = new Set(['en', 'hi']);

  public isAvailable(): boolean {
    return false;
  }

  public supportsLanguage(lang: string): boolean {
    const short = (lang || 'en').toLowerCase().split('-')[0];
    return KokoroSpeechProvider.SUPPORTED_LANGS.has(short);
  }

  public speak(_text: string, options: SpeechSpeakOptions = {}): boolean {
    options.onError?.('kokoro_not_bundled');
    return false;
  }

  public stop(): void {
    // No-op when not bundled
  }
}

export const webSpeechProvider = new WebSpeechProvider();
export const kokoroSpeechProvider = new KokoroSpeechProvider();

export function getActiveSpeechProvider(preferred?: 'web-speech' | 'kokoro-onnx'): SpeechProvider {
  if (preferred === 'kokoro-onnx' && kokoroSpeechProvider.isAvailable()) {
    return kokoroSpeechProvider;
  }
  return webSpeechProvider;
}
