import React, { useState, useEffect } from 'react';
import { SpeechService } from '../../../services/speechService.js';
import { useLanguage } from '../../../context/LanguageContext.js';
import { CharacterVisualizer } from '../../ai-companion/CharacterVisualizer.js';
import { Volume2, VolumeX, Lightbulb, Coffee } from 'lucide-react';

interface AshaGameCompanionProps {
  instructions: string;
  gameTitle?: string;
  difficulty?: string;
  hint?: string;
  onTakeBreak?: () => void;
  onNeedHelp?: () => void;
  onFeedback?: (feedback: 'I need help' | 'I want a break') => void;
}

const getShortInstruction = (text: string): string => {
  const trimmed = (text || '').trim();
  const firstSentence = trimmed.split(/(?<=[.!?])\s+/)[0];
  return firstSentence || trimmed;
};

export const AshaGameCompanion: React.FC<AshaGameCompanionProps> = ({
  instructions,
  onTakeBreak,
  onNeedHelp,
  onFeedback,
}) => {
  const { t, language } = useLanguage();
  const shortInstruction = getShortInstruction(instructions);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeMessage, setActiveMessage] = useState<string>(shortInstruction);
  const [showHint, setShowHint] = useState(false);
  const [audioUnavailable, setAudioUnavailable] = useState(false);

  useEffect(() => {
    setActiveMessage(getShortInstruction(instructions));
    setShowHint(false);
    setAudioUnavailable(false);
  }, [instructions]);

  useEffect(() => {
    return () => {
      SpeechService.cancelSpeech();
    };
  }, []);

  const handleReadAloud = (textToSpeak: string) => {
    if (isSpeaking) {
      SpeechService.cancelSpeech();
      setIsSpeaking(false);
      return;
    }

    const hasSpeechApi = typeof window !== 'undefined' && 'speechSynthesis' in window;
    setAudioUnavailable(!hasSpeechApi);

    SpeechService.speak(
      textToSpeak,
      () => {
        setAudioUnavailable(false);
        setIsSpeaking(true);
      },
      () => setIsSpeaking(false),
      SpeechService.getBCP47(language)
    );
  };

  const handleOfferHint = () => {
    setActiveMessage('Here is a gentle hint to help you.');
    setShowHint(true);
    onNeedHelp?.();
  };

  const handleBreak = () => {
    const breakMsg = t('games.break_message');
    setActiveMessage(breakMsg);
    onFeedback?.('I want a break');
    if (onTakeBreak) onTakeBreak();
  };

  return (
    <div
      data-testid="asha-game-companion"
      className="bg-gradient-to-r from-lavender-100 via-purple-50 to-pink-50 p-4 rounded-3xl border border-purple-200 shadow-soft-purple space-y-3"
    >
      {/* Top Banner: Asha 2D + One Short Instruction + Repeat Audio */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="flex-shrink-0">
            <CharacterVisualizer
              characterId="asha"
              mode="compact"
              size={48}
              expression={isSpeaking ? 'explaining' : showHint ? 'thinking' : 'guiding'}
            />
          </div>
          <div className="space-y-1">
            <p className="text-sm text-purple-950 leading-snug font-semibold">
              {activeMessage}
            </p>
            {audioUnavailable && (
              <p
                data-testid="asha-audio-fallback"
                className="text-xs text-purple-800 font-medium"
              >
                Audio is not available on this device — you can follow the prompt above.
              </p>
            )}
          </div>
        </div>

        {/* Repeat Spoken Instruction Button */}
        <button
          type="button"
          data-testid="asha-repeat-btn"
          onClick={() => handleReadAloud(shortInstruction)}
          className={`px-3.5 py-2.5 min-h-[48px] min-w-[48px] rounded-2xl flex items-center justify-center gap-1.5 text-xs font-bold transition flex-shrink-0 cursor-pointer ${
            isSpeaking
              ? 'bg-purple-600 text-white animate-pulse'
              : 'bg-white text-purple-800 hover:bg-purple-100 border border-purple-200 shadow-2xs'
          }`}
          title={isSpeaking ? t('games.stop_voice_aria') : 'Repeat instructions'}
          aria-label={isSpeaking ? t('games.stop_voice_aria') : 'Repeat instructions'}
        >
          {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          <span>{isSpeaking ? 'Stop' : 'Repeat'}</span>
        </button>
      </div>

      {/* Essential Companion Actions: Hint & Take a Break */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-purple-200/60">
        <button
          type="button"
          data-testid="asha-need-hint-btn"
          onClick={handleOfferHint}
          className={`inline-flex items-center space-x-1.5 px-4 py-2.5 min-h-[48px] rounded-2xl text-xs font-bold transition shadow-2xs cursor-pointer ${
            showHint
              ? 'bg-amber-100 text-amber-900 border border-amber-300'
              : 'bg-white text-purple-800 border border-purple-200 hover:bg-lavender-100'
          }`}
          aria-label={t('games.need_hint')}
        >
          <Lightbulb className="w-4 h-4 text-amber-600" />
          <span>{t('games.need_hint')}</span>
        </button>

        <button
          type="button"
          onClick={handleBreak}
          className="inline-flex items-center space-x-1.5 px-4 py-2.5 min-h-[48px] rounded-2xl text-xs font-bold bg-white text-purple-800 border border-purple-200 hover:bg-lavender-100 transition shadow-2xs cursor-pointer"
          aria-label={t('games.take_break')}
        >
          <Coffee className="w-4 h-4 text-purple-600" />
          <span>{t('games.take_break')}</span>
        </button>
      </div>
    </div>
  );
};
