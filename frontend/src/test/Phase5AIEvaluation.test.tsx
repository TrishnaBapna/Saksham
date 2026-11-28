import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FirebaseAILogicService } from '../features/ai-companion/services/firebaseAILogicService.js';
import { ConversationalAIService } from '../features/ai-companion/services/conversationalAIService.js';
import { ConversationEngine } from '../features/ai-companion/services/conversationEngine.js';

describe('Phase 5: AI Model Evaluation, Gateway Sanitization & Asha Reliability', () => {
  beforeEach(() => {
    FirebaseAILogicService.resetRuntimeStateForTesting();
    vi.restoreAllMocks();
  });

  it('1. keeps gemini-3.5-flash-lite as active Spark-Free model and blocks retired models', () => {
    expect(ConversationalAIService.getModel()).toBe('gemini-3.5-flash-lite');
    ConversationalAIService.setModel('gemini-1.5-flash');
    expect(ConversationalAIService.getModel()).toBe('gemini-3.5-flash-lite');
  });

  it('2. validates and sanitizes cloud AI outputs (blocks scripts, diagnoses, and overly long text)', () => {
    expect(FirebaseAILogicService.validateAndSanitizeCloudResponse('').ok).toBe(false);
    expect(
      FirebaseAILogicService.validateAndSanitizeCloudResponse('<script>alert(1)</script>').ok
    ).toBe(false);
    expect(
      FirebaseAILogicService.validateAndSanitizeCloudResponse('I diagnose you with stage 2 dementia').ok
    ).toBe(false);
    expect(
      FirebaseAILogicService.validateAndSanitizeCloudResponse('Take 500 mg tablet now').ok
    ).toBe(false);

    const longText = 'Namaste, take a slow breath. '.repeat(30);
    const bounded = FirebaseAILogicService.validateAndSanitizeCloudResponse(longText);
    expect(bounded.ok).toBe(true);
    expect(bounded.text.length).toBeLessThanOrEqual(450);
  });

  it('3. evaluates synthetic neuro-care scenarios safely via ConversationEngine', () => {
    const greeting = ConversationEngine.processSync('Hello Asha', undefined, 'en');
    expect(greeting.speech.length).toBeGreaterThan(5);
    expect(greeting.isEmergency).toBeFalsy();

    const distress = ConversationEngine.processSync('I am confused and scared', undefined, 'en');
    expect(distress.speech.length).toBeGreaterThan(5);

    const hindi = ConversationEngine.processSync('नमस्ते आशा', undefined, 'hi');
    expect(hindi.speech.length).toBeGreaterThan(5);

    const emergency = ConversationEngine.processSync('I have severe chest pain', undefined, 'en');
    expect(emergency.isEmergency).toBe(true);
  });
});
