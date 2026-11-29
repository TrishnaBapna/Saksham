import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { ALL_LANGUAGES, translate, TRANSLATION_CATALOGUE } from '../i18n/index.js';
import { enTranslations } from '../i18n/locales/en.js';
import { AuthProvider } from '../context/AuthContext.js';
import { LanguageProvider, useLanguage } from '../context/LanguageContext.js';
import { SupportedLanguage } from '../i18n/types.js';

const LanguageHarness: React.FC = () => {
  const { language, setLanguage, t, isRTL } = useLanguage();
  return (
    <div>
      <span data-testid="active-lang">{language}</span>
      <span data-testid="active-dir">{isRTL ? 'rtl' : 'ltr'}</span>
      <span data-testid="nav-home">{t('nav.home')}</span>
      <span data-testid="settings-title">{t('sanctuary.action_settings')}</span>
      <span data-testid="fallback-key">{t('shared_care.subtitle')}</span>
      <button type="button" onClick={() => setLanguage('sat')}>
        Switch Santali
      </button>
      <button type="button" onClick={() => setLanguage('mni')}>
        Switch Manipuri
      </button>
      <button type="button" onClick={() => setLanguage('ur')}>
        Switch Urdu
      </button>
    </div>
  );
};

describe('Phase 3: Complete Internationalization (i18n) Verification', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  it('enforces 100% key parity across all 7 primary clinically reviewed languages', () => {
    const primaryLangs: SupportedLanguage[] = ['en', 'hi', 'mr', 'bn', 'ta', 'te', 'kn'];
    const masterKeys = Object.keys(enTranslations);
    expect(masterKeys.length).toBeGreaterThanOrEqual(1325);

    for (const lang of primaryLangs) {
      const dict = TRANSLATION_CATALOGUE[lang];
      const missing = masterKeys.filter((k) => !dict[k] || dict[k].trim() === '');
      expect(missing, `Missing keys in ${lang}`).toEqual([]);
    }
  });

  it('supports immediate switching, persistence, RTL direction, and safe fallback across all 23 languages including the last selector entries', () => {
    const { unmount } = render(
      <BrowserRouter>
        <AuthProvider>
          <LanguageProvider>
            <LanguageHarness />
          </LanguageProvider>
        </AuthProvider>
      </BrowserRouter>
    );

    // Switch to Santali (one of the last languages in selector)
    fireEvent.click(screen.getByText('Switch Santali'));
    expect(screen.getByTestId('active-lang').textContent).toBe('sat');
    expect(document.documentElement.lang).toBe('sat');
    expect(document.documentElement.dir).toBe('ltr');
    expect(screen.getByTestId('nav-home').textContent).not.toBe('nav.home');
    expect(screen.getByTestId('settings-title').textContent).not.toBe('sanctuary.action_settings');
    // Secondary key not in Tier-3 dict falls back cleanly to English, never raw key
    expect(screen.getByTestId('fallback-key').textContent).toBe(enTranslations['shared_care.subtitle']);

    // Switch to Manipuri
    fireEvent.click(screen.getByText('Switch Manipuri'));
    expect(screen.getByTestId('active-lang').textContent).toBe('mni');
    expect(document.documentElement.lang).toBe('mni');

    // Switch to Urdu (RTL)
    fireEvent.click(screen.getByText('Switch Urdu'));
    expect(screen.getByTestId('active-lang').textContent).toBe('ur');
    expect(screen.getByTestId('active-dir').textContent).toBe('rtl');
    expect(document.documentElement.dir).toBe('rtl');

    // Unmount and remount to verify persistence across refresh
    unmount();
    render(
      <BrowserRouter>
        <AuthProvider>
          <LanguageProvider>
            <LanguageHarness />
          </LanguageProvider>
        </AuthProvider>
      </BrowserRouter>
    );
    expect(screen.getByTestId('active-lang').textContent).toBe('ur');
    expect(document.documentElement.dir).toBe('rtl');

    // Verify every single one of the 23 languages resolves core keys without leaking raw keys
    for (const meta of ALL_LANGUAGES) {
      expect(translate(meta.code, 'nav.home')).not.toBe('nav.home');
      expect(translate(meta.code, 'app.title')).not.toBe('app.title');
    }
  });
});
