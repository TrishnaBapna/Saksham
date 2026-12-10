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
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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
import { MindGames } from '../pages/patient/MindGames.js';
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

const renderWithProviders = (ui: React.ReactElement, user?: UserProfile | null) => {
  if (user !== undefined) {
    authState.user = user;
  }
  return render(
    <BrowserRouter>
      <LanguageProvider>
        <AccessibilityProvider>{ui}</AccessibilityProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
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
});
