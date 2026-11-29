import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'fs';
import path from 'path';
import { AuthProvider } from '../context/AuthContext.js';
import { AccessibilityProvider, useAccessibility } from '../context/AccessibilityContext.js';
import { LanguageProvider } from '../context/LanguageContext.js';
import { CharacterProvider } from '../context/CharacterContext.js';
import { PatientExperienceProvider } from '../context/PatientExperienceContext.js';
import { AshaDemoPage } from '../pages/demo/AshaDemoPage.js';
import { CompanionReminderBanner } from '../features/routines/components/CompanionReminderBanner.js';

const ThemeHarness: React.FC = () => {
  const { darkMode, setDarkMode } = useAccessibility();
  return (
    <div>
      <span data-testid="theme-state">{darkMode ? 'dark' : 'light'}</span>
      <button type="button" onClick={() => setDarkMode(!darkMode)}>
        Toggle Theme
      </button>
    </div>
  );
};

describe('Complete Dark Mode Redesign & Theme System', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('defines semantic CSS variables, color-scheme, and pastel gradient overrides in index.css', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('color-scheme: light;');
    expect(css).toContain('color-scheme: dark;');
    expect(css).toContain('--bg-canvas: #0B1120;');
    expect(css).toContain('--surface-card: #131C31;');
    expect(css).toContain('--text-primary: #F1F5F9;');
    expect(css).toContain('--focus-ring: #A78BFA;');
    expect(css).toContain('[class*="from-purple-50"]');
    expect(css).toContain('[class*="bg-white"]');
  });

  it('switches light <-> dark immediately, updates html.dark, and persists across remount', () => {
    const { unmount } = render(
      <MemoryRouter>
        <AuthProvider>
          <AccessibilityProvider>
            <ThemeHarness />
          </AccessibilityProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByTestId('theme-state').textContent).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    fireEvent.click(screen.getByText('Toggle Theme'));
    expect(screen.getByTestId('theme-state').textContent).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('saksham_dark_mode')).toBe('true');

    // Persists after simulated refresh/remount
    unmount();
    document.documentElement.classList.remove('dark');
    render(
      <MemoryRouter>
        <AuthProvider>
          <AccessibilityProvider>
            <ThemeHarness />
          </AccessibilityProvider>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(screen.getByTestId('theme-state').textContent).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Toggle back to light
    fireEvent.click(screen.getByText('Toggle Theme'));
    expect(screen.getByTestId('theme-state').textContent).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('applies dark mode variants cleanly on AshaDemoPage and CompanionReminderBanner', () => {
    localStorage.setItem('saksham_dark_mode', 'true');
    const { container } = render(
      <MemoryRouter>
        <AuthProvider>
          <LanguageProvider>
            <CharacterProvider>
              <AccessibilityProvider>
                <PatientExperienceProvider>
                  <AshaDemoPage />
                  <CompanionReminderBanner
                    task={{
                      id: 't-1',
                      patientId: 'p-1',
                      title: 'Morning Walk',
                      category: 'exercise',
                      scheduledTime: '08:00',
                      status: 'pending',
                      streakCount: 0,
                      isCompleted: false,
                      enableAssistedRecall: true,
                    }}
                    onStartActivity={() => {}}
                    onSnooze={() => {}}
                    onComplete={() => {}}
                    onDismiss={() => {}}
                    soundEnabled={false}
                  />
                </PatientExperienceProvider>
              </AccessibilityProvider>
            </CharacterProvider>
          </LanguageProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(container.querySelector('.dark\\:from-slate-950')).toBeTruthy();
    expect(container.querySelector('.dark\\:bg-slate-900')).toBeTruthy();
  });
});
