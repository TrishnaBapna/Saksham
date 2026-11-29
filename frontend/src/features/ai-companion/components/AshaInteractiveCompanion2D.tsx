import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Sparkles,
  Volume2,
  VolumeX,
  Play,
  RotateCcw,
  Smile,
  Activity,
  MessageCircle,
  Heart,
} from 'lucide-react';
import type { AshaExpression } from '../types/character.types.js';
import { resolveCanvasRigState } from '../config/characterExpressions.js';
import {
  getActiveSpeechProvider,
  VisemeShape,
} from '../../../services/speechProvider.js';

export type AshaFaceInteractionState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'happy'
  | 'reassuring'
  | 'interrupted'
  | 'error';

export interface AshaSanctuaryStatusLabels {
  badgeName?: string;
  speaking?: string;
  idle?: string;
  tapTitle?: string;
  ariaLabel?: string;
}

export interface AshaInteractiveCompanion2DProps {
  className?: string;
  initialExpression?: number;
  initialGesture?: string;
  showControls?: boolean;
  mode?: 'standalone' | 'sanctuary' | 'compact';
  externalExpression?: AshaExpression | string | number;
  externalGesture?: string;
  interactionState?: AshaFaceInteractionState;
  speechText?: string;
  isSpeaking?: boolean;
  language?: string;
  speakAudio?: boolean;
  sanctuaryStatusLabels?: AshaSanctuaryStatusLabels;
  onTap?: () => void;
  reducedMotion?: boolean;
  highContrast?: boolean;
}

const EXPRESSIONS = [
  { id: 0, file: '01_neutral.png', label: '01. Neutral (Calm Presence)' },
  { id: 1, file: '02_happy.png', label: '02. Happy (Warm Smile)' },
  { id: 2, file: '03_thinking.png', label: '03. Thinking (Gentle Focus)' },
  { id: 3, file: '04_surprised.png', label: '04. Attentive (Listening)' },
  { id: 4, file: '05_reassuring.png', label: '05. Reassuring (Gentle Support)' },
  { id: 5, file: '06_encouraging.png', label: '06. Encouraging (Warm Pride)' },
  { id: 6, file: '07_confused.png', label: '07. Clarifying (Soft Tilt)' },
  { id: 7, file: '08_comforting.png', label: '08. Comforting (Empathy Care)' },
  { id: 8, file: '09_celebrating.png', label: '09. Celebrating (Joyful)' },
  { id: 9, file: '10_explaining.png', label: '10. Explaining (Routine Guide)' },
  { id: 10, file: '11_listening.png', label: '11. Listening (Attentive)' },
  { id: 11, file: '12_concerned.png', label: '12. Concerned (Gentle Care)' },
  { id: 12, file: '13_clarifying.png', label: '13. Clarifying (Follow-Up)' },
  { id: 13, file: '14_guiding.png', label: '14. Guiding (Step-by-Step)' },
  { id: 14, file: '15_reminder.png', label: '15. Reminder (Scheduled Nudge)' },
];

const PHRASE_PRESETS: Array<{
  label: string;
  text: string;
  expression: number;
  state: AshaFaceInteractionState;
}> = [
  {
    label: 'Warm Greeting',
    text: 'Namaste! I am Asha, your personal neuro-care companion in Saksham. I am right here with you today.',
    expression: 1,
    state: 'happy',
  },
  {
    label: 'Medication Routine',
    text: 'It is time for your afternoon routine. Let us take your tablets together with a tall glass of fresh water.',
    expression: 9,
    state: 'speaking',
  },
  {
    label: 'Gentle Reassurance',
    text: 'Take a slow, deep breath in with me. Hold gently, and exhale. You are in a safe, peaceful space.',
    expression: 7,
    state: 'reassuring',
  },
  {
    label: 'Mind Game Cheer',
    text: 'Shabash! You solved all three pattern challenges today! Your focus and memory are shining brightly.',
    expression: 8,
    state: 'happy',
  },
];

function deriveFaceState(
  explicitState: AshaFaceInteractionState | undefined,
  exprIndex: number,
  speaking: boolean,
  speechError: boolean,
  interrupted: boolean
): AshaFaceInteractionState {
  if (speechError) return 'error';
  if (interrupted) return 'interrupted';
  if (speaking) return 'speaking';
  if (explicitState) return explicitState;
  if (exprIndex === 1 || exprIndex === 5 || exprIndex === 8) return 'happy';
  if (exprIndex === 2 || exprIndex === 6 || exprIndex === 12) return 'thinking';
  if (exprIndex === 3 || exprIndex === 10) return 'listening';
  if (exprIndex === 4 || exprIndex === 7 || exprIndex === 11) return 'reassuring';
  return 'idle';
}

function drawAshaFace(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: {
    time: number;
    faceState: AshaFaceInteractionState;
    viseme: VisemeShape;
    isBlinking: boolean;
    gazeX: number;
    gazeY: number;
    reducedMotion: boolean;
    highContrast: boolean;
  }
) {
  const { time, faceState, viseme, isBlinking, gazeX, gazeY, reducedMotion, highContrast } = opts;
  const cx = width / 2;
  const breathY = reducedMotion ? 0 : Math.sin(time * 0.04) * 3.5;
  const cy = height / 2 + 6 + breathY;

  ctx.clearRect(0, 0, width, height);

  // 1. Calm State Aura Halo
  const auraColorMap: Record<AshaFaceInteractionState, string> = {
    idle: 'rgba(139, 92, 246, 0.16)',
    listening: 'rgba(16, 185, 129, 0.22)',
    thinking: 'rgba(245, 158, 11, 0.18)',
    speaking: 'rgba(124, 58, 237, 0.24)',
    happy: 'rgba(236, 72, 153, 0.20)',
    reassuring: 'rgba(20, 184, 166, 0.20)',
    interrupted: 'rgba(148, 163, 184, 0.18)',
    error: 'rgba(244, 63, 94, 0.18)',
  };
  const pulse = reducedMotion ? 0 : Math.sin(time * 0.05) * 6;
  ctx.save();
  ctx.fillStyle = highContrast ? 'rgba(251, 191, 36, 0.22)' : auraColorMap[faceState];
  ctx.beginPath();
  ctx.arc(cx, cy, 148 + pulse, 0, Math.PI * 2);
  ctx.fill();

  // 2. Soft Back Hair Frame (Face-only silhouette, no body/clothes)
  ctx.fillStyle = '#2E1A47';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 10, 118, 128, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Warm Friendly Face Base
  ctx.fillStyle = '#FED7BF';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 6, 102, 114, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft Forehead Hair Parting
  ctx.fillStyle = '#2E1A47';
  ctx.beginPath();
  ctx.arc(cx - 28, cy - 82, 58, Math.PI * 0.95, Math.PI * 1.92);
  ctx.arc(cx + 28, cy - 82, 58, Math.PI * 1.08, Math.PI * 2.05);
  ctx.fill();

  // 4. Warm Rosy Cheeks
  const cheekAlpha = faceState === 'happy' || faceState === 'reassuring' ? 0.34 : 0.2;
  ctx.fillStyle = `rgba(244, 114, 182, ${cheekAlpha})`;
  ctx.beginPath();
  ctx.ellipse(cx - 56, cy + 26, 20, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 56, cy + 26, 20, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // 5. Expressive Eyebrows
  const browY = cy - 32;
  const browLift =
    faceState === 'listening' ? -5 : faceState === 'happy' ? -4 : faceState === 'thinking' ? -3 : 0;
  const browTilt = faceState === 'reassuring' || faceState === 'error' ? 4 : 0;

  ctx.strokeStyle = '#321922';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';

  // Left eyebrow
  ctx.beginPath();
  ctx.moveTo(cx - 56, browY + browLift + browTilt);
  ctx.quadraticCurveTo(cx - 38, browY - 7 + browLift, cx - 20, browY + browLift - browTilt * 0.5);
  ctx.stroke();

  // Right eyebrow
  ctx.beginPath();
  ctx.moveTo(cx + 20, browY + browLift - browTilt * 0.5);
  ctx.quadraticCurveTo(cx + 38, browY - 7 + browLift, cx + 56, browY + browLift + browTilt);
  ctx.stroke();

  // 6. Expressive Eyes (with natural blinking & subtle gaze)
  const leftEyeX = cx - 38;
  const rightEyeX = cx + 38;
  const eyeY = cy - 6;
  const pupilDx = faceState === 'thinking' ? 3 : Math.max(-4, Math.min(4, gazeX * 0.4));
  const pupilDy = faceState === 'thinking' ? -3 : Math.max(-3, Math.min(3, gazeY * 0.4));

  if (isBlinking) {
    ctx.strokeStyle = '#321922';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(leftEyeX, eyeY + 2, 14, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rightEyeX, eyeY + 2, 14, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  } else {
    // Eye whites
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(leftEyeX, eyeY, 16, 17, 0, 0, Math.PI * 2);
    ctx.ellipse(rightEyeX, eyeY, 16, 17, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm dark irises & pupils
    ctx.fillStyle = '#2B1B3D';
    ctx.beginPath();
    ctx.arc(leftEyeX + pupilDx, eyeY + pupilDy, 9.5, 0, Math.PI * 2);
    ctx.arc(rightEyeX + pupilDx, eyeY + pupilDy, 9.5, 0, Math.PI * 2);
    ctx.fill();

    // Gentle eye catchlights
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(leftEyeX + pupilDx - 3, eyeY + pupilDy - 3, 3, 0, Math.PI * 2);
    ctx.arc(rightEyeX + pupilDx - 3, eyeY + pupilDy - 3, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Gentle Nose Hint
  ctx.strokeStyle = '#D99B7E';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy + 20, 6, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // 8. Animated Lip-Sync Mouth / Calm Smile
  const mouthY = cy + 54;
  ctx.strokeStyle = '#9D3C4E';
  ctx.fillStyle = '#7F1D3A';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';

  if (viseme === 'aa') {
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 2, 18, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (viseme === 'oh') {
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 2, 13, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (viseme === 'oo') {
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 2, 9, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (viseme === 'ee' || viseme === 'ih') {
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 1, 22, viseme === 'ee' ? 7 : 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Neutral / Gentle Smile
    const smileCurve =
      faceState === 'happy'
        ? 18
        : faceState === 'reassuring' || faceState === 'idle' || faceState === 'listening'
          ? 12
          : faceState === 'error' || faceState === 'interrupted'
            ? 4
            : 8;
    ctx.beginPath();
    ctx.moveTo(cx - 24, mouthY - 2);
    ctx.quadraticCurveTo(cx, mouthY + smileCurve, cx + 24, mouthY - 2);
    ctx.stroke();
  }

  // Warm Bindi dot (subtle cultural identity)
  ctx.fillStyle = '#BE123C';
  ctx.beginPath();
  ctx.arc(cx, cy - 30, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export const AshaInteractiveCompanion2D: React.FC<AshaInteractiveCompanion2DProps> = ({
  className = '',
  initialExpression = 0,
  showControls = true,
  mode = 'standalone',
  externalExpression,
  interactionState: propInteractionState,
  speechText,
  isSpeaking: propIsSpeaking,
  language = 'en',
  speakAudio = true,
  sanctuaryStatusLabels,
  onTap,
  reducedMotion = false,
  highContrast = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speechProvider = getActiveSpeechProvider();

  // Face-only companion state
  const [currentExpression, setCurrentExpression] = useState<number>(initialExpression);
  const [currentViseme, setCurrentViseme] = useState<VisemeShape>('neutral');
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [manualState, setManualState] = useState<AshaFaceInteractionState | undefined>(undefined);
  const [speechError, setSpeechError] = useState<boolean>(false);
  const [interrupted, setInterrupted] = useState<boolean>(false);
  const [fps, setFps] = useState<number>(60);
  const [selectedPhraseIndex, setSelectedPhraseIndex] = useState<number>(0);
  const [canvasUnavailable, setCanvasUnavailable] = useState<boolean>(false);

  // Animation & timer trackers
  const animTimeRef = useRef<number>(0);
  const blinkTimerRef = useRef<number>(0);
  const isBlinkingRef = useRef<boolean>(false);
  const nextBlinkTimeRef = useRef<number>(180);
  const gazeRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const speechIntervalRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const boundaryReceivedRef = useRef<boolean>(false);
  const fpsHistoryRef = useRef<number[]>([]);
  const lastTimeRef = useRef<number>(performance.now());

  const activeFaceState = deriveFaceState(
    propInteractionState ?? manualState,
    currentExpression,
    isSpeaking,
    speechError,
    interrupted
  );

  const stateRef = useRef({
    faceState: activeFaceState,
    currentViseme,
    reducedMotion,
    highContrast,
  });

  useEffect(() => {
    stateRef.current = {
      faceState: activeFaceState,
      currentViseme,
      reducedMotion,
      highContrast,
    };
  }, [activeFaceState, currentViseme, reducedMotion, highContrast]);

  // Main 2D Face Canvas Render Loop
  useEffect(() => {
    if (canvasUnavailable) return;
    let animId = 0;
    let isCancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      setCanvasUnavailable(true);
      return;
    }
    if (!ctx) {
      setCanvasUnavailable(true);
      return;
    }

    const render = (now: number) => {
      if (isCancelled) return;
      try {
        animTimeRef.current++;
        const time = animTimeRef.current;

        const delta = now - lastTimeRef.current;
        lastTimeRef.current = now;
        if (delta > 0) {
          const curFps = 1000 / delta;
          fpsHistoryRef.current.push(curFps);
          if (fpsHistoryRef.current.length > 45) fpsHistoryRef.current.shift();
          if (time % 30 === 0 && fpsHistoryRef.current.length > 0 && !isCancelled) {
            const avg = Math.round(
              fpsHistoryRef.current.reduce((a, b) => a + b, 0) / fpsHistoryRef.current.length
            );
            setFps(avg);
          }
        }

        const {
          faceState,
          currentViseme: vis,
          reducedMotion: propReduced,
          highContrast: hiContrast,
        } = stateRef.current;

        const prefersReducedMotion =
          propReduced ||
          (typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches);

        if (time > nextBlinkTimeRef.current) {
          isBlinkingRef.current = true;
          blinkTimerRef.current = 0;
          nextBlinkTimeRef.current = time + 200 + Math.random() * 140;
        }
        if (isBlinkingRef.current) {
          blinkTimerRef.current++;
          if (blinkTimerRef.current > 10) {
            isBlinkingRef.current = false;
          }
        }

        drawAshaFace(ctx, canvas.width, canvas.height, {
          time,
          faceState,
          viseme: vis,
          isBlinking: isBlinkingRef.current,
          gazeX: gazeRef.current.x,
          gazeY: gazeRef.current.y,
          reducedMotion: prefersReducedMotion,
          highContrast: hiContrast,
        });

        if (!isCancelled) {
          animId = requestAnimationFrame(render);
        }
      } catch {
        if (!isCancelled) {
          setCanvasUnavailable(true);
        }
      }
    };

    animId = requestAnimationFrame(render);
    return () => {
      isCancelled = true;
      cancelAnimationFrame(animId);
    };
  }, [mode, canvasUnavailable]);

  const clearSpeechTimers = useCallback(() => {
    if (speechIntervalRef.current) {
      clearInterval(speechIntervalRef.current);
      speechIntervalRef.current = null;
    }
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    boundaryReceivedRef.current = false;
  }, []);

  const stopSpeaking = useCallback(
    (markInterrupted = false) => {
      if (speakAudio) {
        speechProvider.stop();
      }
      clearSpeechTimers();
      setIsSpeaking(false);
      setCurrentViseme('neutral');
      if (markInterrupted) {
        setInterrupted(true);
      }
    },
    [clearSpeechTimers, speakAudio, speechProvider]
  );

  // Speech Synthesis + Lip-Sync via SpeechProvider abstraction
  const speakText = useCallback(
    (text: string, exprIndex?: number, targetState?: AshaFaceInteractionState) => {
      if (typeof window === 'undefined') return;

      speechProvider.stop();
      clearSpeechTimers();
      setSpeechError(false);
      setInterrupted(false);
      setIsSpeaking(true);
      if (typeof exprIndex === 'number') setCurrentExpression(exprIndex);
      if (targetState) setManualState(targetState);
      setCurrentViseme('neutral');

      const conversationalVisemes: VisemeShape[] = ['aa', 'ee', 'ih', 'oh', 'oo', 'neutral'];
      let visemeIdx = 0;

      const finishSpeech = (errored = false) => {
        clearSpeechTimers();
        setIsSpeaking(false);
        setCurrentViseme('neutral');
        if (errored) setSpeechError(true);
      };

      if (speechProvider.isAvailable()) {
        // Cadence fallback only if browser engine does not emit onboundary word events
        fallbackTimerRef.current = setTimeout(() => {
          if (!boundaryReceivedRef.current) {
            speechIntervalRef.current = setInterval(() => {
              visemeIdx = (visemeIdx + 1) % conversationalVisemes.length;
              setCurrentViseme(conversationalVisemes[visemeIdx]);
            }, 140) as unknown as number;
          }
        }, 250) as unknown as number;

        speechProvider.speak(text, {
          language,
          rate: 0.92,
          pitch: 1.05,
          onViseme: (vis) => {
            boundaryReceivedRef.current = true;
            if (speechIntervalRef.current) {
              clearInterval(speechIntervalRef.current);
              speechIntervalRef.current = null;
            }
            if (fallbackTimerRef.current) {
              clearTimeout(fallbackTimerRef.current);
              fallbackTimerRef.current = null;
            }
            setCurrentViseme(vis);
          },
          onEnd: () => finishSpeech(false),
          onError: () => finishSpeech(true),
        });
      } else {
        // Unavailable SpeechSynthesis: calm timed lip-sync + honest unavailable status
        setSpeechError(true);
        speechIntervalRef.current = setInterval(() => {
          visemeIdx = (visemeIdx + 1) % conversationalVisemes.length;
          setCurrentViseme(conversationalVisemes[visemeIdx]);
        }, 140) as unknown as number;
        const duration = Math.max(1800, text.split(' ').length * 280);
        fallbackTimerRef.current = setTimeout(() => finishSpeech(false), duration) as unknown as number;
      }
    },
    [clearSpeechTimers, language, speechProvider]
  );

  useEffect(() => {
    return () => {
      if (speakAudio) {
        speechProvider.stop();
      }
      clearSpeechTimers();
    };
  }, [clearSpeechTimers, speakAudio, speechProvider]);

  useEffect(() => {
    if (externalExpression !== undefined && externalExpression !== null) {
      const { expressionIndex } = resolveCanvasRigState(externalExpression);
      setCurrentExpression(expressionIndex);
    }
  }, [externalExpression]);

  useEffect(() => {
    if (propIsSpeaking === undefined) return;
    setIsSpeaking(propIsSpeaking);
    if (!propIsSpeaking) {
      clearSpeechTimers();
      setCurrentViseme('neutral');
      return;
    }

    if (!speakAudio && !speechIntervalRef.current) {
      const conversationalVisemes: VisemeShape[] = ['aa', 'ee', 'ih', 'oh', 'oo', 'neutral'];
      let idx = 0;
      speechIntervalRef.current = setInterval(() => {
        idx = (idx + 1) % conversationalVisemes.length;
        setCurrentViseme(conversationalVisemes[idx]);
      }, 150) as unknown as number;
    }
  }, [clearSpeechTimers, propIsSpeaking, speakAudio]);

  useEffect(() => {
    if (speakAudio && speechText && speechText.trim().length > 0) {
      speakText(speechText);
    }
  }, [speakAudio, speechText, speakText]);

  const handleFaceClick = () => {
    isBlinkingRef.current = true;
    blinkTimerRef.current = 0;
    setInterrupted(false);
    setSpeechError(false);
    setCurrentExpression(1);
    setManualState('happy');
    onTap?.();
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    gazeRef.current = { x: nx * 8, y: ny * 5 };
  };

  const resetToNeutral = () => {
    stopSpeaking(false);
    setInterrupted(false);
    setSpeechError(false);
    setManualState(undefined);
    setCurrentExpression(0);
    setCurrentViseme('neutral');
  };

  const activeBadgeName = sanctuaryStatusLabels?.badgeName || 'Asha 2D';
  const activeStatusText = isSpeaking
    ? sanctuaryStatusLabels?.speaking || 'SPEECH_ACTIVE'
    : sanctuaryStatusLabels?.idle || curFaceBadge(currentExpression, activeFaceState, isSpeaking);

  if (mode === 'sanctuary') {
    return (
      <div
        className={`relative flex flex-col items-center justify-center select-none ${className}`}
        data-testid="asha-sanctuary-companion-container"
      >
        <div
          onMouseMove={handleMouseMove}
          onClick={handleFaceClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && handleFaceClick()}
          className={`relative w-full max-w-[240px] sm:max-w-[260px] aspect-square rounded-3xl overflow-hidden cursor-pointer group flex items-center justify-center p-2 transition-all duration-300 hover:scale-[1.01] active:scale-[0.99] ${
            highContrast
              ? 'border-4 border-amber-400 bg-neutral-950 shadow-none'
              : 'bg-gradient-to-b from-[#FAF8FF] via-[#EDE9FE]/70 to-[#DDD6FE]/90 dark:from-slate-900 dark:via-slate-900/95 dark:to-indigo-950/90 border border-purple-200/80 dark:border-slate-700 shadow-soft-purple'
          }`}
          title={sanctuaryStatusLabels?.tapTitle || 'Tap Asha face to say hello'}
          aria-label={sanctuaryStatusLabels?.ariaLabel || 'Asha 2D Face Companion'}
        >
          {canvasUnavailable ? (
            <div className="flex flex-col items-center justify-center text-center p-4 space-y-2 pointer-events-none">
              <div className="w-20 h-20 rounded-full bg-purple-600 text-white flex items-center justify-center shadow-soft-purple">
                <Sparkles className="w-10 h-10" aria-hidden="true" />
              </div>
              <span className="text-sm font-bold text-purple-900 dark:text-purple-100">
                Asha Companion
              </span>
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              width={400}
              height={400}
              data-testid="asha-interactive-canvas"
              className="w-full h-full object-contain select-none pointer-events-none"
            />
          )}

          {/* Sanctuary Floating Status Badge */}
          <div className="absolute top-3 left-3 flex items-center pointer-events-none">
            <div
              className={`backdrop-blur-md px-2.5 py-1 rounded-full text-xs font-bold shadow-2xs flex items-center gap-1.5 ${
                highContrast
                  ? 'bg-amber-400 text-black border border-black'
                  : 'bg-white/90 border border-purple-200 text-purple-900'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{activeBadgeName}</span>
            </div>
          </div>

          {/* Expression / Interaction State Badge */}
          <div className="absolute bottom-3 text-center pointer-events-none px-2">
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full backdrop-blur-sm opacity-90 shadow-2xs ${
                highContrast ? 'bg-amber-400 text-black' : 'bg-black/60 text-white'
              }`}
            >
              {activeStatusText}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col md:flex-row gap-6 items-center justify-center ${className}`}>
      {/* Face-Only Interactive Companion Viewport */}
      <div className="flex-1 flex flex-col items-center justify-center w-full max-w-[360px]">
        <div
          onMouseMove={handleMouseMove}
          onClick={handleFaceClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && handleFaceClick()}
          className="relative w-full aspect-square rounded-3xl bg-gradient-to-b from-[#FAF8FF] via-[#EDE9FE]/70 to-[#DDD6FE]/90 dark:from-slate-900 dark:via-slate-900/95 dark:to-indigo-950/90 border border-purple-200/80 dark:border-slate-700 shadow-soft-purple overflow-hidden cursor-pointer group flex items-center justify-center p-3"
          title="Tap Asha face to smile • Move cursor to guide gaze"
          aria-label="Asha 2D Face Companion"
        >
          {canvasUnavailable ? (
            <div className="flex flex-col items-center justify-center text-center p-4 space-y-2 pointer-events-none">
              <div className="w-24 h-24 rounded-full bg-purple-600 text-white flex items-center justify-center shadow-soft-purple">
                <Sparkles className="w-12 h-12" aria-hidden="true" />
              </div>
              <span className="text-sm font-bold text-purple-900 dark:text-purple-100">
                Asha Companion
              </span>
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              width={400}
              height={400}
              data-testid="asha-interactive-canvas"
              className="w-full h-full object-contain select-none pointer-events-none"
            />
          )}

          {/* Top Status Badges */}
          <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between pointer-events-none">
            <div className="bg-white/90 backdrop-blur-md px-3 py-1 rounded-full border border-purple-200 text-xs font-bold text-purple-900 shadow-2xs flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Asha 2D Face</span>
            </div>

            <div className="bg-white/90 backdrop-blur-md px-2.5 py-1 rounded-full border border-purple-200 text-xs font-bold text-gray-700 shadow-2xs flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-purple-600" />
              <span>{fps} FPS</span>
            </div>
          </div>

          {/* Bottom Guide */}
          <div className="absolute bottom-3 left-4 right-4 text-center pointer-events-none">
            <span className="bg-black/60 backdrop-blur-sm text-white text-[11px] font-semibold px-3 py-1 rounded-full opacity-90 shadow-2xs">
              Tap Asha to smile • Lip-sync active during speech
            </span>
          </div>
        </div>
      </div>

      {/* Face Companion Controls */}
      {showControls && (
        <div className="w-full lg:w-96 flex flex-col gap-4 bg-white/95 backdrop-blur-md p-5 rounded-3xl border border-purple-100 shadow-soft-purple">
          <div className="border-b border-gray-100 pb-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-extrabold text-base text-gray-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-600" />
                <span>Companion Studio</span>
              </h3>
              <span
                data-testid="asha-state-badge"
                className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200"
              >
                {curFaceBadge(currentExpression, activeFaceState, isSpeaking)}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Face-only dementia-friendly 2D companion • Provider: {speechProvider.name}
            </p>
          </div>

          {/* 1. Speech Synthesis & Lip-Sync */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-purple-600" />
                <span>Audio Speech & Lip-Sync</span>
              </label>
              {isSpeaking && (
                <button
                  type="button"
                  onClick={() => stopSpeaking(true)}
                  className="text-[11px] text-rose-600 font-bold hover:underline flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 border border-rose-200"
                >
                  <VolumeX className="w-3 h-3" /> Stop Speech
                </button>
              )}
            </div>

            {speechError && (
              <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
                Browser speech audio unavailable — visual lip-sync & text guidance remain active.
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {PHRASE_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setSelectedPhraseIndex(idx);
                    speakText(preset.text, preset.expression, preset.state);
                  }}
                  className={`text-left p-2 rounded-xl border text-xs transition-all ${
                    isSpeaking && selectedPhraseIndex === idx
                      ? 'bg-purple-600 text-white border-purple-600 shadow-2xs font-bold'
                      : 'bg-purple-50/60 hover:bg-purple-100/70 border-purple-100 text-gray-800 font-medium'
                  }`}
                >
                  <div className="font-bold flex items-center justify-between">
                    <span>{preset.label}</span>
                    <Play className="w-2.5 h-2.5 opacity-80" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Interaction States */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 text-purple-600" />
              <span>Face Interaction State</span>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'idle', label: 'Idle', expr: 0 },
                  { id: 'listening', label: 'Listening', expr: 10 },
                  { id: 'thinking', label: 'Thinking', expr: 2 },
                  { id: 'happy', label: 'Happy', expr: 1 },
                  { id: 'reassuring', label: 'Reassuring', expr: 4 },
                  { id: 'error', label: 'Calm Alert', expr: 11 },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    stopSpeaking(false);
                    setInterrupted(false);
                    setSpeechError(item.id === 'error');
                    setManualState(item.id);
                    setCurrentExpression(item.expr);
                  }}
                  className={`py-1.5 px-2 rounded-xl border text-xs font-bold text-center transition ${
                    activeFaceState === item.id
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Facial Expression Selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
              <Smile className="w-3.5 h-3.5 text-purple-600" />
              <span>Facial Expression (15 Approved)</span>
            </label>
            <select
              value={currentExpression}
              onChange={(e) => {
                setManualState(undefined);
                setInterrupted(false);
                setSpeechError(false);
                setCurrentExpression(parseInt(e.target.value, 10));
              }}
              className="w-full bg-gray-50 border border-gray-200 focus:border-purple-500 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 outline-none transition"
            >
              {EXPRESSIONS.map((expr) => (
                <option key={expr.id} value={expr.id}>
                  {expr.label}
                </option>
              ))}
            </select>
          </div>

          {/* 4. Mouth Visemes (Lip-Sync Shapes) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-purple-600" />
                <span>Mouth Visemes (Lip-Sync Shapes)</span>
              </label>
              <span className="text-[10px] font-bold text-purple-700 uppercase">
                {currentViseme}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
              {(['neutral', 'aa', 'ee', 'ih', 'oh', 'oo'] as VisemeShape[]).map((vKey) => (
                <button
                  key={vKey}
                  type="button"
                  onClick={() => {
                    stopSpeaking(false);
                    setCurrentViseme(vKey);
                  }}
                  className={`py-1.5 px-1 text-[10px] font-extrabold rounded-lg border uppercase transition truncate ${
                    currentViseme === vKey
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-700'
                  }`}
                >
                  {vKey}
                </button>
              ))}
            </div>
          </div>

          {/* Reset Button */}
          <button
            type="button"
            onClick={resetToNeutral}
            className="mt-1 w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs font-bold transition shadow-2xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Calm Face</span>
          </button>
        </div>
      )}
    </div>
  );
};

function curFaceBadge(
  exprIndex: number,
  faceState: AshaFaceInteractionState,
  speaking: boolean
): string {
  if (speaking) return 'SPEECH_ACTIVE';
  if (faceState === 'interrupted') return 'SPEECH_INTERRUPTED';
  if (faceState === 'error') return 'SPEECH_UNAVAILABLE';
  if (faceState === 'listening') return 'STATE_LISTENING';
  if (faceState === 'thinking') return 'STATE_THINKING';
  if (exprIndex === 0 && faceState === 'idle') return 'IDLE_CALM';
  return `EXPR_${EXPRESSIONS[exprIndex]?.file.split('.')[0].toUpperCase() || 'NEUTRAL'}`;
}
