/**
 * SAKSHAM NEURO-CARE — PHASE 1 ADAPTIVE FEEDBACK & CAREGIVER OVERRIDE SUITE
 * Verifies:
 * 1. Patient feedback controls in CardMatchingGame, ColorSequenceGame (color_pads & melody_bells), and GameSessionFeedbackModal.
 * 2. Safe difficulty progression/regression (challenge feedback never forces instant jump; break pauses calmly & preserves state).
 * 3. Session idempotency (mid-game feedback + completion evaluates each sessionId exactly once).
 * 4. Backward compatibility with legacy feedback values.
 * 5. Caregiver difficulty override authorization (assigned caregiver allowed; unassigned/revoked/doctor/patient blocked).
 * 6. Persistence across reload, non-overwrite during active override, and Restore Automatic Adaptation.
 * 7. Actual gameplay parameter adaptation across all 21 catalogue games at Gentle, Moderate, and Stimulating.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { LanguageProvider } from '../context/LanguageContext.js';
import { AccessibilityProvider } from '../context/AccessibilityContext.js';
import { AdaptiveDifficultyService } from '../features/games/services/adaptiveDifficultyService.js';
import { GamesService, GAME_CATALOGUE } from '../features/games/services/gamesService.js';
import { resolveAdaptiveGameplay } from '../features/games/utils/adaptiveMechanics.js';
import {
  CaregiverService,
  DEFAULT_CAREGIVER_PERMISSIONS,
} from '../features/caregiver/services/caregiverService.js';
import { CaregiverObservationReport } from '../features/caregiver/components/CaregiverObservationReport.js';
import { CardMatchingGame } from '../features/games/components/runners/CardMatchingGame.js';
import { ColorSequenceGame } from '../features/games/components/runners/ColorSequenceGame.js';
import { GameSessionFeedbackModal } from '../features/games/components/GameSessionFeedbackModal.js';
import { AshaGameCompanion } from '../features/games/components/AshaGameCompanion.js';
import { DailySequenceGame } from '../features/games/components/runners/DailySequenceGame.js';
import { VisualSearchGame } from '../features/games/components/runners/VisualSearchGame.js';
import { SpeechService } from '../services/speechService.js';
import { MindGames } from '../pages/patient/MindGames.js';
import {
  formatDeviceDate,
  formatDeviceTime,
  getCalendarDaysDifference,
  getDeviceLocalCalendarDate,
  getDeviceTimeZone,
  getPreviousCalendarDate,
} from '../utils/dateUtils.js';
import { formatDate as formatI18nDate, formatTime as formatI18nTime } from '../i18n/interpolate.js';
import { GameDifficulty, UserProfile } from '../types/index.js';

const authState = vi.hoisted(() => ({
  user: null as UserProfile | null,
}));

vi.mock('../context/AuthContext.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../context/AuthContext.js')>();
  const makeCtx = () => ({
    currentUser: authState.user,
    firebaseUser: null,
    isAuthenticated: Boolean(authState.user),
    isLoading: false,
    authError: null,
    logout: vi.fn(),
    clearAuthError: vi.fn(),
    loginAsDemo: vi.fn(),
    loginWithEmail: vi.fn(),
    registerWithEmail: vi.fn(),
    sendPasswordReset: vi.fn(),
    refreshProfile: vi.fn(),
  });
  return {
    ...actual,
    useAuthSafe: () => makeCtx(),
    useAuth: () => makeCtx(),
  };
});

const ProvidersWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <BrowserRouter>
    <LanguageProvider>
      <AccessibilityProvider>{children}</AccessibilityProvider>
    </LanguageProvider>
  </BrowserRouter>
);

const renderWithProviders = (ui: React.ReactElement, user?: UserProfile | null) => {
  if (user !== undefined) {
    authState.user = user;
  }
  return render(ui, { wrapper: ProvidersWrapper });
};

describe('Phase 1: Patient Feedback, Safety, Caregiver Override & 21-Game Verification', () => {
  const patientId = 'patient-phase1-test';
  const caregiverId = 'caregiver-phase1-test';

  beforeEach(() => {
    window.localStorage.clear();
    CaregiverService.clearSimulatedRelationships();
    AdaptiveDifficultyService.resetProfile(patientId);
    authState.user = null;
    vi.clearAllMocks();
  });

  it('removes in-runner PatientGameFeedbackBar and renders simplified 3-choice completion modal with adaptive feedback propagation', () => {
    const { unmount: u1 } = renderWithProviders(
      <CardMatchingGame difficulty="Gentle" onComplete={vi.fn()} />
    );
    expect(screen.queryByTestId('patient-game-feedback-bar')).toBeNull();
    u1();

    const { unmount: u2 } = renderWithProviders(
      <ColorSequenceGame difficulty="Gentle" variant="color_pads" onComplete={vi.fn()} />
    );
    expect(screen.queryByTestId('patient-game-feedback-bar')).toBeNull();
    u2();

    const { unmount: u3 } = renderWithProviders(
      <ColorSequenceGame difficulty="Moderate" variant="melody_bells" onComplete={vi.fn()} />
    );
    expect(screen.queryByTestId('patient-game-feedback-bar')).toBeNull();
    u3();

    const onPlayAgain = vi.fn();
    const onFinish = vi.fn();
    renderWithProviders(
      <GameSessionFeedbackModal
        game={GAME_CATALOGUE[0]}
        difficulty="Gentle"
        elapsedSeconds={42}
        onPlayAgain={onPlayAgain}
        onFinish={onFinish}
      />
    );
    expect(screen.getByRole('button', { name: /Too easy/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Just right/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Too difficult/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /I need a break\./i })).toBeNull();
    expect(screen.queryByText(/Time spent enjoying/i)).toBeNull();
    expect(screen.queryByText(/42 seconds/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Too easy/i }));
    fireEvent.click(screen.getByRole('button', { name: /Play Again/i }));
    expect(onPlayAgain).toHaveBeenCalledWith('This is too easy.');

    fireEvent.click(screen.getByRole('button', { name: /Too difficult/i }));
    fireEvent.click(screen.getByRole('button', { name: /Back to Games/i }));
    expect(onFinish).toHaveBeenCalledWith('This is too difficult.');
  });

  it('treats challenge feedback as a gradual signal (never instant jump), supports gentle step-down, and preserves backward compatibility', () => {
    const gameId = 'game-matching';

    // Single session with "Make it more challenging." must NOT force an immediate level jump
    const s1 = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId,
      sessionId: 'sess-c1',
      completed: true,
      accuracy: 0.95,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 30,
      patientFeedback: 'Make it more challenging.',
    });
    expect(s1.profile.currentDifficulty).toBe('Gentle');
    expect(s1.difficultyAdjustment).toBe('unchanged');

    // Second comfortable session still holds at Gentle (sessionsToIncrease = 3)
    const s2 = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId,
      sessionId: 'sess-c2',
      completed: true,
      accuracy: 0.96,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 28,
      patientFeedback: 'This is too easy.',
    });
    expect(s2.profile.currentDifficulty).toBe('Gentle');
    expect(s2.difficultyAdjustment).toBe('unchanged');

    // Third comfortable session completes threshold (sessionsToIncrease = 3) -> steps up gently to Moderate
    const s3Up = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId,
      sessionId: 'sess-c3-up',
      completed: true,
      accuracy: 0.96,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 26,
      patientFeedback: 'This is too easy.',
    });
    expect(s3Up.profile.currentDifficulty).toBe('Moderate');
    expect(s3Up.difficultyAdjustment).toBe('increased');

    // "This is too difficult." gently steps back down to Gentle
    const s3 = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId,
      sessionId: 'sess-c3',
      completed: true,
      accuracy: 0.65,
      mistakesCount: 2,
      hintsUsedCount: 1,
      durationSeconds: 50,
      patientFeedback: 'This is too difficult.',
    });
    expect(s3.profile.currentDifficulty).toBe('Gentle');
    expect(s3.difficultyAdjustment).toBe('decreased');

    // Backward compatibility with legacy feedback values
    const legacyEasy1 = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-word-garden',
      sessionId: 'sess-leg-1',
      completed: true,
      accuracy: 0.92,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 25,
      patientFeedback: 'Too easy',
    });
    expect(legacyEasy1.profile.currentDifficulty).toBe('Gentle');
    const legacyEasy2 = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-word-garden',
      sessionId: 'sess-leg-2',
      completed: true,
      accuracy: 0.92,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 25,
      patientFeedback: 'Too easy',
    });
    expect(legacyEasy2.profile.currentDifficulty).toBe('Gentle');
    const legacyEasy3 = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-word-garden',
      sessionId: 'sess-leg-3',
      completed: true,
      accuracy: 0.92,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 25,
      patientFeedback: 'Too easy',
    });
    expect(legacyEasy3.profile.currentDifficulty).toBe('Moderate');

    const legacyHard = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-word-garden',
      sessionId: 'sess-leg-4',
      completed: true,
      accuracy: 0.7,
      mistakesCount: 1,
      hintsUsedCount: 0,
      durationSeconds: 40,
      patientFeedback: 'Too difficult',
    });
    expect(legacyHard.profile.currentDifficulty).toBe('Gentle');
  });

  it('produces modest next-round parameter changes on Too easy, holds on Just right, eases on Too difficult, and blocks increase during struggle', () => {
    AdaptiveDifficultyService.resetProfile(patientId);
    // 1. "Too easy" on comfortable session -> modest within-level parameter increase (no abrupt jump to Stimulating)
    const beforeParams = AdaptiveDifficultyService.getAdaptedGameParameters(
      patientId,
      'game-matching',
      'Gentle'
    );
    expect(beforeParams.itemCount).toBe(3);
    expect(beforeParams.memorizationDelayMs).toBe(1600);

    const tooEasyOutcome = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-matching',
      sessionId: 'stage1-too-easy-1',
      completed: true,
      accuracy: 0.95,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 25,
      patientFeedback: 'This is too easy.',
    });
    expect(tooEasyOutcome.profile.currentDifficulty).toBe('Gentle');
    expect(tooEasyOutcome.metadata.tier).toBe(2);
    expect(tooEasyOutcome.adaptedParams.itemCount).toBe(4);
    expect(tooEasyOutcome.adaptedParams.memorizationDelayMs).toBe(1350);
    expect(tooEasyOutcome.patientAcknowledgment).toMatch(/slightly livelier/i);

    // 2. "Just right" maintains current challenge and tier
    const justRightOutcome = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-matching',
      sessionId: 'stage1-just-right-1',
      completed: true,
      accuracy: 0.78,
      mistakesCount: 1,
      hintsUsedCount: 0,
      durationSeconds: 32,
      patientFeedback: 'Just right',
    });
    expect(justRightOutcome.profile.currentDifficulty).toBe('Gentle');
    expect(justRightOutcome.metadata.tier).toBe(2);
    expect(justRightOutcome.patientAcknowledgment).toMatch(/comfortable pace/i);

    // 3. "Too difficult" gently reduces tier/increases assistance
    const tooDiffOutcome = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-matching',
      sessionId: 'stage1-too-diff-1',
      completed: true,
      accuracy: 0.65,
      mistakesCount: 2,
      hintsUsedCount: 1,
      durationSeconds: 45,
      patientFeedback: 'This is too difficult.',
    });
    expect(tooDiffOutcome.profile.currentDifficulty).toBe('Gentle');
    expect(tooDiffOutcome.metadata.tier).toBe(0);
    expect(tooDiffOutcome.adaptedParams.itemCount).toBe(3);
    expect(tooDiffOutcome.adaptedParams.assistiveHintsEnabled).toBe(true);
    expect(tooDiffOutcome.patientAcknowledgment).toMatch(/extra gentle/i);

    // 4. Struggle protection: "Make it more challenging." during struggle MUST NOT increase tier or difficulty
    const struggleOutcome = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-visual-search',
      sessionId: 'stage1-struggle-1',
      completed: true,
      accuracy: 0.4,
      mistakesCount: 4,
      hintsUsedCount: 1,
      durationSeconds: 50,
      patientFeedback: 'Make it more challenging.',
    });
    expect(struggleOutcome.profile.currentDifficulty).toBe('Gentle');
    expect(struggleOutcome.metadata.tier).toBe(0);
    expect(struggleOutcome.adaptedParams.distractorCount).toBe(4);
    expect(struggleOutcome.patientAcknowledgment).toMatch(/calm and steady/i);
  });

  it('prevents duplicate session evaluation when the same sessionId is evaluated repeatedly', () => {
    const gameId = 'game-color-sequence';
    const first = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId,
      sessionId: 'dup-sess-1',
      completed: true,
      accuracy: 0.95,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 20,
      patientFeedback: 'Make it more challenging.',
    });
    expect(first.profile.consecutiveComfortableSessions).toBe(1);

    // Repeating the same sessionId must NOT increment consecutiveComfortableSessions or jump difficulty
    const duplicate = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId,
      sessionId: 'dup-sess-1',
      completed: true,
      accuracy: 0.95,
      mistakesCount: 0,
      hintsUsedCount: 0,
      durationSeconds: 20,
      patientFeedback: 'Make it more challenging.',
    });
    expect(duplicate.profile.consecutiveComfortableSessions).toBe(1);
    expect(duplicate.profile.currentDifficulty).toBe('Gentle');
    expect(duplicate.difficultyAdjustment).toBe('unchanged');
  });

  it('pauses calmly on "I need a break." in MindGames without failing or decreasing difficulty and preserves runner state', async () => {
    const patientUser: UserProfile = {
      uid: patientId,
      displayName: 'Sunita',
      email: 'sunita@test.local',
      role: 'patient',
    };

    renderWithProviders(<MindGames />, patientUser);

    // Launch Card Matching game
    const playButtons = screen.getAllByRole('button', { name: /Play|Start/i });
    fireEvent.click(playButtons[0]);

    await waitFor(() => {
      expect(screen.getByTestId('asha-game-companion')).toBeTruthy();
    });

    // Simplified Asha companion omits redundant Explain Simply button & header omits ticking 0:00 clock
    expect(screen.queryByTestId('game-explain-simply-btn')).toBeNull();
    expect(screen.queryByTestId('patient-game-feedback-bar')).toBeNull();
    expect(screen.queryByText(/^0:00$/)).toBeNull();

    // Click "Take a Break" in AshaGameCompanion
    fireEvent.click(screen.getByRole('button', { name: /break/i }));

    await waitFor(() => {
      expect(screen.getByTestId('game-paused-calm-card')).toBeTruthy();
    });

    // Should NOT have recorded any failed/completed session or decreased difficulty
    expect(GamesService.getHistory(patientId).length).toBe(0);
    expect(AdaptiveDifficultyService.getGameProfile(patientId, 'game-matching').currentDifficulty).toBe('Gentle');

    // Resume preserves the active game runner
    fireEvent.click(
      within(screen.getByTestId('game-paused-calm-card')).getByRole('button', {
        name: /Resume Game/i,
      })
    );
    await waitFor(() => {
      expect(screen.queryByTestId('game-paused-calm-card')).toBeNull();
    });
  });

  it('enforces caregiver authorization for difficulty overrides, persists across reload, blocks auto-overwrite, and restores automatic adaptation', async () => {
    const gameId = 'game-matching';
    GamesService.recordSession(patientId, {
      id: 'seed-session-1',
      gameId,
      gameTitle: 'Memory Match',
      category: 'memory',
      difficulty: 'Gentle',
      date: '2026-12-10',
      durationSeconds: 30,
      completed: true,
      accuracy: 0.9,
      mistakesCount: 0,
    });

    // 1. Unassigned caregiver MUST be rejected for both override & restore
    await expect(
      AdaptiveDifficultyService.setCaregiverDifficultyOverride({
        patientId,
        gameId,
        targetDifficulty: 'Moderate',
        caregiverId: 'unassigned-caregiver',
      })
    ).rejects.toThrow(/Unauthorized/i);
    await expect(
      AdaptiveDifficultyService.restoreAutomaticAdaptation({
        patientId,
        gameId,
        caregiverId: 'unassigned-caregiver',
      })
    ).rejects.toThrow(/Unauthorized/i);

    // 2. Patient self-override MUST be rejected for both override & restore
    await expect(
      AdaptiveDifficultyService.setCaregiverDifficultyOverride({
        patientId,
        gameId,
        targetDifficulty: 'Stimulating',
        caregiverId: patientId,
      })
    ).rejects.toThrow(/Unauthorized/i);
    await expect(
      AdaptiveDifficultyService.restoreAutomaticAdaptation({
        patientId,
        gameId,
        caregiverId: patientId,
      })
    ).rejects.toThrow(/Unauthorized/i);

    // 2b. Revoked and pending relationships MUST be rejected
    CaregiverService.setSimulatedRelationship(caregiverId, patientId, 'revoked');
    await expect(
      AdaptiveDifficultyService.setCaregiverDifficultyOverride({
        patientId,
        gameId,
        targetDifficulty: 'Moderate',
        caregiverId,
      })
    ).rejects.toThrow(/Unauthorized/i);
    await expect(
      AdaptiveDifficultyService.restoreAutomaticAdaptation({
        patientId,
        gameId,
        caregiverId,
      })
    ).rejects.toThrow(/Unauthorized/i);

    CaregiverService.setSimulatedRelationship(caregiverId, patientId, 'pending');
    await expect(
      AdaptiveDifficultyService.setCaregiverDifficultyOverride({
        patientId,
        gameId,
        targetDifficulty: 'Moderate',
        caregiverId,
      })
    ).rejects.toThrow(/Unauthorized/i);

    // 2c. Production session (non-test, non-demo) with null auth.currentUser MUST reject caller-supplied caregiverId
    CaregiverService.setSimulatedRelationship(
      caregiverId,
      patientId,
      'active',
      DEFAULT_CAREGIVER_PERMISSIONS
    );
    const prevVitest = process.env.VITEST;
    try {
      delete process.env.VITEST;
      await expect(
        AdaptiveDifficultyService.setCaregiverDifficultyOverride({
          patientId,
          gameId,
          targetDifficulty: 'Moderate',
          caregiverId,
        })
      ).rejects.toThrow(/Unauthorized/i);
      await expect(
        AdaptiveDifficultyService.restoreAutomaticAdaptation({
          patientId,
          gameId,
          caregiverId,
        })
      ).rejects.toThrow(/Unauthorized/i);
    } finally {
      if (prevVitest !== undefined) process.env.VITEST = prevVitest;
    }

    // 3. Assigned active caregiver succeeds
    CaregiverService.setSimulatedRelationship(
      caregiverId,
      patientId,
      'active',
      DEFAULT_CAREGIVER_PERMISSIONS
    );

    const overridden = await AdaptiveDifficultyService.setCaregiverDifficultyOverride({
      patientId,
      gameId,
      targetDifficulty: 'Stimulating',
      caregiverId,
    });
    expect(overridden.currentDifficulty).toBe('Stimulating');
    expect(overridden.isManualOverride).toBe(true);
    expect(overridden.overrideBy).toBe(caregiverId);

    // 4. Persists across memory cache clear / simulated reload
    AdaptiveDifficultyService.clearMemoryCache(patientId);
    const reloaded = AdaptiveDifficultyService.getGameProfile(patientId, gameId);
    expect(reloaded.currentDifficulty).toBe('Stimulating');
    expect(reloaded.isManualOverride).toBe(true);

    // 5. Automatic evaluation must NOT overwrite active manual override
    const autoAttempt = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId,
      sessionId: 'auto-during-override',
      completed: true,
      accuracy: 0.4,
      mistakesCount: 5,
      hintsUsedCount: 3,
      durationSeconds: 60,
      patientFeedback: 'This is too difficult.',
    });
    expect(autoAttempt.profile.currentDifficulty).toBe('Stimulating');
    expect(autoAttempt.profile.isManualOverride).toBe(true);
    expect(autoAttempt.difficultyAdjustment).toBe('unchanged');

    // 6. UI in CaregiverObservationReport shows Caregiver Override badge & Restore Automatic Adaptation for assigned caregiver
    const caregiverUser: UserProfile = {
      uid: caregiverId,
      displayName: 'Priya Caregiver',
      email: 'priya@test.local',
      role: 'caregiver',
    };
    const { unmount } = renderWithProviders(
      <CaregiverObservationReport patientId={patientId} patientName="Sunita Sharma" />,
      caregiverUser
    );

    await waitFor(() => {
      expect(screen.getByTestId(`override-badge-${gameId}`)).toBeTruthy();
      expect(screen.getByRole('button', { name: /Restore Automatic Adaptation/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Restore Automatic Adaptation/i }));

    await waitFor(() => {
      const restored = AdaptiveDifficultyService.getGameProfile(patientId, gameId);
      expect(restored.isManualOverride).toBe(false);
    });
    unmount();

    // 7. Doctor account must NOT see editable override controls
    const doctorUser: UserProfile = {
      uid: 'doctor-1',
      displayName: 'Dr. Rao',
      email: 'rao@test.local',
      role: 'doctor',
    };
    renderWithProviders(
      <CaregiverObservationReport patientId={patientId} patientName="Sunita Sharma" />,
      doctorUser
    );
    expect(screen.queryByRole('button', { name: /Restore Automatic Adaptation/i })).toBeNull();
    expect(screen.queryByText(/Caregiver Difficulty Control/i)).toBeNull();
  });

  it('verifies actual gameplay parameter differentiation across Gentle, Moderate, and Stimulating for all 21 games', () => {
    expect(GAME_CATALOGUE.length).toBe(21);
    const levels: GameDifficulty[] = ['Gentle', 'Moderate', 'Stimulating'];

    for (const game of GAME_CATALOGUE) {
      const paramsByLevel = levels.map((lvl) =>
        AdaptiveDifficultyService.getAdaptedGameParameters(patientId, game.id, lvl)
      );
      const resolvedByLevel = levels.map((lvl, idx) =>
        resolveAdaptiveGameplay(lvl, paramsByLevel[idx])
      );

      const [gentleParams, , stimParams] = paramsByLevel;
      const [gentle, , stimulating] = resolvedByLevel;

      // Actual gameplay complexity/parameters must genuinely change across levels, not just the label
      expect(gentle.mechanics.mode).not.toBe(stimulating.mechanics.mode);
      expect(gentleParams.assistiveHintsEnabled).toBe(true);
      expect(stimParams.assistiveHintsEnabled).toBe(false);

      const gentleSig = JSON.stringify({
        items: gentleParams.itemCount,
        distractors: gentleParams.distractorCount,
        grid: gentleParams.gridSize,
        delay: gentleParams.memorizationDelayMs,
        sim: gentle.mechanics.distractorSimilarity,
        clues: gentle.mechanics.clueLevel,
        rule: gentle.mechanics.ruleComplexity,
      });
      const stimSig = JSON.stringify({
        items: stimParams.itemCount,
        distractors: stimParams.distractorCount,
        grid: stimParams.gridSize,
        delay: stimParams.memorizationDelayMs,
        sim: stimulating.mechanics.distractorSimilarity,
        clues: stimulating.mechanics.clueLevel,
        rule: stimulating.mechanics.ruleComplexity,
      });
      expect(gentleSig).not.toBe(stimSig);
    }
  });

  it('curates the patient lobby to 7 primary games, keeps 7 secondary games collapsed initially, hides excluded games, and removes lobby clutter', () => {
    const patientUser: UserProfile = {
      uid: patientId,
      displayName: 'Sunita',
      email: 'sunita@test.local',
      role: 'patient',
    };

    renderWithProviders(<MindGames />, patientUser);

    const primaryGrid = screen.getByTestId('primary-games-grid');
    expect(within(primaryGrid).getAllByRole('article').length).toBe(7);

    // Secondary games collapsed by default
    expect(screen.queryByTestId('secondary-games-grid')).toBeNull();
    const toggle = screen.getByTestId('explore-more-activities-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    // Lobby clutter removed
    expect(screen.queryByText(/\bXP\b/i)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();

    // Hidden & redesign-later games are absent even after expanding secondary games
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const secondaryGrid = screen.getByTestId('secondary-games-grid');
    expect(within(secondaryGrid).getAllByRole('article').length).toBe(7);

    expect(screen.queryByText(/Continuous Math Sprint/i)).toBeNull();
    expect(screen.queryByText(/Rapid Target Catch/i)).toBeNull();
    expect(screen.queryByText(/Word Unscramble/i)).toBeNull();
    expect(screen.queryByText(/Reference Room Memory Observation/i)).toBeNull();
    expect(screen.queryByText(/Household Word Riddles/i)).toBeNull();
    expect(screen.queryByText(/Mini Maze Navigator/i)).toBeNull();
    expect(screen.queryByText(/^Melody Recall$/i)).toBeNull();

    // All 21 catalogue definitions remain preserved
    expect(GamesService.getAllGames().length).toBe(21);
  });

  it('normalizes Card Matching discovery mismatches (2-3 flips), survives rolling history, and preserves genuine struggle & other-game thresholds', async () => {
    AdaptiveDifficultyService.resetProfile(patientId);
    GamesService.clearPatientCache(patientId, false);

    // 1. Two normal discovery mismatches (accuracy = 0.60, mistakesCount = 2) + "This is too easy."
    await GamesService.recordSession(patientId, {
      id: 'cm-disc-1',
      gameId: 'game-matching',
      gameTitle: 'Peaceful Nature Card Matching',
      category: 'memory',
      difficulty: 'Gentle',
      date: '2026-12-10',
      durationSeconds: 30,
      completed: true,
      accuracy: 0.6,
      mistakesCount: 2,
      hintsUsed: 0,
      patientFeedback: 'This is too easy.',
    });

    const nextParams1 = GamesService.getAdaptedParametersForGame(patientId, 'game-matching');
    expect(nextParams1.tier).toBe(2);
    expect(nextParams1.itemCount).toBe(4);

    // 2. Three normal discovery mismatches (accuracy = 0.50, mistakesCount = 3) + "This is too easy."
    // Even with rollingHistory having 0.60 and 0.50, next-round load must NOT undo tier 2!
    await GamesService.recordSession(patientId, {
      id: 'cm-disc-2',
      gameId: 'game-matching',
      gameTitle: 'Peaceful Nature Card Matching',
      category: 'memory',
      difficulty: 'Gentle',
      date: '2026-12-10',
      durationSeconds: 32,
      completed: true,
      accuracy: 0.5,
      mistakesCount: 3,
      hintsUsed: 0,
      patientFeedback: 'This is too easy.',
    });

    const nextParams2 = GamesService.getAdaptedParametersForGame(patientId, 'game-matching');
    expect(nextParams2.tier).toBe(2);
    expect(nextParams2.itemCount).toBe(4);

    // 3. Third comfortable discovery session + "This is too easy." steps Gentle -> Moderate smoothly
    await GamesService.recordSession(patientId, {
      id: 'cm-disc-3',
      gameId: 'game-matching',
      gameTitle: 'Peaceful Nature Card Matching',
      category: 'memory',
      difficulty: 'Gentle',
      date: '2026-12-10',
      durationSeconds: 28,
      completed: true,
      accuracy: 0.65,
      mistakesCount: 2,
      hintsUsed: 0,
      patientFeedback: 'This is too easy.',
    });
    expect(AdaptiveDifficultyService.getGameProfile(patientId, 'game-matching').currentDifficulty).toBe('Moderate');

    // 4. Genuine struggle on Card Matching (mistakesCount >= 4, accuracy < 0.45) still drops difficulty
    await GamesService.recordSession(patientId, {
      id: 'cm-struggle-1',
      gameId: 'game-matching',
      gameTitle: 'Peaceful Nature Card Matching',
      category: 'memory',
      difficulty: 'Moderate',
      date: '2026-12-10',
      durationSeconds: 60,
      completed: true,
      accuracy: 0.4,
      mistakesCount: 5,
      hintsUsed: 0,
    });
    await GamesService.recordSession(patientId, {
      id: 'cm-struggle-2',
      gameId: 'game-matching',
      gameTitle: 'Peaceful Nature Card Matching',
      category: 'memory',
      difficulty: 'Moderate',
      date: '2026-12-10',
      durationSeconds: 65,
      completed: true,
      accuracy: 0.35,
      mistakesCount: 6,
      hintsUsed: 0,
    });
    expect(AdaptiveDifficultyService.getGameProfile(patientId, 'game-matching').currentDifficulty).toBe('Gentle');

    // 5. Other games (e.g. game-visual-search) still treat mistakesCount >= 3 / accuracy < 0.55 as struggle
    const vsStruggle = AdaptiveDifficultyService.evaluateGameSession(patientId, {
      gameId: 'game-visual-search',
      sessionId: 'vs-struggle-check',
      completed: true,
      accuracy: 0.5,
      mistakesCount: 3,
      hintsUsedCount: 0,
      durationSeconds: 40,
      patientFeedback: 'This is too easy.',
    });
    expect(vsStruggle.metadata.tier).toBe(0);
    expect(vsStruggle.patientAcknowledgment).toMatch(/calm and steady/i);
  });

  it('triggers contextual hints via AshaGameCompanion across DailySequenceGame, VisualSearchGame, and MindGames without duplicate hint buttons, and Repeat replays speech without counting as a hint', async () => {
    // 1. DailySequenceGame & VisualSearchGame respond to hintSignal with contextual clues
    const onHintSeq = vi.fn();
    const { rerender: rerenderSeq, unmount: unmountSeq } = renderWithProviders(
      <DailySequenceGame difficulty="Gentle" onComplete={vi.fn()} onRequestHint={onHintSeq} hintSignal={0} />
    );
    expect(screen.queryByText(/Gentle Hint:/i)).toBeNull();
    rerenderSeq(
      <DailySequenceGame difficulty="Gentle" onComplete={vi.fn()} onRequestHint={onHintSeq} hintSignal={1} />
    );
    expect(screen.getByText(/Gentle Hint:/i)).toBeTruthy();
    expect(onHintSeq).toHaveBeenCalledTimes(1);
    unmountSeq();

    const onHintVs = vi.fn();
    const { rerender: rerenderVs, unmount: unmountVs } = renderWithProviders(
      <VisualSearchGame difficulty="Gentle" onComplete={vi.fn()} onRequestHint={onHintVs} hintSignal={0} />
    );
    expect(screen.queryByText(/Gentle Scanning Clue: Look across Row/i)).toBeNull();
    rerenderVs(
      <VisualSearchGame difficulty="Gentle" onComplete={vi.fn()} onRequestHint={onHintVs} hintSignal={1} />
    );
    expect(screen.getByText(/Gentle Scanning Clue: Look across Row/i)).toBeTruthy();
    expect(onHintVs).toHaveBeenCalledTimes(1);
    unmountVs();

    // 2. AshaGameCompanion Repeat replays instruction in selected language without counting as a hint
    window.localStorage.setItem('saksham_lang_guest', 'hi');
    const speakSpy = vi.spyOn(SpeechService, 'speak').mockImplementation(() => true as any);
    const onNeedHelp = vi.fn();
    const { unmount: unmountAsha } = renderWithProviders(
      <AshaGameCompanion instructions="Tap matching cards." onNeedHelp={onNeedHelp} />
    );
    fireEvent.click(screen.getByTestId('asha-repeat-btn'));
    expect(speakSpy).toHaveBeenCalledWith(
      'Tap matching cards.',
      expect.any(Function),
      expect.any(Function),
      'hi-IN'
    );
    expect(onNeedHelp).not.toHaveBeenCalled();
    unmountAsha();
    window.localStorage.setItem('saksham_lang_guest', 'en');

    // 3. MindGames integrates single Hint button (no duplicate runner hint button) & preserves ColorSequence Replay
    const patientUser: UserProfile = {
      uid: patientId,
      displayName: 'Sunita',
      email: 'sunita@test.local',
      role: 'patient',
    };
    renderWithProviders(<MindGames />, patientUser);
    fireEvent.click(screen.getByRole('button', { name: /Play Game: Color Sequence Memory/i }));

    await waitFor(() => {
      expect(screen.getByTestId('asha-need-hint-btn')).toBeTruthy();
      expect(screen.getByTestId('asha-repeat-btn')).toBeTruthy();
    });

    // Only one Hint button (from AshaGameCompanion), while ColorSequence Replay remains
    expect(screen.getAllByRole('button', { name: /hint/i }).length).toBe(1);
    expect(screen.getByRole('button', { name: /Replay/i })).toBeTruthy();

    fireEvent.click(screen.getByTestId('asha-need-hint-btn'));
    expect(screen.getByText(/Here is a gentle hint to help you\./i)).toBeTruthy();
  });

  it('triggers gentle guided retry in CardMatchingGame after two consecutive misses without revealing the full pair, resetting matches, or counting as an explicit hint', () => {
    vi.useFakeTimers();
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.999999);
    const onComplete = vi.fn();
    const onRequestHint = vi.fn();

    try {
      renderWithProviders(
        <CardMatchingGame difficulty="Gentle" onComplete={onComplete} onRequestHint={onRequestHint} />
      );

      const getCardBtn = (idx: number) =>
        screen.getAllByRole('button').filter((b) =>
          /Hidden card|Card showing/i.test(b.getAttribute('aria-label') || '')
        )[idx];

      // 1. Match pair 0 (cards 0 and 1)
      fireEvent.click(getCardBtn(0));
      fireEvent.click(getCardBtn(1));
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(screen.getByText(/Matched:/i).textContent).toContain('1');

      // 2. First mismatch (cards 2 and 4) -> no soft retry banner yet
      fireEvent.click(getCardBtn(2));
      fireEvent.click(getCardBtn(4));
      act(() => {
        vi.advanceTimersByTime(1500);
      });
      expect(screen.queryByTestId('card-matching-soft-retry')).toBeNull();

      // 3. Second consecutive mismatch (cards 2 and 4) -> gentle guided retry appears
      fireEvent.click(getCardBtn(2));
      fireEvent.click(getCardBtn(4));
      act(() => {
        vi.advanceTimersByTime(1500);
      });

      const banner = screen.getByTestId('card-matching-soft-retry');
      expect(banner.textContent).toMatch(/That's okay\. Let's try together\./i);
      // Only ONE starting card is highlighted (never reveals the full pair)
      expect(screen.getAllByText('✨').length).toBe(1);
      // Automatic soft cue does not count as an explicit hint
      expect(onRequestHint).not.toHaveBeenCalled();
      // Already matched pair remains matched
      expect(screen.getByText(/Matched:/i).textContent).toContain('1');
      // No punitive lives/hearts or Game Over UI
      expect(screen.queryByText(/Game Over/i)).toBeNull();

      // 4. Patient can continue playing normally and match pair 1 (cards 2 and 3)
      fireEvent.click(getCardBtn(2));
      fireEvent.click(getCardBtn(3));
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(screen.getByText(/Matched:/i).textContent).toContain('2');
      expect(screen.queryByTestId('card-matching-soft-retry')).toBeNull();
    } finally {
      randomSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('launches a primary game via Surprise Me, avoids the most recently played game, preserves adaptive profiles, and handles empty history safely', async () => {
    const patientUser: UserProfile = {
      uid: patientId,
      displayName: 'Sunita',
      email: 'sunita@test.local',
      role: 'patient',
    };

    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

    try {
      // 1. Empty history: selects first primary game (game-matching) and keeps curated 7-game list intact
      const { unmount } = renderWithProviders(<MindGames />, patientUser);
      const gridBefore = screen.getByTestId('primary-games-grid');
      expect(gridBefore.querySelectorAll('button').length).toBe(7);

      const surpriseBtn = screen.getByTestId('surprise-me-btn');
      expect(surpriseBtn.className).toContain('min-h-[48px]');
      fireEvent.click(surpriseBtn);

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: /Peaceful Nature Card Matching/i })).toBeTruthy();
      });
      unmount();

      // 2. With recent history (game-matching most recent) + Moderate profile on game-loved-ones-cues:
      // Surprise Me excludes game-matching, picks game-loved-ones-cues, and applies its Moderate profile
      await GamesService.recordSession(patientId, {
        id: 'surprise-recent-matching',
        gameId: 'game-matching',
        gameTitle: 'Peaceful Nature Card Matching',
        category: 'memory',
        difficulty: 'Gentle',
        durationSeconds: 60,
        completed: true,
        date: new Date().toISOString().split('T')[0],
      });
      CaregiverService.setSimulatedRelationship(
        caregiverId,
        patientId,
        'active',
        DEFAULT_CAREGIVER_PERMISSIONS
      );
      await AdaptiveDifficultyService.setCaregiverDifficultyOverride({
        patientId,
        gameId: 'game-loved-ones-cues',
        targetDifficulty: 'Moderate',
        caregiverId,
      });

      const { unmount: unmount2 } = renderWithProviders(<MindGames />, patientUser);
      fireEvent.click(screen.getByTestId('surprise-me-btn'));

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: /Familiar Family Memory Cues/i })).toBeTruthy();
      });
      expect(
        AdaptiveDifficultyService.getGameProfile(patientId, 'game-loved-ones-cues').currentDifficulty
      ).toBe('Moderate');
      unmount2();

      // 3. Boundary randomness (0.999999) still only picks within the 7 primary games (last primary: Everyday Object Helpers)
      randomSpy.mockReturnValue(0.999999);
      renderWithProviders(<MindGames />, patientUser);
      fireEvent.click(screen.getByTestId('surprise-me-btn'));

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: /Everyday Object Helpers/i })).toBeTruthy();
      });
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('displays Daily Progress using GamesService.getDailyCount(history), excludes previous days, and updates after completion', async () => {
    const dailyPatientId = 'patient-daily-progress-test';
    const patientUser: UserProfile = {
      uid: dailyPatientId,
      displayName: 'Sunita',
      email: 'sunita@test.local',
      role: 'patient',
    };

    const todayStr = new Date().toISOString().split('T')[0];
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    // 1. Empty history displays 0
    const { unmount } = renderWithProviders(<MindGames />, patientUser);
    expect(screen.getByTestId('daily-progress-summary').textContent).toBe(
      "Today's Activities: 0 completed"
    );
    expect(screen.getByTestId('surprise-me-btn')).toBeTruthy();
    expect(screen.getByTestId('primary-games-grid').querySelectorAll('button').length).toBe(7);
    unmount();

    // 2. Same-day completed sessions are counted; yesterday & incomplete sessions are excluded
    await GamesService.recordSession(dailyPatientId, {
      id: 'dp-today-1',
      gameId: 'game-matching',
      gameTitle: 'Peaceful Nature Card Matching',
      category: 'memory',
      difficulty: 'Gentle',
      durationSeconds: 45,
      completed: true,
      date: todayStr,
    });
    await GamesService.recordSession(dailyPatientId, {
      id: 'dp-today-2',
      gameId: 'game-objects-recall',
      gameTitle: 'Warm Object Recall',
      category: 'memory',
      difficulty: 'Gentle',
      durationSeconds: 50,
      completed: true,
      date: todayStr,
    });
    await GamesService.recordSession(dailyPatientId, {
      id: 'dp-yesterday-1',
      gameId: 'game-visual-search',
      gameTitle: 'Find the Hidden Blossom',
      category: 'attention',
      difficulty: 'Gentle',
      durationSeconds: 40,
      completed: true,
      date: yesterdayStr,
    });
    await GamesService.recordSession(dailyPatientId, {
      id: 'dp-today-incomplete',
      gameId: 'game-daily-sequence',
      gameTitle: 'Daily Routine Story Order',
      category: 'sequence',
      difficulty: 'Gentle',
      durationSeconds: 20,
      completed: false,
      date: todayStr,
    });

    renderWithProviders(<MindGames />, patientUser);
    expect(screen.getByTestId('daily-progress-summary').textContent).toBe(
      "Today's Activities: 2 completed"
    );

    // 3. Completing a new session updates history and refreshes the displayed count
    await GamesService.recordSession(dailyPatientId, {
      id: 'dp-today-3',
      gameId: 'game-household-uses',
      gameTitle: 'Everyday Object Helpers',
      category: 'language',
      difficulty: 'Gentle',
      durationSeconds: 35,
      completed: true,
      date: todayStr,
    });

    await waitFor(() => {
      expect(screen.getByTestId('daily-progress-summary').textContent).toBe(
        "Today's Activities: 3 completed"
      );
    });
  });

  it('respects device locale, 12h/24h preference, device timezones, local midnight boundaries, DST-safe arithmetic, and historical records', async () => {
    // 1. Display formatting delegates to device default locale (undefined) without forcing en-IN or hour12
    const sampleDate = new Date('2026-12-10T18:45:00Z');
    const RealDateTimeFormat = Intl.DateTimeFormat;
    const dtfCalls: Array<{ locales: unknown; options: Intl.DateTimeFormatOptions | undefined }> = [];
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(((
      locales?: string | string[],
      options?: Intl.DateTimeFormatOptions
    ) => {
      dtfCalls.push({ locales, options });
      return new RealDateTimeFormat(locales as any, options);
    }) as any);

    try {
      formatDeviceDate(sampleDate, { year: 'numeric', month: 'short', day: 'numeric' });
      formatDeviceTime(sampleDate);
      formatI18nDate(sampleDate, 'hi');
      formatI18nTime(sampleDate, 'en');

      expect(dtfCalls.length).toBeGreaterThanOrEqual(4);
      dtfCalls.forEach((call) => {
        expect(call.locales).toBeUndefined();
        expect(call.options?.hour12).toBeUndefined();
      });
    } finally {
      spy.mockRestore();
    }

    // Verify real Intl output differs naturally across device locales and 12h/24h preferences
    const us12h = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(sampleDate);
    const de24h = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(sampleDate);
    expect(us12h).toMatch(/PM/i);
    expect(de24h).toContain('18:45');

    // 2. Local calendar date across timezones & local midnight boundary
    const beforeMidnightIst = new Date('2026-12-10T18:29:59Z'); // 23:59:59 IST on Dec 10, 13:29:59 EST on Dec 10
    const atMidnightIst = new Date('2026-12-10T18:30:00Z');     // 00:00:00 IST on Dec 11, 13:30:00 EST on Dec 10

    expect(getDeviceLocalCalendarDate(beforeMidnightIst, 'Asia/Kolkata')).toBe('2026-12-10');
    expect(getDeviceLocalCalendarDate(atMidnightIst, 'Asia/Kolkata')).toBe('2026-12-11');
    expect(getDeviceLocalCalendarDate(atMidnightIst, 'America/New_York')).toBe('2026-12-10');

    // 3. Daily activity count resets at local midnight
    const histPatient = 'patient-tz-midnight-test';
    await GamesService.recordSession(histPatient, {
      id: 'tz-before-mid',
      gameId: 'game-matching',
      gameTitle: 'Peaceful Nature Card Matching',
      category: 'memory',
      difficulty: 'Gentle',
      durationSeconds: 30,
      completed: true,
      date: getDeviceLocalCalendarDate(beforeMidnightIst, 'Asia/Kolkata'),
    });
    const storedBefore = GamesService.getHistory(histPatient);
    expect(GamesService.getDailyCount(storedBefore, getDeviceLocalCalendarDate(beforeMidnightIst, 'Asia/Kolkata'))).toBe(1);
    expect(GamesService.getDailyCount(storedBefore, getDeviceLocalCalendarDate(atMidnightIst, 'Asia/Kolkata'))).toBe(0);

    // 4. Existing historical YYYY-MM-DD records remain untouched (never mutated or deleted)
    await GamesService.recordSession(histPatient, {
      id: 'legacy-utc-record',
      gameId: 'game-visual-search',
      gameTitle: 'Find the Hidden Blossom',
      category: 'attention',
      difficulty: 'Gentle',
      durationSeconds: 40,
      completed: true,
      date: '2026-11-15',
    });
    const afterRead = GamesService.getHistory(histPatient);
    expect(afterRead.find((r) => r.id === 'legacy-utc-record')?.date).toBe('2026-11-15');

    // 5. DST-safe calendar arithmetic
    expect(getPreviousCalendarDate('2026-03-09', 1)).toBe('2026-03-08');
    expect(getCalendarDaysDifference('2026-03-09', '2026-03-08')).toBe(1);

    // 6. Timezone changes are followed automatically by getDeviceTimeZone() and getDeviceLocalCalendarDate()
    const origTz = process.env.TZ;
    try {
      process.env.TZ = 'America/New_York';
      expect(getDeviceTimeZone()).toBe('America/New_York');
      expect(getDeviceLocalCalendarDate(atMidnightIst)).toBe('2026-12-10');

      process.env.TZ = 'Asia/Kolkata';
      expect(['Asia/Kolkata', 'Asia/Calcutta']).toContain(getDeviceTimeZone());
      expect(getDeviceLocalCalendarDate(atMidnightIst)).toBe('2026-12-11');
    } finally {
      if (origTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = origTz;
      }
    }
  });
});
