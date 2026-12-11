import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { useAccessibility } from '../../context/AccessibilityContext.js';
import {
  GameAdaptiveParameters,
  GameDifficulty,
  GameItem,
  GamePacing,
  GamePatientFeedback,
  GameRunMetrics,
  GameSessionRecord,
} from '../../types/index.js';
import { GamesService } from '../../features/games/services/gamesService.js';
import { AdaptiveDifficultyService } from '../../features/games/services/adaptiveDifficultyService.js';
import {
  getEffectivePatientId,
  subscribeToDataChanges,
} from '../../features/auth/services/identityService.js';
import { SpeechService } from '../../services/speechService.js';
import { getDeviceLocalCalendarDate } from '../../utils/dateUtils.js';
import { GameCard } from '../../features/games/components/GameCard.js';
import { GameHeader } from '../../features/games/components/GameHeader.js';
import { AshaGameCompanion } from '../../features/games/components/AshaGameCompanion.js';
import { GameSessionFeedbackModal } from '../../features/games/components/GameSessionFeedbackModal.js';
import { ErrorBoundary } from '../../components/common/ErrorBoundary.js';

export const PRIMARY_PATIENT_GAME_IDS = [
  'game-matching',
  'game-loved-ones-cues',
  'game-objects-recall',
  'game-daily-sequence',
  'game-visual-search',
  'game-color-sequence',
  'game-household-uses',
] as const;

export const SECONDARY_PATIENT_GAME_IDS = [
  'game-shape-match',
  'game-spot-difference',
  'game-pattern-completion',
  'game-symbol-matching',
  'game-word-garden',
  'game-alternating-taps',
  'game-melody-sequence',
] as const;

// Interactive game runners (Original 7 + Legacy 8)
import { CardMatchingGame } from '../../features/games/components/runners/CardMatchingGame.js';
import { DailySequenceGame } from '../../features/games/components/runners/DailySequenceGame.js';
import { VisualSearchGame } from '../../features/games/components/runners/VisualSearchGame.js';
import { PatternMatchGame } from '../../features/games/components/runners/PatternMatchGame.js';
import { WordGardenGame } from '../../features/games/components/runners/WordGardenGame.js';
import { RoomMemoryActivity } from '../../features/games/components/runners/RoomMemoryActivity.js';
import { LovedOnesMemoryGame } from '../../features/games/components/runners/LovedOnesMemoryGame.js';

import { ColorSequenceGame } from '../../features/games/components/runners/ColorSequenceGame.js';
import { ShapeMatchGame } from '../../features/games/components/runners/ShapeMatchGame.js';
import { AlternatingTapsGame } from '../../features/games/components/runners/AlternatingTapsGame.js';
import { TargetCatchGame } from '../../features/games/components/runners/TargetCatchGame.js';
import { MiniMazeGame } from '../../features/games/components/runners/MiniMazeGame.js';
import { WordUnscrambleGame } from '../../features/games/components/runners/WordUnscrambleGame.js';
import { MelodyRecallGame } from '../../features/games/components/runners/MelodyRecallGame.js';
import { MathSprintGame } from '../../features/games/components/runners/MathSprintGame.js';
import { WarmObjectRecallGame } from '../../features/games/components/runners/WarmObjectRecallGame.js';
import { SpotDifferenceGame } from '../../features/games/components/runners/SpotDifferenceGame.js';
import { SymbolHarmonyGame } from '../../features/games/components/runners/SymbolHarmonyGame.js';
import { HouseholdRiddlesGame } from '../../features/games/components/runners/HouseholdRiddlesGame.js';
import { EverydayHelpersGame } from '../../features/games/components/runners/EverydayHelpersGame.js';

import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Sparkles,
} from 'lucide-react';

export const MindGames: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const { preferences } = useAccessibility();
  const patientUid = getEffectivePatientId(currentUser);

  // Curated Lobby State
  const [showMoreActivities, setShowMoreActivities] = useState(false);
  const [allGames, setAllGames] = useState<GameItem[]>([]);
  const [history, setHistory] = useState<GameSessionRecord[]>([]);

  // Pacing & Difficulty State
  const [currentDifficulty, setCurrentDifficulty] = useState<GameDifficulty>('Gentle');
  const [currentPacing, setCurrentPacing] = useState<GamePacing>('balanced');

  // Active Game State
  const [activeGame, setActiveGame] = useState<GameItem | null>(null);
  const [activeAdaptedParams, setActiveAdaptedParams] = useState<GameAdaptiveParameters | undefined>(undefined);
  const [pendingRunMetrics, setPendingRunMetrics] = useState<GameRunMetrics | undefined>(undefined);
  const [pendingSessionFeedback, setPendingSessionFeedback] = useState<GamePatientFeedback | undefined>(undefined);
  const [adaptiveAcknowledgment, setAdaptiveAcknowledgment] = useState<string | null>(null);
  const [activeHintsUsed, setActiveHintsUsed] = useState(0);
  const [hintSignal, setHintSignal] = useState(0);
  const [pauseCount, setPauseCount] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showCelebration, setShowCelebration] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  // Phase 3.20: Cognitive Accessibility State (Help Reorientation & Exit Confirmation)
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showExitConfirmation, setShowExitConfirmation] = useState(false);

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Load initial catalogue, pacing preference, and history, plus sync from Firestore
  useEffect(() => {
    const games = GamesService.getAllGames();
    setAllGames(games);
    setHistory(GamesService.getHistory(patientUid));
    setCurrentDifficulty(GamesService.getDifficultyPreference(patientUid));
    setCurrentPacing(GamesService.getGamePacing(patientUid));

    // Connect remote sync with conflict protection and pending sync queue
    AdaptiveDifficultyService.syncPendingProfile(patientUid);
    AdaptiveDifficultyService.syncProfileFromFirestore(patientUid).then((synced) => {
      if (synced && synced.currentDifficulty) {
        setCurrentDifficulty(synced.currentDifficulty);
        setCurrentPacing(synced.pacing);
      }
    });
    AdaptiveDifficultyService.syncAllGameProfilesFromFirestore(patientUid);

    GamesService.syncHistoryFromFirestore(patientUid).then((cloudHistory) => {
      if (cloudHistory && cloudHistory.length > 0) {
        setHistory(cloudHistory);
      }
    });

    const unsubscribe = subscribeToDataChanges(({ module, patientId: changedId }) => {
      if (changedId === patientUid && (module === 'games' || module === 'all')) {
        setHistory(GamesService.getHistory(patientUid));
        if (!activeGame) {
          setCurrentDifficulty(GamesService.getDifficultyPreference(patientUid));
          setCurrentPacing(GamesService.getGamePacing(patientUid));
        }
      }
    });

    // Check for direct activity deep-link via query parameter (?game=...)
    const targetGameId = searchParams.get('game') || searchParams.get('activity');
    if (targetGameId) {
      const found = GamesService.getGameById(targetGameId);
      if (found) {
        const gameProfile = AdaptiveDifficultyService.getGameProfile(patientUid, found.id);
        const adapted = GamesService.getAdaptedParametersForGame(
          patientUid,
          found.id,
          gameProfile.currentDifficulty
        );
        setActiveGame(found);
        setCurrentDifficulty(gameProfile.currentDifficulty);
        setCurrentPacing(gameProfile.pacing);
        setActiveAdaptedParams(adapted);
        setPendingRunMetrics(undefined);
        setActiveHintsUsed(0);
    setHintSignal(0);
        setPauseCount(0);
        setElapsedSeconds(0);
        setIsPaused(false);
        setShowCelebration(false);
        setShowExitConfirmation(false);
        setShowHelpModal(false);
        setActiveSessionId(`sess_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`);
      }
    }

    return () => unsubscribe();
  }, [patientUid, searchParams]);

  // Clean up timer & speech on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      SpeechService.cancelSpeech();
    };
  }, []);

  // Timer runner for active game
  useEffect(() => {
    if (activeGame && !isPaused && !showCelebration) {
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeGame, isPaused, showCelebration]);

  const handleStartGame = (game: GameItem) => {
    const gameProfile = AdaptiveDifficultyService.getGameProfile(patientUid, game.id);
    const adapted = GamesService.getAdaptedParametersForGame(
      patientUid,
      game.id,
      gameProfile.currentDifficulty
    );
    setActiveGame(game);
    setCurrentDifficulty(gameProfile.currentDifficulty);
    setCurrentPacing(gameProfile.pacing);
    setActiveAdaptedParams(adapted);
    setPendingRunMetrics(undefined);
    setPendingSessionFeedback(undefined);
    setAdaptiveAcknowledgment(null);
    setActiveHintsUsed(0);
    setHintSignal(0);
    setPauseCount(0);
    setElapsedSeconds(0);
    setIsPaused(false);
    setShowCelebration(false);
    setShowExitConfirmation(false);
    setShowHelpModal(false);
    setActiveSessionId(`sess_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`);
  };

  const primaryGames = PRIMARY_PATIENT_GAME_IDS
    .map((id) => allGames.find((g) => g.id === id))
    .filter((g): g is GameItem => Boolean(g));

  const secondaryGames = SECONDARY_PATIENT_GAME_IDS
    .map((id) => allGames.find((g) => g.id === id))
    .filter((g): g is GameItem => Boolean(g));

  const dailyCompletedCount = GamesService.getDailyCount(history);

  const handleSurpriseMe = () => {
    if (primaryGames.length === 0) return;
    const recentHistory = history.length > 0 ? history : GamesService.getHistory(patientUid);
    const mostRecentGameId = recentHistory[0]?.gameId;
    const alternatives =
      mostRecentGameId && primaryGames.length > 1
        ? primaryGames.filter((g) => g.id !== mostRecentGameId)
        : primaryGames;
    const pool = alternatives.length > 0 ? alternatives : primaryGames;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    handleStartGame(chosen);
  };

  const handlePacingChange = (pacing: GamePacing) => {
    setCurrentPacing(pacing);
    GamesService.setGamePacing(patientUid, pacing);
    const diff = GamesService.getDifficultyPreference(patientUid);
    setCurrentDifficulty(diff);
  };

  // Phase 3.20: User requests to exit active game
  const handleRequestExit = () => {
    // If user has substantial engagement (>= 15s) or has action confirmations enabled with active engagement (>= 5s), prompt politely
    if (activeGame && (elapsedSeconds >= 15 || (preferences?.requireActionConfirmations && elapsedSeconds >= 5))) {
      setShowExitConfirmation(true);
    } else {
      performExitGame();
    }
  };

  // Execute clean exit and record progress neutrally without shame or penalty
  const performExitGame = () => {
    SpeechService.cancelSpeech();
    setShowExitConfirmation(false);
    setShowHelpModal(false);
    if (activeGame && elapsedSeconds >= 10) {
      GamesService.recordSession(patientUid, {
        id: activeSessionId || undefined,
        gameId: activeGame.id,
        gameTitle: activeGame.title,
        category: activeGame.category,
        difficulty: currentDifficulty,
        pacing: currentPacing,
        date: getDeviceLocalCalendarDate(),
        durationSeconds: elapsedSeconds,
        completed: false,
        completionStatus: 'incomplete',
        patientFeedback: pendingSessionFeedback,
        hintsUsed: activeHintsUsed,
        pauseCount,
      });
      setHistory(GamesService.getHistory(patientUid));
    }
    setActiveGame(null);
    setActiveAdaptedParams(undefined);
    setPendingRunMetrics(undefined);
    setPendingSessionFeedback(undefined);
    setActiveHintsUsed(0);
    setHintSignal(0);
    setPauseCount(0);
    setIsPaused(false);
    setActiveSessionId(null);
    setElapsedSeconds(0);
  };

  const handleRestartGame = () => {
    if (activeGame) {
      const gp = AdaptiveDifficultyService.getGameProfile(patientUid, activeGame.id);
      const nextParams = GamesService.getAdaptedParametersForGame(
        patientUid,
        activeGame.id,
        gp.currentDifficulty
      );
      setCurrentDifficulty(gp.currentDifficulty);
      setCurrentPacing(gp.pacing);
      setActiveAdaptedParams(nextParams);
    }
    setPendingRunMetrics(undefined);
    setPendingSessionFeedback(undefined);
    setActiveHintsUsed(0);
    setHintSignal(0);
    setPauseCount(0);
    setElapsedSeconds(0);
    setIsPaused(false);
    setShowCelebration(false);
    setShowExitConfirmation(false);
    setActiveSessionId(`sess_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`);
  };

  const handleGameComplete = (metrics?: GameRunMetrics) => {
    setPendingRunMetrics(metrics);
    if (typeof metrics?.hintsUsed === 'number') {
      setActiveHintsUsed((prev) => Math.max(prev, metrics.hintsUsed || 0));
    }
    setShowCelebration(true);
  };

  const handleInRunnerFeedback = (fb: GamePatientFeedback) => {
    setPendingSessionFeedback(fb);
    if (fb === 'I need help') {
      setActiveHintsUsed((h) => h + 1);
    }
    if (fb === 'I want a break' || fb === 'I need a break.') {
      setPauseCount((c) => c + 1);
      setIsPaused(true);
    }
  };

  const recordCompletedActiveGame = (feedback?: GamePatientFeedback) => {
    if (!activeGame) return null;
    const earnedXp = currentPacing === 'calm' ? 30 : currentPacing === 'agile' ? 50 : 40;
    const totalHints = Math.max(activeHintsUsed, pendingRunMetrics?.hintsUsed || 0);
    const effectiveFeedback = feedback ?? pendingSessionFeedback;

    const savedRecord = GamesService.recordSession(patientUid, {
      id: activeSessionId || undefined,
      gameId: activeGame.id,
      gameTitle: activeGame.title,
      category: activeGame.category,
      difficulty: currentDifficulty,
      pacing: currentPacing,
      earnedXp,
      date: getDeviceLocalCalendarDate(),
      durationSeconds: elapsedSeconds,
      completed: true,
      completionStatus: 'completed',
      patientFeedback: effectiveFeedback,
      hintsUsed: totalHints,
      pauseCount,
      score: pendingRunMetrics?.score,
      correctAnswers: pendingRunMetrics?.correctAnswers,
      incorrectAnswers: pendingRunMetrics?.incorrectAnswers,
      attempts: pendingRunMetrics?.attempts,
      mistakesCount: pendingRunMetrics?.mistakesCount,
      accuracy: pendingRunMetrics?.accuracy,
      reactionTimeMs: pendingRunMetrics?.reactionTimeMs,
      mechanicMode: pendingRunMetrics?.mechanicMode || activeAdaptedParams?.mechanics?.mode,
      appliedMechanics:
        pendingRunMetrics?.appliedMechanics ||
        activeAdaptedParams?.mechanics?.appliedMechanicsSummary,
    });

    const latestSaved = GamesService.getHistory(patientUid).find(
      (s) => s.gameId === activeGame.id
    );
    if (latestSaved?.patientAcknowledgment) {
      setAdaptiveAcknowledgment(latestSaved.patientAcknowledgment);
    }
    void savedRecord;

    setHistory(GamesService.getHistory(patientUid));
    setActiveSessionId(null);
    setPendingRunMetrics(undefined);
    setPendingSessionFeedback(undefined);
    setActiveHintsUsed(0);
    setHintSignal(0);
    setPauseCount(0);

    const updatedGameProfile = AdaptiveDifficultyService.getGameProfile(patientUid, activeGame.id);
    setCurrentDifficulty(updatedGameProfile.currentDifficulty);
    setCurrentPacing(updatedGameProfile.pacing);
    return updatedGameProfile;
  };

  const handlePlayAgainSession = (feedback?: GamePatientFeedback) => {
    recordCompletedActiveGame(feedback);
    setShowCelebration(false);
    handleRestartGame();
  };

  const handleFinishSession = (feedback?: GamePatientFeedback) => {
    recordCompletedActiveGame(feedback);
    setShowCelebration(false);
    setActiveGame(null);
    setActiveAdaptedParams(undefined);
  };

  // Stage 4: Curated lobby lists use existing GAME_CATALOGUE metadata without duplicating definitions

  return (
    <div className="pb-28 pt-4 px-4 max-w-2xl mx-auto space-y-5 animate-fadeIn">
      {/* Active Game Mode */}
      {activeGame ? (
        <div className="space-y-4 animate-fadeIn">
          {/* In-Game Header with Predictable Exit & Help */}
          <GameHeader
            game={activeGame}
            currentDifficulty={currentDifficulty}
            onChangeDifficulty={(diff) => {
              setCurrentDifficulty(diff);
              const targetId = activeGame.id;
              GamesService.setDifficultyPreference(patientUid, diff, targetId);
              setActiveAdaptedParams(
                GamesService.getAdaptedParametersForGame(patientUid, targetId, diff)
              );
            }}
            isPaused={isPaused}
            onTogglePause={() => {
              if (!isPaused) setPauseCount((c) => c + 1);
              setIsPaused(!isPaused);
            }}
            onRestart={handleRestartGame}
            onExit={handleRequestExit}
            elapsedSeconds={elapsedSeconds}
            onHelp={() => setShowHelpModal(true)}
          />

          {/* In-Game Asha Companion */}
          <AshaGameCompanion
            instructions={
              t(`game.${activeGame.id}.instructions`) !== `game.${activeGame.id}.instructions`
                ? t(`game.${activeGame.id}.instructions`)
                : activeGame.instructions
            }
            gameTitle={t(`game.${activeGame.id}.title`) || activeGame.title}
            difficulty={currentDifficulty}
            hint={t('games.default_hint')}
            onTakeBreak={() => {
              setPauseCount((c) => c + 1);
              setIsPaused(true);
            }}
            onNeedHelp={() => {
              setHintSignal((s) => s + 1);
            }}
            onFeedback={handleInRunnerFeedback}
          />

          {adaptiveAcknowledgment && !isPaused && (
            <div
              data-testid="adaptive-feedback-acknowledgment"
              className="px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-semibold text-emerald-900 text-center"
            >
              {adaptiveAcknowledgment}
            </div>
          )}

          {isPaused && (
            <div
              data-testid="game-paused-calm-card"
              className="bg-white rounded-3xl p-6 border border-purple-200 shadow-soft-purple text-center space-y-4"
            >
              <p className="text-lg font-extrabold text-saksham-darkText">
                Take a peaceful break
              </p>
              <p className="text-sm text-purple-900 font-medium">
                Your game progress is safely saved. Resume whenever you feel ready.
              </p>
              <button
                type="button"
                onClick={() => setIsPaused(false)}
                className="px-6 py-3 min-h-[48px] rounded-2xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-sm transition cursor-pointer"
              >
                Resume Game
              </button>
            </div>
          )}

          {/* Interactive Game Runner Selection */}
          <ErrorBoundary compact onReset={performExitGame}>
            <div key={activeSessionId || activeGame.id} className={isPaused ? 'hidden' : 'pt-1'}>
              {/* Existing 7 Game Runners */}
              {activeGame.id === 'game-matching' && (
                <CardMatchingGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                  hintSignal={hintSignal}
                />
              )}

              {activeGame.id === 'game-daily-sequence' && (
                <DailySequenceGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                  hintSignal={hintSignal}
                />
              )}

              {activeGame.id === 'game-visual-search' && (
                <VisualSearchGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                  hintSignal={hintSignal}
                />
              )}

              {activeGame.id === 'game-pattern-completion' && (
                <PatternMatchGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                />
              )}

              {activeGame.id === 'game-word-garden' && (
                <WordGardenGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                />
              )}

              {activeGame.id === 'game-room-memory' && (
                <RoomMemoryActivity
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                />
              )}

              {activeGame.id === 'game-loved-ones-cues' && (
                <LovedOnesMemoryGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  patientId={patientUid}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                  hintSignal={hintSignal}
                />
              )}

              {/* Legacy & Musical Sequence Runners */}
              {(activeGame.id === 'game-color-sequence' ||
                activeGame.id === 'game-melody-sequence') && (
                <ColorSequenceGame
                  difficulty={currentDifficulty}
                  pacing={currentPacing}
                  adaptiveParams={activeAdaptedParams}
                  variant={activeGame.id === 'game-melody-sequence' ? 'melody_bells' : 'color_pads'}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                  hintSignal={hintSignal}
                />
              )}

              {/* Dedicated Runners for the Remaining 5 Catalogue Activities */}
              {activeGame.id === 'game-objects-recall' && (
                <WarmObjectRecallGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                  hintSignal={hintSignal}
                />
              )}

              {activeGame.id === 'game-spot-difference' && (
                <SpotDifferenceGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                />
              )}

              {activeGame.id === 'game-symbol-matching' && (
                <SymbolHarmonyGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                />
              )}

              {activeGame.id === 'game-object-riddles' && (
                <HouseholdRiddlesGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                />
              )}

              {activeGame.id === 'game-household-uses' && (
                <EverydayHelpersGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                  hintSignal={hintSignal}
                />
              )}

              {activeGame.id === 'game-shape-match' && (
                <ShapeMatchGame
                  difficulty={currentDifficulty}
                  pacing={currentPacing}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                />
              )}

              {activeGame.id === 'game-alternating-taps' && (
                <AlternatingTapsGame
                  difficulty={currentDifficulty}
                  pacing={currentPacing}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                />
              )}

              {activeGame.id === 'game-target-catch' && (
                <TargetCatchGame
                  difficulty={currentDifficulty}
                  pacing={currentPacing}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                />
              )}

              {activeGame.id === 'game-mini-maze' && (
                <MiniMazeGame
                  difficulty={currentDifficulty}
                  pacing={currentPacing}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                />
              )}

              {activeGame.id === 'game-word-unscramble' && (
                <WordUnscrambleGame
                  difficulty={currentDifficulty}
                  pacing={currentPacing}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                />
              )}

              {activeGame.id === 'game-melody-recall' && (
                <MelodyRecallGame
                  difficulty={currentDifficulty}
                  pacing={currentPacing}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                />
              )}

              {activeGame.id === 'game-math-sprint' && (
                <MathSprintGame
                  difficulty={currentDifficulty}
                  pacing={currentPacing}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                />
              )}

              {/* Fallback safety runner only if an external unknown ID is opened */}
              {![
                'game-matching',
                'game-daily-sequence',
                'game-visual-search',
                'game-pattern-completion',
                'game-word-garden',
                'game-room-memory',
                'game-loved-ones-cues',
                'game-color-sequence',
                'game-melody-sequence',
                'game-objects-recall',
                'game-spot-difference',
                'game-symbol-matching',
                'game-object-riddles',
                'game-household-uses',
                'game-shape-match',
                'game-alternating-taps',
                'game-target-catch',
                'game-mini-maze',
                'game-word-unscramble',
                'game-melody-recall',
                'game-math-sprint',
              ].includes(activeGame.id) && (
                <CardMatchingGame
                  difficulty={currentDifficulty}
                  adaptiveParams={activeAdaptedParams}
                  onComplete={handleGameComplete}
                  onRequestHint={() => setActiveHintsUsed((h) => h + 1)}
                />
              )}
            </div>
          </ErrorBoundary>

          {/* Gentle Completion Modal */}
          {showCelebration && (
            <GameSessionFeedbackModal
              game={activeGame}
              difficulty={currentDifficulty}
              elapsedSeconds={elapsedSeconds}
              runMetrics={pendingRunMetrics}
              hintsUsed={activeHintsUsed}
              onPlayAgain={handlePlayAgainSession}
              onFinish={handleFinishSession}
            />
          )}

          {/* Phase 3.20: Exit Confirmation Dialog */}
          {showExitConfirmation && (
            <div
              className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-exit-title"
            >
              <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 border border-purple-200 shadow-2xl space-y-4 text-center">
                <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto shadow-2xs">
                  <ArrowLeft className="w-7 h-7" aria-hidden="true" />
                </div>
                <h3 id="confirm-exit-title" className="text-lg sm:text-xl font-bold text-saksham-darkText">
                  {t('games.confirm_exit_title') || 'Would you like to leave this game?'}
                </h3>
                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                  {t('games.confirm_exit_message') ||
                    'Your progress in this round will be saved. You can always come back anytime.'}
                </p>
                <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
                  <button
                    type="button"
                    onClick={() => setShowExitConfirmation(false)}
                    className="flex-1 py-3 px-5 min-h-[48px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm shadow-sm transition cursor-pointer focus:outline-none focus:ring-4 focus:ring-purple-300"
                  >
                    {t('games.continue_playing') || 'Continue playing'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExitConfirmation(false);
                      performExitGame();
                    }}
                    className="flex-1 py-3 px-5 min-h-[48px] rounded-2xl bg-lavender-100 hover:bg-lavender-200 text-purple-900 font-bold text-sm transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-300"
                  >
                    {t('games.leave_game') || 'Leave game'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Curated Calm Patient Lobby */
        <div className="space-y-6 animate-fadeIn">
          {/* Dignified Welcoming Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3.5">
              <button
                type="button"
                onClick={() => navigate('/patient')}
                className="p-3 rounded-2xl bg-white border border-purple-200 text-purple-700 hover:bg-purple-50 transition shadow-xs cursor-pointer min-h-[48px] min-w-[48px] flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-purple-400"
                aria-label="Back to Patient Home"
              >
                <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              </button>
              <div>
                <h1
                  className="text-2xl sm:text-3xl font-black text-saksham-darkText tracking-tight leading-none"
                  aria-label="Mind Games"
                >
                  {t('games.lets_play') || "Let's play"}
                </h1>
                <p className="text-xs sm:text-sm text-purple-900 font-medium mt-1">
                  {t('games.lets_play_subtitle') || 'Take your time. Choose something you enjoy.'}
                </p>
                <span className="sr-only">{t('games.subtitle')}</span>
              </div>
            </div>

            <button
              type="button"
              data-testid="surprise-me-btn"
              onClick={handleSurpriseMe}
              disabled={primaryGames.length === 0}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-bold shadow-xs transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-400 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Surprise Me</span>
            </button>
          </div>

          <p
            data-testid="daily-progress-summary"
            className="text-sm font-semibold text-purple-900 bg-lavender-50 border border-purple-200 rounded-2xl px-4 py-2.5 inline-block"
          >
            Today&apos;s Activities: {dailyCompletedCount} completed
          </p>

          {/* Screen-reader accessible pacing announcements preserved */}
          <div className="sr-only">
            {(['calm', 'balanced', 'agile'] as GamePacing[]).map((p) => {
              const pacingLabel =
                t(`games.pacing_${p}`) !== `games.pacing_${p}` ? t(`games.pacing_${p}`) : p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => handlePacingChange(p)}
                  aria-label={
                    t('games.set_pacing_aria') !== 'games.set_pacing_aria'
                      ? t('games.set_pacing_aria', { pacing: pacingLabel })
                      : `Set pacing to ${pacingLabel}`
                  }
                >
                  {pacingLabel}
                </button>
              );
            })}
          </div>

          {/* Primary 7 Curated Games */}
          <div
            data-testid="primary-games-grid"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            {primaryGames.map((game) => {
              const perGameProfile = AdaptiveDifficultyService.getGameProfile(patientUid, game.id);
              const completedCount = history.filter((h) => h.gameId === game.id && h.completed).length;
              return (
                <GameCard
                  key={game.id}
                  game={game}
                  adaptiveLevel={perGameProfile.currentDifficulty}
                  completedSessionsCount={completedCount}
                  onPlay={handleStartGame}
                />
              );
            })}
          </div>

          {/* Collapsible Explore More Activities Section (7 Secondary Games) */}
          {secondaryGames.length > 0 && (
            <div className="space-y-4 pt-2">
              <button
                type="button"
                data-testid="explore-more-activities-toggle"
                aria-expanded={showMoreActivities}
                onClick={() => setShowMoreActivities((prev) => !prev)}
                className="w-full py-3.5 px-5 min-h-[48px] rounded-2xl bg-white hover:bg-lavender-50 border border-purple-200 text-purple-900 font-bold text-sm flex items-center justify-between transition shadow-2xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-400"
              >
                <span>Explore More Activities</span>
                {showMoreActivities ? (
                  <ChevronUp className="w-5 h-5 text-purple-700" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-purple-700" aria-hidden="true" />
                )}
              </button>

              {showMoreActivities && (
                <div
                  data-testid="secondary-games-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fadeIn"
                >
                  {secondaryGames.map((game) => {
                    const perGameProfile = AdaptiveDifficultyService.getGameProfile(
                      patientUid,
                      game.id
                    );
                    const completedCount = history.filter(
                      (h) => h.gameId === game.id && h.completed
                    ).length;
                    return (
                      <GameCard
                        key={game.id}
                        game={game}
                        adaptiveLevel={perGameProfile.currentDifficulty}
                        completedSessionsCount={completedCount}
                        onPlay={handleStartGame}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Phase 3.20: Reorientation & Help Modal */}
      {showHelpModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reorientation-help-title"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 border border-purple-200 shadow-2xl space-y-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-lavender-100 text-purple-700 flex items-center justify-center mx-auto shadow-2xs">
              <HelpCircle className="w-7 h-7" aria-hidden="true" />
            </div>
            <h3 id="reorientation-help-title" className="text-lg sm:text-xl font-bold text-saksham-darkText">
              {t('games.reorientation_help_title') || 'Need Help Finding Your Way?'}
            </h3>
            <p className="text-xs sm:text-sm text-gray-700 leading-relaxed">
              {activeGame
                ? (t('games.reorientation_help_active') ||
                    "You're playing {gameTitle}. You can continue, ask for a hint, or return to the games screen."
                  ).replace('{gameTitle}', t(`game.${activeGame.id}.title`) || activeGame.title)
                : t('games.reorientation_help_landing') ||
                  "You're in the games section. You can choose a game to play or go back to Home."}
            </p>
            <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
              {activeGame ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowHelpModal(false)}
                    className="flex-1 py-3 px-5 min-h-[48px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm shadow-sm transition cursor-pointer focus:outline-none focus:ring-4 focus:ring-purple-300"
                  >
                    {t('games.continue_playing') || 'Continue playing'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowHelpModal(false);
                      performExitGame();
                    }}
                    className="flex-1 py-3 px-5 min-h-[48px] rounded-2xl bg-lavender-100 hover:bg-lavender-200 text-purple-900 font-bold text-sm transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-300"
                  >
                    {t('games.back_to_games') || 'Back to games'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowHelpModal(false)}
                    className="flex-1 py-3 px-5 min-h-[48px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm shadow-sm transition cursor-pointer focus:outline-none focus:ring-4 focus:ring-purple-300"
                  >
                    {t('games.got_it') || 'Got it'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowHelpModal(false);
                      navigate('/patient');
                    }}
                    className="flex-1 py-3 px-5 min-h-[48px] rounded-2xl bg-lavender-100 hover:bg-lavender-200 text-purple-900 font-bold text-sm transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-300"
                  >
                    {t('games.go_home') || 'Go home'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
