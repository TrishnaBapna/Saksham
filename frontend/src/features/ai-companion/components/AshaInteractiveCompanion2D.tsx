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

  // 2. Curly Chocolate-Plum Hair Mass, Top Bun & Accessories (Face-only, matching approved preview)
  let hairFill: string | CanvasGradient = '#301C32';
  if (typeof ctx.createRadialGradient === 'function') {
    const hairGrad = ctx.createRadialGradient(cx - 10, cy - 40, 20, cx, cy, 150);
    hairGrad.addColorStop(0, '#4A2E4B');
    hairGrad.addColorStop(0.55, '#301C32');
    hairGrad.addColorStop(1, '#221226');
    hairFill = hairGrad;
  }

  // Back curly hair silhouette (rounded curl base behind chin)
  ctx.fillStyle = hairFill;
  ctx.beginPath();
  ctx.moveTo(cx - 92, cy - 38);
  ctx.bezierCurveTo(cx - 126, cy - 16, cx - 132, cy + 38, cx - 110, cy + 72);
  ctx.bezierCurveTo(cx - 124, cy + 84, cx - 108, cy + 112, cx - 82, cy + 108);
  ctx.bezierCurveTo(cx - 72, cy + 122, cx - 46, cy + 118, cx - 38, cy + 104);
  ctx.quadraticCurveTo(cx, cy + 112, cx + 38, cy + 104);
  ctx.bezierCurveTo(cx + 46, cy + 118, cx + 72, cy + 122, cx + 82, cy + 108);
  ctx.bezierCurveTo(cx + 108, cy + 112, cx + 124, cy + 84, cx + 110, cy + 72);
  ctx.bezierCurveTo(cx + 132, cy + 38, cx + 126, cy - 16, cx + 92, cy - 38);
  ctx.closePath();
  ctx.fill();

  // Curly side tips
  ctx.strokeStyle = '#301C32';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 108, cy + 58);
  ctx.bezierCurveTo(cx - 128, cy + 74, cx - 120, cy + 104, cx - 96, cy + 102);
  ctx.bezierCurveTo(cx - 106, cy + 112, cx - 86, cy + 124, cx - 68, cy + 110);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 108, cy + 58);
  ctx.bezierCurveTo(cx + 128, cy + 74, cx + 120, cy + 104, cx + 96, cy + 102);
  ctx.bezierCurveTo(cx + 106, cy + 112, cx + 86, cy + 124, cx + 68, cy + 110);
  ctx.stroke();

  // Messy textured top bun
  ctx.fillStyle = hairFill;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 124, 52, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3B233D';
  ctx.beginPath();
  ctx.ellipse(cx - 22, cy - 120, 24, 20, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 22, cy - 120, 24, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#57365A';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 38, cy - 132);
  ctx.bezierCurveTo(cx - 18, cy - 154, cx + 22, cy - 154, cx + 40, cy - 130);
  ctx.stroke();
  // Loose wispy curl loops on crown
  ctx.strokeStyle = '#2D1A2E';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 46, cy - 116);
  ctx.bezierCurveTo(cx - 66, cy - 128, cx - 64, cy - 102, cx - 46, cy - 98);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 46, cy - 116);
  ctx.bezierCurveTo(cx + 66, cy - 128, cx + 64, cy - 102, cx + 46, cy - 98);
  ctx.stroke();

  // Tiny pink-lavender flower tucked beside bun
  ctx.save();
  ctx.translate(cx - 54, cy - 106);
  ctx.rotate((-18 * Math.PI) / 180);
  ctx.fillStyle = '#F472B6';
  for (const [px, py] of [
    [0, -8],
    [8, -2],
    [5, 7],
    [-5, 7],
    [-8, -2],
  ]) {
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2b. Soft Rounded Ears (Clean, no earrings)
  ctx.fillStyle = '#E9A477';
  ctx.beginPath();
  ctx.ellipse(cx - 82, cy + 18, 14, 20, -0.17, 0, Math.PI * 2);
  ctx.ellipse(cx + 82, cy + 18, 14, 20, 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#C87E55';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 84, cy + 10);
  ctx.bezierCurveTo(cx - 88, cy + 16, cx - 86, cy + 25, cx - 80, cy + 26);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 84, cy + 10);
  ctx.bezierCurveTo(cx + 88, cy + 16, cx + 86, cy + 25, cx + 80, cy + 26);
  ctx.stroke();

  // 3. Heart-Shaped / Softly Rounded-Cheek, Tapered-Chin Face
  if (typeof ctx.createRadialGradient === 'function') {
    const skinGrad = ctx.createRadialGradient(cx, cy - 16, 12, cx, cy + 8, 112);
    skinGrad.addColorStop(0, '#FCD3B4');
    skinGrad.addColorStop(0.68, '#F5B98E');
    skinGrad.addColorStop(1, '#E59E72');
    ctx.fillStyle = skinGrad;
  } else {
    ctx.fillStyle = '#F5B98E';
  }
  ctx.beginPath();
  ctx.moveTo(cx - 80, cy - 12);
  ctx.bezierCurveTo(cx - 82, cy - 76, cx - 46, cy - 102, cx, cy - 102);
  ctx.bezierCurveTo(cx + 46, cy - 102, cx + 82, cy - 76, cx + 80, cy - 12);
  ctx.bezierCurveTo(cx + 82, cy + 38, cx + 56, cy + 74, cx + 22, cy + 90);
  ctx.bezierCurveTo(cx + 8, cy + 96, cx - 8, cy + 96, cx - 22, cy + 90);
  ctx.bezierCurveTo(cx - 56, cy + 74, cx - 82, cy + 38, cx - 80, cy - 12);
  ctx.closePath();
  ctx.fill();

  // 4. Soft Coral-Peach Cheek Blush
  const cheekAlpha = faceState === 'happy' || faceState === 'reassuring' ? 0.48 : 0.34;
  ctx.fillStyle = `rgba(242, 132, 120, ${cheekAlpha})`;
  ctx.beginPath();
  ctx.ellipse(cx - 48, cy + 30, 22, 13, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 48, cy + 30, 22, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Center-parted curly bangs & framing locks
  ctx.fillStyle = hairFill;
  ctx.beginPath();
  ctx.moveTo(cx - 86, cy - 8);
  ctx.bezierCurveTo(cx - 92, cy - 68, cx - 48, cy - 108, cx, cy - 104);
  ctx.bezierCurveTo(cx - 24, cy - 78, cx - 44, cy - 44, cx - 72, cy - 12);
  ctx.bezierCurveTo(cx - 80, cy + 14, cx - 84, cy + 42, cx - 78, cy + 66);
  ctx.bezierCurveTo(cx - 92, cy + 44, cx - 94, cy + 14, cx - 86, cy - 8);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx + 86, cy - 8);
  ctx.bezierCurveTo(cx + 92, cy - 68, cx + 48, cy - 108, cx, cy - 104);
  ctx.bezierCurveTo(cx + 24, cy - 78, cx + 44, cy - 44, cx + 72, cy - 12);
  ctx.bezierCurveTo(cx + 80, cy + 14, cx + 84, cy + 42, cx + 78, cy + 66);
  ctx.bezierCurveTo(cx + 92, cy + 44, cx + 94, cy + 14, cx + 86, cy - 8);
  ctx.closePath();
  ctx.fill();

  // Wispy forehead curtain strands
  ctx.fillStyle = '#38223A';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 102);
  ctx.bezierCurveTo(cx - 14, cy - 82, cx - 20, cy - 56, cx - 8, cy - 38);
  ctx.bezierCurveTo(cx - 22, cy - 54, cx - 28, cy - 78, cx - 14, cy - 100);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 2, cy - 102);
  ctx.bezierCurveTo(cx + 18, cy - 80, cx + 26, cy - 52, cx + 16, cy - 34);
  ctx.bezierCurveTo(cx + 30, cy - 52, cx + 34, cy - 76, cx + 18, cy - 100);
  ctx.closePath();
  ctx.fill();

  // Signature parallel lavender hairpins
  ctx.save();
  ctx.translate(cx - 52, cy - 72);
  ctx.rotate((32 * Math.PI) / 180);
  ctx.strokeStyle = '#7C3AED';
  ctx.lineWidth = 1;
  if (typeof ctx.roundRect === 'function') {
    ctx.fillStyle = '#A78BFA';
    ctx.beginPath();
    ctx.roundRect(-13, -4, 26, 6.5, 3.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#C4B5FD';
    ctx.beginPath();
    ctx.roundRect(-13, 5, 26, 6.5, 3.2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 5. Soft Arched Eyebrows
  const browY = cy - 32;
  const browLift =
    faceState === 'listening' ? -5 : faceState === 'happy' ? -4 : faceState === 'thinking' ? -3 : 0;
  const browTilt = faceState === 'reassuring' || faceState === 'error' ? 4 : 0;

  ctx.strokeStyle = '#2B1822';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 52, browY + browLift + browTilt);
  ctx.bezierCurveTo(
    cx - 40,
    browY - 8 + browLift,
    cx - 26,
    browY - 6 + browLift,
    cx - 18,
    browY - 1 + browLift - browTilt * 0.5
  );
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx + 18, browY - 1 + browLift - browTilt * 0.5);
  ctx.bezierCurveTo(
    cx + 26,
    browY - 6 + browLift,
    cx + 40,
    browY - 8 + browLift,
    cx + 52,
    browY + browLift + browTilt
  );
  ctx.stroke();

  // 6. Large Expressive Rounded-Almond Hazel Eyes + Winged Lashes
  const leftEyeX = cx - 35;
  const rightEyeX = cx + 35;
  const eyeY = cy - 4;
  const pupilDx = faceState === 'thinking' ? 3 : Math.max(-3.5, Math.min(3.5, gazeX * 0.35));
  const pupilDy = faceState === 'thinking' ? -3 : Math.max(-2.5, Math.min(2.5, gazeY * 0.35));

  if (isBlinking) {
    ctx.strokeStyle = '#1E1018';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(leftEyeX, eyeY + 2, 16, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rightEyeX, eyeY + 2, 16, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  } else {
    // Sclera
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(leftEyeX, eyeY, 19, 19, 0, 0, Math.PI * 2);
    ctx.ellipse(rightEyeX, eyeY, 19, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm hazel-brown iris
    let irisFill: string | CanvasGradient = '#4A2614';
    if (typeof ctx.createRadialGradient === 'function') {
      const lGrad = ctx.createRadialGradient(
        leftEyeX + pupilDx,
        eyeY + pupilDy + 3,
        2,
        leftEyeX + pupilDx,
        eyeY + pupilDy,
        14
      );
      lGrad.addColorStop(0, '#8A4F2B');
      lGrad.addColorStop(0.6, '#4A2614');
      lGrad.addColorStop(1, '#2B140A');
      irisFill = lGrad;
    }
    ctx.fillStyle = irisFill;
    ctx.beginPath();
    ctx.arc(leftEyeX + pupilDx, eyeY + 2 + pupilDy, 13.5, 0, Math.PI * 2);
    ctx.fill();

    if (typeof ctx.createRadialGradient === 'function') {
      const rGrad = ctx.createRadialGradient(
        rightEyeX + pupilDx,
        eyeY + pupilDy + 3,
        2,
        rightEyeX + pupilDx,
        eyeY + pupilDy,
        14
      );
      rGrad.addColorStop(0, '#8A4F2B');
      rGrad.addColorStop(0.6, '#4A2614');
      rGrad.addColorStop(1, '#2B140A');
      ctx.fillStyle = rGrad;
    }
    ctx.beginPath();
    ctx.arc(rightEyeX + pupilDx, eyeY + 2 + pupilDy, 13.5, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#1A0C06';
    ctx.beginPath();
    ctx.arc(leftEyeX + pupilDx, eyeY + 2 + pupilDy, 7, 0, Math.PI * 2);
    ctx.arc(rightEyeX + pupilDx, eyeY + 2 + pupilDy, 7, 0, Math.PI * 2);
    ctx.fill();

    // Dual crisp white catchlights
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(leftEyeX + pupilDx - 5, eyeY - 4 + pupilDy, 4.5, 0, Math.PI * 2);
    ctx.arc(rightEyeX + pupilDx - 5, eyeY - 4 + pupilDy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(leftEyeX + pupilDx + 5, eyeY + 7 + pupilDy, 2, 0, Math.PI * 2);
    ctx.arc(rightEyeX + pupilDx + 5, eyeY + 7 + pupilDy, 2, 0, Math.PI * 2);
    ctx.fill();

    // Upper lash curve + winged outer lashes
    ctx.strokeStyle = '#1E1018';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 20, eyeY);
    ctx.bezierCurveTo(leftEyeX - 15, eyeY - 18, leftEyeX + 15, eyeY - 20, leftEyeX + 19, eyeY - 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rightEyeX - 19, eyeY - 1);
    ctx.bezierCurveTo(rightEyeX - 15, eyeY - 20, rightEyeX + 15, eyeY - 18, rightEyeX + 20, eyeY);
    ctx.stroke();

    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 19, eyeY - 2);
    ctx.lineTo(leftEyeX - 26, eyeY - 9);
    ctx.moveTo(leftEyeX - 16, eyeY - 8);
    ctx.lineTo(leftEyeX - 22, eyeY - 14);
    ctx.moveTo(rightEyeX + 19, eyeY - 2);
    ctx.lineTo(rightEyeX + 26, eyeY - 9);
    ctx.moveTo(rightEyeX + 16, eyeY - 8);
    ctx.lineTo(rightEyeX + 22, eyeY - 14);
    ctx.stroke();
  }

  // 7. Cute Tiny Button Nose
  ctx.strokeStyle = '#D18862';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 4, cy + 24);
  ctx.quadraticCurveTo(cx, cy + 28, cx + 4, cy + 24);
  ctx.stroke();
  ctx.fillStyle = 'rgba(253, 225, 203, 0.7)';
  ctx.beginPath();
  ctx.arc(cx - 1.5, cy + 21, 2, 0, Math.PI * 2);
  ctx.fill();

  // 8. Gentle Warm Smile / Friendly Open Speaking Smile
  const mouthY = cy + 50;
  ctx.lineCap = 'round';

  if (viseme === 'aa' || viseme === 'ee' || viseme === 'ih') {
    const openH = viseme === 'ee' ? 14 : viseme === 'ih' ? 18 : 22;
    const openW = viseme === 'ee' ? 25 : 23;
    ctx.fillStyle = '#88293D';
    ctx.strokeStyle = '#6E2030';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - openW, mouthY - 4);
    ctx.quadraticCurveTo(cx, mouthY - 6, cx + openW, mouthY - 4);
    ctx.quadraticCurveTo(cx + openW - 2, mouthY + openH, cx, mouthY + openH + 1);
    ctx.quadraticCurveTo(cx - openW + 2, mouthY + openH, cx - openW, mouthY - 4);
    ctx.fill();
    ctx.stroke();

    // Upper teeth arc
    ctx.fillStyle = '#FFFDFB';
    ctx.beginPath();
    ctx.moveTo(cx - (openW - 5), mouthY - 3);
    ctx.quadraticCurveTo(cx, mouthY - 4, cx + (openW - 5), mouthY - 3);
    ctx.quadraticCurveTo(cx + (openW - 8), mouthY + 4, cx, mouthY + 4);
    ctx.quadraticCurveTo(cx - (openW - 8), mouthY + 4, cx - (openW - 5), mouthY - 3);
    ctx.fill();

    // Warm tongue
    ctx.fillStyle = '#E57373';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + openH - 6, 11, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (viseme === 'oh' || viseme === 'oo') {
    const rx = viseme === 'oo' ? 9 : 13;
    const ry = viseme === 'oo' ? 10 : 14;
    ctx.fillStyle = '#88293D';
    ctx.strokeStyle = '#6E2030';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 6, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Gentle warm smile with tiny corner dimples
    const smileCurve =
      faceState === 'happy'
        ? 18
        : faceState === 'reassuring' || faceState === 'idle' || faceState === 'listening'
          ? 14
          : faceState === 'error' || faceState === 'interrupted'
            ? 5
            : 10;
    ctx.strokeStyle = '#8C3B38';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx - 22, mouthY);
    ctx.quadraticCurveTo(cx, mouthY + smileCurve, cx + 22, mouthY);
    ctx.stroke();

    // Tiny corner dimples
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 24, mouthY - 2);
    ctx.quadraticCurveTo(cx - 22, mouthY + 1, cx - 19, mouthY + 1);
    ctx.moveTo(cx + 24, mouthY - 2);
    ctx.quadraticCurveTo(cx + 22, mouthY + 1, cx + 19, mouthY + 1);
    ctx.stroke();

    // Subtle lower-lip shadow
    ctx.strokeStyle = '#DC8D78';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 8, mouthY + smileCurve * 0.72 + 4);
    ctx.quadraticCurveTo(cx, mouthY + smileCurve * 0.85 + 6, cx + 8, mouthY + smileCurve * 0.72 + 4);
    ctx.stroke();
  }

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
          className={`relative w-full max-w-[220px] sm:max-w-[250px] lg:max-w-[270px] rounded-3xl overflow-hidden cursor-pointer group flex flex-col items-center justify-between p-3 transition-all duration-300 hover:scale-[1.01] active:scale-[0.99] ${
            highContrast
              ? 'border-4 border-amber-400 bg-neutral-950 shadow-none'
              : 'bg-gradient-to-b from-[#FAF8FF] via-[#EDE9FE]/70 to-[#DDD6FE]/90 dark:from-slate-900 dark:via-slate-900/95 dark:to-indigo-950/90 border border-purple-200/80 dark:border-slate-700 shadow-soft-purple'
          }`}
          title={sanctuaryStatusLabels?.tapTitle || 'Tap Asha face to say hello'}
          aria-label={sanctuaryStatusLabels?.ariaLabel || 'Asha 2D Face Companion'}
        >
          {/* Sanctuary Top Status Badge */}
          <div className="w-full flex items-center justify-start pointer-events-none mb-1">
            <div
              className={`backdrop-blur-md px-2.5 py-0.5 rounded-full text-[11px] font-bold shadow-2xs inline-flex items-center gap-1.5 ${
                highContrast
                  ? 'bg-amber-400 text-black border border-black'
                  : 'bg-white/90 dark:bg-slate-800/90 border border-purple-200 dark:border-slate-600 text-purple-900 dark:text-purple-100'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span>{activeBadgeName}</span>
            </div>
          </div>

          <div className="w-full aspect-square flex items-center justify-center">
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
          </div>

          {/* Expression / Interaction State Badge */}
          <div className="w-full text-center pointer-events-none pt-1">
            <span
              className={`inline-block text-[11px] font-semibold px-3 py-1 rounded-full backdrop-blur-sm shadow-2xs ${
                highContrast
                  ? 'bg-amber-400 text-black'
                  : 'bg-slate-900/75 dark:bg-slate-800/95 text-white border border-white/10'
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
    <div className={`max-w-5xl w-full mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-center ${className}`}>
      {/* Face-Only Interactive Companion Viewport */}
      <div className={`${showControls ? 'md:col-span-5' : 'md:col-span-12'} flex flex-col items-center justify-center w-full max-w-[380px] mx-auto`}>
        <div
          onMouseMove={handleMouseMove}
          onClick={handleFaceClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && handleFaceClick()}
          className="relative w-full rounded-3xl bg-gradient-to-b from-[#FAF8FF] via-[#EDE9FE]/70 to-[#DDD6FE]/90 dark:from-slate-900 dark:via-slate-900/95 dark:to-indigo-950/90 border border-purple-200/80 dark:border-slate-700 shadow-soft-purple overflow-hidden cursor-pointer group flex flex-col items-center justify-between p-4 gap-2"
          title="Tap Asha face to smile • Move cursor to guide gaze"
          aria-label="Asha 2D Face Companion"
        >
          {/* Top Status Badges */}
          <div className="w-full flex items-center justify-between gap-2 pointer-events-none">
            <div className="bg-white/90 dark:bg-slate-800/90 backdrop-blur-md px-3 py-1 rounded-full border border-purple-200 dark:border-slate-600 text-xs font-bold text-purple-900 dark:text-purple-100 shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span>Asha 2D Face</span>
            </div>

            <div className="bg-white/90 dark:bg-slate-800/90 backdrop-blur-md px-2.5 py-1 rounded-full border border-purple-200 dark:border-slate-600 text-xs font-bold text-gray-700 dark:text-slate-200 shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap">
              <Activity className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
              <span>{fps} FPS</span>
            </div>
          </div>

          <div className="w-full aspect-square flex items-center justify-center">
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
          </div>

          {/* Bottom Guide */}
          <div className="w-full text-center pointer-events-none">
            <span className="inline-block bg-slate-900/75 dark:bg-slate-800/95 backdrop-blur-sm text-white text-[11px] font-semibold px-3 py-1 rounded-full shadow-2xs border border-white/10">
              Tap Asha to smile • Lip-sync active during speech
            </span>
          </div>
        </div>
      </div>

      {/* Face Companion Controls */}
      {showControls && (
        <div className="md:col-span-7 w-full max-w-[480px] mx-auto md:max-w-none flex flex-col gap-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-5 sm:p-6 rounded-3xl border border-purple-100 dark:border-slate-700 shadow-soft-purple">
          <div className="border-b border-gray-100 dark:border-slate-800 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-extrabold text-base text-gray-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                <span>Companion Studio</span>
              </h3>
              <span
                data-testid="asha-state-badge"
                className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-200 border border-purple-200 dark:border-purple-800 whitespace-nowrap"
              >
                {curFaceBadge(currentExpression, activeFaceState, isSpeaking)}
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
              Face-only dementia-friendly 2D companion • Provider: {speechProvider.name}
            </p>
          </div>

          {/* 1. Speech Synthesis & Lip-Sync */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-gray-800 dark:text-slate-200 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                <span>Audio Speech & Lip-Sync</span>
              </label>
              {isSpeaking && (
                <button
                  type="button"
                  onClick={() => stopSpeaking(true)}
                  className="text-[11px] text-rose-600 dark:text-rose-300 font-bold hover:underline flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 cursor-pointer"
                >
                  <VolumeX className="w-3 h-3" /> Stop Speech
                </button>
              )}
            </div>

            {speechError && (
              <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl px-2.5 py-1.5">
                Browser speech audio unavailable — visual lip-sync & text guidance remain active.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PHRASE_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setSelectedPhraseIndex(idx);
                    speakText(preset.text, preset.expression, preset.state);
                  }}
                  className={`text-left px-3 py-2.5 rounded-xl border text-xs transition-all cursor-pointer ${
                    isSpeaking && selectedPhraseIndex === idx
                      ? 'bg-purple-600 text-white border-purple-600 shadow-2xs font-bold'
                      : 'bg-purple-50/60 dark:bg-slate-800/80 hover:bg-purple-100/70 dark:hover:bg-slate-700 border-purple-100 dark:border-slate-700 text-gray-800 dark:text-slate-100 font-medium'
                  }`}
                >
                  <div className="font-bold flex items-center justify-between gap-2">
                    <span>{preset.label}</span>
                    <Play className="w-3 h-3 opacity-80 shrink-0" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Interaction States */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-gray-800 dark:text-slate-200 flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
              <span>Face Interaction State</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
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
                  className={`py-2 px-2.5 rounded-xl border text-xs font-bold text-center transition cursor-pointer ${
                    activeFaceState === item.id
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-gray-50 dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 border-gray-200 dark:border-slate-700 text-gray-800 dark:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Facial Expression Selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-gray-800 dark:text-slate-200 flex items-center gap-1.5">
              <Smile className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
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
              className="w-full bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 focus:border-purple-500 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 dark:text-slate-100 outline-none transition"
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
              <label className="text-xs font-extrabold text-gray-800 dark:text-slate-200 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                <span>Mouth Visemes (Lip-Sync Shapes)</span>
              </label>
              <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 uppercase">
                {currentViseme}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['neutral', 'aa', 'ee', 'ih', 'oh', 'oo'] as VisemeShape[]).map((vKey) => (
                <button
                  key={vKey}
                  type="button"
                  onClick={() => {
                    stopSpeaking(false);
                    setCurrentViseme(vKey);
                  }}
                  className={`py-1.5 px-2 text-[11px] font-extrabold rounded-lg border uppercase transition cursor-pointer ${
                    currentViseme === vKey
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-gray-50 dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200'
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
            className="mt-1 w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 text-xs font-bold transition shadow-2xs cursor-pointer"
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
