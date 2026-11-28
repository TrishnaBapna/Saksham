import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext.js';
import { LanguageProvider } from '../context/LanguageContext.js';
import { AccessibilityProvider } from '../context/AccessibilityContext.js';
import { CharacterProvider } from '../context/CharacterContext.js';
import { FirebaseAILogicService } from '../features/ai-companion/services/firebaseAILogicService.js';
import { ConversationEngine } from '../features/ai-companion/services/conversationEngine.js';
import { ConversationalSanctuaryStage } from '../features/ai-companion/components/ConversationalSanctuaryStage.js';
import * as aiService from '../services/aiService.js';

describe('Phase 6: AI Downtime Fallback, Resilience & Graceful Degradation', () => {
  beforeEach(() => {
    localStorage.clear();
    FirebaseAILogicService.resetRuntimeStateForTesting();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('1. handles cloud outage, quota exhaustion, 503, and timeout gracefully via ConversationEngine fallback', async () => {
    vi.spyOn(FirebaseAILogicService, 'generateChatResponse').mockResolvedValue({
      ok: false,
      modelUsed: 'gemini-3.5-flash-lite',
      latencyMs: 120,
      blockedReason: 'QUOTA_EXHAUSTED',
      errorMessage: '429 quota exceeded',
    });

    const greeting = await ConversationEngine.process('Hello Asha', undefined, 'en');
    expect(greeting.speech.length).toBeGreaterThan(5);
    expect(greeting.isEmergency).toBeFalsy();

    // Multilingual fallback during outage
    const hindi = await ConversationEngine.process('मेरा दिनचर्या बताओ', undefined, 'hi');
    expect(hindi.speech.length).toBeGreaterThan(5);
  });

  it('2. preserves emergency and medical-boundary safety handling even when cloud AI is down', async () => {
    vi.spyOn(FirebaseAILogicService, 'generateChatResponse').mockRejectedValue(
      new Error('503 Service Unavailable')
    );

    const emergency = await ConversationEngine.process('I have severe chest pain', undefined, 'en');
    expect(emergency.isEmergency).toBe(true);
    expect(emergency.speech.length).toBeGreaterThan(10);

    const medical = await ConversationEngine.process(
      'Should I increase my tablet dosage to 100mg?',
      undefined,
      'en'
    );
    expect(medical.speech).toMatch(/doctor|caregiver|medical|diagnos|prescrib/i);
  });

  it('3. rejects malformed, empty, and unsafe AI outputs and recovers cleanly', () => {
    expect(FirebaseAILogicService.validateAndSanitizeCloudResponse('').ok).toBe(false);
    expect(FirebaseAILogicService.validateAndSanitizeCloudResponse('<img src=x onerror=alert(1)>').ok).toBe(false);
    expect(FirebaseAILogicService.validateAndSanitizeCloudResponse('I diagnose you with dementia').ok).toBe(false);

    const valid = FirebaseAILogicService.validateAndSanitizeCloudResponse('Namaste! Take your time today.');
    expect(valid.ok).toBe(true);
    expect(valid.text).toBe('Namaste! Take your time today.');
  });

  it('4. prevents duplicate chat submissions and recovers loading state after unexpected AI error', async () => {
    const querySpy = vi
      .spyOn(aiService, 'queryAICompanion')
      .mockRejectedValueOnce(new Error('Network interrupted'))
      .mockResolvedValueOnce({
        speech: 'I am back and right here with you.',
        characterState: 'happy',
        expression: 'happy',
        isRealAI: false,
      });

    render(
      <BrowserRouter>
        <AuthProvider>
          <LanguageProvider>
            <AccessibilityProvider>
              <CharacterProvider>
                <ConversationalSanctuaryStage patientName="Demo Patient Sunita" />
              </CharacterProvider>
            </AccessibilityProvider>
          </LanguageProvider>
        </AuthProvider>
      </BrowserRouter>
    );

    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Hello Asha' } });

    // Rapid double submit -> only 1 call dispatched
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(querySpy).toHaveBeenCalledTimes(1);
    });

    // Fallback message appears and loading state recovers
    await waitFor(() => {
      expect(screen.getAllByText(/trouble connecting|not sure|hello/i).length).toBeGreaterThanOrEqual(1);
    });

    // Subsequent different message recovers cleanly when AI is available again
    fireEvent.change(input, { target: { value: 'What is next today?' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText(/I am back and right here with you/i)).toBeInTheDocument();
    });
  });
});
