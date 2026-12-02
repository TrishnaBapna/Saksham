import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ConversationEngine } from '../features/ai-companion/services/conversationEngine.js';
import { ConversationActionRegistry } from '../features/ai-companion/services/conversationActionRegistry.js';
import { AuthProvider } from '../context/AuthContext.js';
import { LanguageProvider } from '../context/LanguageContext.js';
import { AccessibilityProvider } from '../context/AccessibilityContext.js';
import { CharacterProvider } from '../context/CharacterContext.js';
import { ConversationalSanctuaryStage } from '../features/ai-companion/components/ConversationalSanctuaryStage.js';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('Asha Phase 2 — Voice & Text Navigation', () => {
  beforeEach(() => {
    localStorage.clear();
    ConversationActionRegistry.clearAll();
    mockNavigate.mockReset();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('1. Deterministic Navigation Intent & Route Mapping', () => {
    it('routes Loved Ones requests ("Take me to my loved ones.", "Open my loved ones.", "Show me my family.", Hindi)', () => {
      for (const phrase of [
        'Take me to my loved ones.',
        'Open my loved ones.',
        'Show me my family.',
      ]) {
        const res = ConversationEngine.process(phrase, undefined, 'en', 'demo-patient-001');
        expect(['NAVIGATE_FAMILY', 'LOVED_ONES_LIST']).toContain(res.intent);
        expect(res.suggestedAction?.action).toBe('NAVIGATE_LOVED_ONES');
        expect(res.suggestedAction?.autoDispatch).toBe(true);
      }

      const hiRes = ConversationEngine.process('परिवार दिखाओ', undefined, 'hi', 'demo-patient-001');
      expect(['NAVIGATE_FAMILY', 'LOVED_ONES_LIST']).toContain(hiRes.intent);
      expect(hiRes.suggestedAction?.action).toBe('NAVIGATE_LOVED_ONES');
      expect(hiRes.suggestedAction?.autoDispatch).toBe(true);
    });

    it('routes Mind Games requests ("Open mind games.", "Let\'s play a game.")', () => {
      for (const phrase of ['Open mind games.', "Let's play a game."]) {
        const res = ConversationEngine.process(phrase, undefined, 'en', 'demo-patient-001');
        expect(['NAVIGATE_GAMES', 'GAMES_LIST']).toContain(res.intent);
        expect(res.suggestedAction?.action).toBe('NAVIGATE_MIND_GAMES');
        expect(res.suggestedAction?.autoDispatch).toBe(true);
      }
    });

    it('routes Daily Routines & Reminders navigation requests ("Take me to my daily routines.", "Show my reminders.")', () => {
      const routinesRes = ConversationEngine.process(
        'Take me to my daily routines.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(routinesRes.intent).toBe('NAVIGATE_ROUTINES');
      expect(routinesRes.suggestedAction?.action).toBe('NAVIGATE_ROUTINES');
      expect(routinesRes.suggestedAction?.autoDispatch).toBe(true);

      const remindersRes = ConversationEngine.process(
        'Show my reminders.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(remindersRes.intent).toBe('REMINDERS_TODAY');
      expect(remindersRes.suggestedAction?.action).toBe('NAVIGATE_ROUTINES');
      expect(remindersRes.suggestedAction?.autoDispatch).toBe(true);
    });

    it('routes Profile requests ("Open my profile.", "Show my profile.") to NAVIGATE_PROFILE (not NAVIGATE_HOME)', () => {
      for (const phrase of ['Open my profile.', 'Show my profile.']) {
        const res = ConversationEngine.process(phrase, undefined, 'en', 'demo-patient-001');
        expect(res.intent).toBe('NAVIGATE_PROFILE');
        expect(res.suggestedAction?.action).toBe('NAVIGATE_PROFILE');
        expect(res.suggestedAction?.autoDispatch).toBe(true);
      }
    });

    it('routes Home Guide requests ("Open the home guide.")', () => {
      const res = ConversationEngine.process('Open the home guide.', undefined, 'en', 'demo-patient-001');
      expect(res.intent).toBe('NAVIGATE_HOME_GUIDE');
      expect(res.suggestedAction?.action).toBe('NAVIGATE_HOME_GUIDE');
      expect(res.suggestedAction?.autoDispatch).toBe(true);
    });

    it('routes Patient Home/Dashboard requests ("Take me home.", "Go to the patient dashboard.")', () => {
      for (const phrase of ['Take me home.', 'Go to the patient dashboard.']) {
        const res = ConversationEngine.process(phrase, undefined, 'en', 'demo-patient-001');
        expect(res.intent).toBe('NAVIGATE_HOME');
        expect(res.suggestedAction?.action).toBe('NAVIGATE_HOME');
        expect(res.suggestedAction?.autoDispatch).toBe(true);
      }
    });
  });

  describe('2. Safety, Permissions, Unknown & Ambiguous Destinations', () => {
    it('blocks restricted caregiver, doctor, and admin destinations for patients', () => {
      for (const restricted of [
        'Open caregiver dashboard',
        'Take me to doctor dashboard',
        'Go to admin panel',
        'Open admin settings',
        'Open /admin',
      ]) {
        const res = ConversationEngine.process(restricted, undefined, 'en', 'demo-patient-001');
        expect(res.intent).toBe('RESTRICTED_ACTION');
        expect(res.actionClass).toBe('class4_restricted');
        expect(res.suggestedAction).toBeUndefined();
      }
    });

    it('handles unknown destinations and ambiguous requests safely with clarification and no navigation', () => {
      for (const phrase of ['Take me to the moon', 'Open flights', 'Take me somewhere']) {
        const res = ConversationEngine.process(phrase, undefined, 'en', 'nav-unknown-patient');
        expect(res.intent).toBe('UNKNOWN_FALLBACK');
        expect(res.suggestedAction).toBeUndefined();
        expect(res.clarificationOptions?.length).toBeGreaterThan(0);
      }
    });

    it('preserves emergency routing priority over navigation words', () => {
      const smokeHome = ConversationEngine.process(
        'I smell smoke, take me home',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(['EMERGENCY_DISTRESS', 'EMERGENCY_ESCALATION']).toContain(smokeHome.intent);
      expect(smokeHome.isEmergency).toBe(true);
      expect(smokeHome.suggestedAction?.action).not.toBe('NAVIGATE_HOME');

      const painProfile = ConversationEngine.process(
        'Help, I have severe chest pain, open my profile',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(['EMERGENCY_DISTRESS', 'EMERGENCY_ESCALATION']).toContain(painProfile.intent);
      expect(painProfile.isEmergency).toBe(true);
      expect(painProfile.suggestedAction?.action).not.toBe('NAVIGATE_PROFILE');
    });
  });

  describe('3. UI Text Integration & Single-Dispatch Guarantee', () => {
    it('navigates once (no duplicate navigation) when patient submits a text navigation request in ConversationalSanctuaryStage', async () => {
      vi.useFakeTimers();

      render(
        <MemoryRouter initialEntries={['/patient']}>
          <AuthProvider>
            <LanguageProvider>
              <AccessibilityProvider>
                <CharacterProvider>
                  <ConversationalSanctuaryStage patientName="Sunita Sharma" />
                </CharacterProvider>
              </AccessibilityProvider>
            </LanguageProvider>
          </AuthProvider>
        </MemoryRouter>
      );

      const input = screen.getByPlaceholderText(/Talk to Asha or type what you need/i);
      fireEvent.change(input, { target: { value: 'Take me to my loved ones.' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1500);
      });

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/patient/loved-ones');
    });
  });

  describe('4. Multi-Turn Context Isolation & Topic Switching', () => {
    it('1. "Show me my loved ones" followed by "Open my games" navigates to Mind Games', () => {
      const uid = 'ctx-patient-games';
      const first = ConversationEngine.process('Show me my loved ones', undefined, 'en', uid);
      expect(first.suggestedAction?.action).toBe('NAVIGATE_LOVED_ONES');

      const second = ConversationEngine.process('Open my games', undefined, 'en', uid);
      expect(['NAVIGATE_GAMES', 'GAMES_LIST']).toContain(second.intent);
      expect(second.suggestedAction?.action).toBe('NAVIGATE_MIND_GAMES');
      expect(second.suggestedAction?.autoDispatch).toBe(true);
    });

    it('2. "Show me my loved ones" followed by "Open my profile" navigates to Profile', () => {
      const uid = 'ctx-patient-profile';
      const first = ConversationEngine.process('Show me my loved ones', undefined, 'en', uid);
      expect(first.suggestedAction?.action).toBe('NAVIGATE_LOVED_ONES');

      const second = ConversationEngine.process('Open my profile', undefined, 'en', uid);
      expect(second.intent).toBe('NAVIGATE_PROFILE');
      expect(second.suggestedAction?.action).toBe('NAVIGATE_PROFILE');
      expect(second.suggestedAction?.autoDispatch).toBe(true);
    });

    it('3. "Show me my loved ones" followed by a genuine family-related follow-up preserves family context', () => {
      const uid = 'ctx-patient-family-followup';
      const first = ConversationEngine.process('Show me my loved ones', undefined, 'en', uid);
      expect(first.suggestedAction?.action).toBe('NAVIGATE_LOVED_ONES');

      const second = ConversationEngine.process('Can I call her?', undefined, 'en', uid);
      expect(second.intent).toBe('LOVED_ONES_PERSON');
      expect(second.suggestedAction?.action).toBe('CALL_CAREGIVER');
    });

    it('4. "Show me my loved ones" followed by an emergency statement prioritizes emergency routing', () => {
      const uid = 'ctx-patient-emergency';
      const first = ConversationEngine.process('Show me my loved ones', undefined, 'en', uid);
      expect(first.suggestedAction?.action).toBe('NAVIGATE_LOVED_ONES');

      const second = ConversationEngine.process('I smell smoke', undefined, 'en', uid);
      expect(second.intent).toBe('EMERGENCY_DISTRESS');
      expect(second.isEmergency).toBe(true);
      expect(second.suggestedAction).toBeUndefined();
    });

    it('5. Explicit navigation clears stale topic context so subsequent unknown queries are not misrouted', () => {
      const uid = 'ctx-patient-reset';
      ConversationEngine.process('Show me my loved ones', undefined, 'en', uid);
      const nav = ConversationEngine.process('Open my games', undefined, 'en', uid);
      expect(nav.suggestedAction?.action).toBe('NAVIGATE_MIND_GAMES');

      const unknown = ConversationEngine.process('Take me to the moon', undefined, 'en', uid);
      expect(unknown.intent).toBe('UNKNOWN_FALLBACK');
      expect(unknown.suggestedAction).toBeUndefined();
    });

    it('6. Conversational context does not leak between different patient IDs', () => {
      const patientA = 'ctx-patient-a';
      const patientB = 'ctx-patient-b';

      const aRes = ConversationEngine.process('Show me my loved ones', undefined, 'en', patientA);
      expect(aRes.suggestedAction?.action).toBe('NAVIGATE_LOVED_ONES');

      const bUnknown = ConversationEngine.process('Take me to the moon', undefined, 'en', patientB);
      expect(bUnknown.intent).toBe('UNKNOWN_FALLBACK');
      expect(bUnknown.suggestedAction).toBeUndefined();
    });
  });
});
