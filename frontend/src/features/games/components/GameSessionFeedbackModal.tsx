import React, { useState } from 'react';
import { GameItem, GameDifficulty, GamePatientFeedback, GameRunMetrics } from '../../../types/index.js';
import { useLanguage } from '../../../context/LanguageContext.js';
import { Sparkles, RotateCcw, Home } from 'lucide-react';

interface GameSessionFeedbackModalProps {
  game: GameItem;
  difficulty: GameDifficulty;
  elapsedSeconds?: number;
  runMetrics?: GameRunMetrics;
  hintsUsed?: number;
  onPlayAgain: (feedback?: GamePatientFeedback) => void;
  onFinish: (feedback?: GamePatientFeedback) => void;
}

export const GameSessionFeedbackModal: React.FC<GameSessionFeedbackModalProps> = ({
  game,
  difficulty: _difficulty,
  elapsedSeconds: _elapsedSeconds,
  runMetrics: _runMetrics,
  hintsUsed: _hintsUsed,
  onPlayAgain,
  onFinish
}) => {
  const { t } = useLanguage();
  const [selectedFeedback, setSelectedFeedback] = useState<GamePatientFeedback | undefined>('Just right');

  const labelOrFallback = (key: string, fallback: string) => {
    const translated = t(key as any);
    return !translated || translated === key ? fallback : translated;
  };

  const threeFeedbackChoices: {
    value: GamePatientFeedback;
    label: string;
    icon: string;
  }[] = [
    {
      value: 'This is too easy.',
      label: labelOrFallback('games.fb_simple_too_easy', 'Too easy'),
      icon: '✨',
    },
    {
      value: 'Just right',
      label: labelOrFallback('games.fb_simple_just_right', 'Just right'),
      icon: '👍',
    },
    {
      value: 'This is too difficult.',
      label: labelOrFallback('games.fb_simple_too_difficult', 'Too difficult'),
      icon: '🌱',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={t('games.celebration_dialog_aria') || 'Activity Completed Celebration'}
    >
      <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 border border-purple-200 shadow-2xl space-y-5 text-center my-auto">
        {/* Celebration Visual */}
        <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-purple-600 to-pink-500 text-white flex items-center justify-center mx-auto shadow-md">
          <Sparkles className="w-8 h-8 text-yellow-200" aria-hidden="true" />
        </div>

        {/* Gentle, Dignified Completion Message */}
        <div className="space-y-1.5">
          <h2 className="text-xl sm:text-2xl font-extrabold text-saksham-darkText">
            {t('games.completion_well_done') || 'Well done!'}
          </h2>
          <p className="text-sm text-purple-900 font-medium">
            {t('games.completion_message') || 'You finished your game. Thank you for playing.'}
          </p>
          <p className="text-xs text-gray-500 pt-0.5">
            {t(`game.${game.id}.title`) !== `game.${game.id}.title` ? t(`game.${game.id}.title`) : game.title}
          </p>
        </div>

        {/* Simplified Three-Choice Feedback */}
        <div className="space-y-2.5 text-center">
          <p className="text-xs font-bold text-gray-700">
            {t('games.how_did_it_feel') || 'How did this activity feel?'}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {threeFeedbackChoices.map((choice) => {
              const isSelected = selectedFeedback === choice.value;
              return (
                <button
                  key={choice.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedFeedback(choice.value)}
                  className={`py-3 px-2 min-h-[48px] rounded-2xl border text-xs font-bold transition flex flex-col items-center justify-center gap-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-400 ${
                    isSelected
                      ? 'border-purple-600 bg-purple-600 text-white shadow-xs'
                      : 'border-purple-200 bg-purple-50/70 hover:bg-purple-100 text-purple-900'
                  }`}
                >
                  <span className="text-base" aria-hidden="true">{choice.icon}</span>
                  <span>{choice.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Clear Action Targets (Play Again vs Back to Games) */}
        <div className="pt-1 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={() => onPlayAgain(selectedFeedback)}
            className="flex-1 py-3 px-4 min-h-[48px] rounded-2xl bg-lavender-100 hover:bg-lavender-200 text-purple-900 font-bold text-sm flex items-center justify-center space-x-2 transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-400"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>{labelOrFallback('games.play_again', 'Play Again')}</span>
          </button>

          <button
            type="button"
            onClick={() => onFinish(selectedFeedback)}
            className="flex-1 py-3 px-4 min-h-[48px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm flex items-center justify-center space-x-2 shadow-sm transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-400"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>{labelOrFallback('games.back_to_games', 'Back to Games')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
