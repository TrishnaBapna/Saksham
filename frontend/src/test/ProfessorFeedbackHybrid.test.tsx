import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext.js';
import { LanguageProvider, useLanguage } from '../context/LanguageContext.js';
import { AccessibilityProvider, useAccessibility } from '../context/AccessibilityContext.js';
import { CharacterProvider } from '../context/CharacterContext.js';
import { ErrorBoundary } from '../components/common/ErrorBoundary.js';
import { RoleSelector } from '../features/auth/components/RoleSelector.js';
import { PatientDashboard } from '../pages/patient/PatientDashboard.js';
import { HybridApiService } from '../services/hybridApiService.js';

function ThemeAndLangProbe() {
  const { darkMode, setDarkMode } = useAccessibility();
  const { language, setLanguage, t } = useLanguage();
  return (
    <div>
      <span data-testid="theme-state">{darkMode ? 'dark' : 'light'}</span>
      <button type="button" onClick={() => setDarkMode(!darkMode)}>
        Toggle Theme
      </button>
      <span data-testid="lang-state">{language}</span>
      <span data-testid="translated-tagline">{t('app.tagline')}</span>
      <button type="button" onClick={() => setLanguage('hi')}>
        Switch Hindi
      </button>
    </div>
  );
}

function ThrowingChild(): React.ReactElement {
  throw new Error('Simulated canvas crash');
}

describe('Professor Feedback Hybrid & Accessibility Verification', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('1. ErrorBoundary catches crashes and offers dementia-friendly recovery', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <ThrowingChild />
      </ErrorBoundary>
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Something paused gently/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try Again/i })).toBeInTheDocument();
    spy.mockRestore();
  });

  it('2. RoleSelector defaults to Patient with prominent Continue as Patient CTA', () => {
    const onSelect = vi.fn();
    render(
      <BrowserRouter>
        <AuthProvider>
          <LanguageProvider>
            <RoleSelector onSelectRole={onSelect} />
          </LanguageProvider>
        </AuthProvider>
      </BrowserRouter>
    );
    const defaultBtn = screen.getByTestId('assisted-default-patient-btn');
    expect(defaultBtn).toBeInTheDocument();
    fireEvent.click(defaultBtn);
    expect(onSelect).toHaveBeenCalledWith('patient');
  });

  it('3. PatientDashboard renders dementia-friendly Quick Action Hub with 5 primary actions', () => {
    render(
      <BrowserRouter>
        <AuthProvider>
          <LanguageProvider>
            <AccessibilityProvider>
              <CharacterProvider>
                <PatientDashboard />
              </CharacterProvider>
            </AccessibilityProvider>
          </LanguageProvider>
        </AuthProvider>
      </BrowserRouter>
    );
    expect(screen.getByTestId('quick-action-start-routine')).toBeInTheDocument();
    expect(screen.getByTestId('quick-action-play-game')).toBeInTheDocument();
    expect(screen.getByTestId('quick-action-talk-asha')).toBeInTheDocument();
    expect(screen.getByTestId('quick-action-view-reminders')).toBeInTheDocument();
    expect(screen.getByTestId('quick-action-family')).toBeInTheDocument();
  });

  it('4. Dark mode and Language switching update DOM and translations immediately without reload', () => {
    render(
      <AuthProvider>
        <LanguageProvider>
          <AccessibilityProvider>
            <ThemeAndLangProbe />
          </AccessibilityProvider>
        </LanguageProvider>
      </AuthProvider>
    );

    expect(screen.getByTestId('theme-state').textContent).toBe('light');
    fireEvent.click(screen.getByText('Toggle Theme'));
    expect(screen.getByTestId('theme-state').textContent).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('saksham_dark_mode')).toBe('true');

    const englishTagline = screen.getByTestId('translated-tagline').textContent;
    fireEvent.click(screen.getByText('Switch Hindi'));
    expect(screen.getByTestId('lang-state').textContent).toBe('hi');
    expect(document.documentElement.lang).toBe('hi');
    expect(screen.getByTestId('translated-tagline').textContent).not.toBe(englishTagline);
  });

  it('5. HybridApiService fails cleanly when VITE_FASTAPI_BASE_URL is unconfigured', async () => {
    const res = await HybridApiService.syncServerSession();
    expect(res.configured).toBe(false);
    expect(res.authenticated).toBe(false);
  });
});
