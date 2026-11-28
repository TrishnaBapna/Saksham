import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext.js';
import {
  SupportedLanguage,
  LanguageMetadata,
  ALL_LANGUAGES,
  LANGUAGE_MAP,
  getLanguageMetadata,
  isRTLLanguage,
  translate,
  formatDate as formatI18nDate,
  formatTime as formatI18nTime,
  formatNumber as formatI18nNumber,
} from '../i18n/index.js';

export type { SupportedLanguage, LanguageMetadata };

export type ReadingPreference = 'text' | 'audio' | 'both';

export interface MultilingualPreferences {
  displayLanguage: SupportedLanguage;
  spokenInputLanguages: SupportedLanguage[];
  responseLanguage: SupportedLanguage;
  readingPreference: ReadingPreference;
  autoDetectSpokenLanguage: boolean;
  allowCodeSwitching: boolean;
}

export interface LanguageOption {
  code: SupportedLanguage;
  name: string;
  nativeName: string;
  script?: string;
  direction?: 'ltr' | 'rtl';
}

export const LANGUAGE_OPTIONS: LanguageOption[] = ALL_LANGUAGES.map((l) => ({
  code: l.code,
  name: l.name,
  nativeName: l.nativeName,
  script: l.script,
  direction: l.direction,
}));

interface LanguageContextType {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  languageMeta: LanguageMetadata;
  isRTL: boolean;
  t: (key: string, params?: Record<string, string | number>, count?: number) => string;
  formatDate: (date: Date, options?: Intl.DateTimeFormatOptions) => string;
  formatTime: (date: Date) => string;
  formatNumber: (num: number) => string;
  allLanguages: LanguageMetadata[];
  previewLanguage: SupportedLanguage | null;
  setPreviewLanguage: (lang: SupportedLanguage | null) => void;
  isLanguageModalOpen: boolean;
  setIsLanguageModalOpen: (open: boolean) => void;
  confirmLanguage: (lang: SupportedLanguage) => void;
  // Priority 1: Decoupled Multilingual Preferences
  preferences: MultilingualPreferences;
  displayLanguage: SupportedLanguage;
  spokenInputLanguages: SupportedLanguage[];
  responseLanguage: SupportedLanguage;
  readingPreference: ReadingPreference;
  autoDetectSpokenLanguage: boolean;
  allowCodeSwitching: boolean;
  setSpokenInputLanguages: (langs: SupportedLanguage[]) => void;
  setResponseLanguage: (lang: SupportedLanguage) => void;
  setReadingPreference: (pref: ReadingPreference) => void;
  setAutoDetectSpokenLanguage: (enabled: boolean) => void;
  setAllowCodeSwitching: (enabled: boolean) => void;
  updatePreferences: (partial: Partial<MultilingualPreferences>) => void;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  let authContext: any = null;
  try {
    authContext = useAuth();
  } catch {
    authContext = null;
  }
  const currentUser = authContext?.currentUser ?? null;
  const userScopedId = currentUser?.uid ? `user_${currentUser.uid}` : 'guest';

  // Account-scoped storage keys
  const langStorageKey = `saksham_lang_${userScopedId}`;
  const hasSelectedKey = `saksham_has_selected_lang_${userScopedId}`;
  const multiPrefStorageKey = `saksham_multilingual_prefs_${userScopedId}`;

  // Initial language resolution: account-scoped -> explicit guest choice -> default 'en'
  const [language, setLanguageState] = useState<SupportedLanguage>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(langStorageKey) as SupportedLanguage | null;
      if (saved && LANGUAGE_MAP[saved]) {
        return saved;
      }
      if (userScopedId !== 'guest') {
        const guestSelected = window.localStorage.getItem('saksham_has_selected_lang_guest') === 'true';
        const guestLang = window.localStorage.getItem('saksham_lang_guest') as SupportedLanguage | null;
        if (guestSelected && guestLang && LANGUAGE_MAP[guestLang]) {
          return guestLang;
        }
      }
    }
    return 'en';
  });

  // Priority 1: Decoupled Multilingual Preferences state
  const [preferences, setPreferencesState] = useState<MultilingualPreferences>(() => {
    const defaultPrefs: MultilingualPreferences = {
      displayLanguage: language,
      spokenInputLanguages: ['en', 'hi', 'mr'],
      responseLanguage: language,
      readingPreference: 'both',
      autoDetectSpokenLanguage: true,
      allowCodeSwitching: true,
    };
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(multiPrefStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            ...defaultPrefs,
            ...parsed,
            displayLanguage: parsed.displayLanguage || language,
            responseLanguage: parsed.responseLanguage || language,
          };
        }
      } catch {
        // Fallback to default
      }
    }
    return defaultPrefs;
  });

  const [previewLanguage, setPreviewLanguage] = useState<SupportedLanguage | null>(null);
  const [isLanguageModalOpen, setIsLanguageModalOpen] = useState<boolean>(false);

  // Keep state synchronized when switching accounts or logging in
  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      let saved = window.localStorage.getItem(langStorageKey) as SupportedLanguage | null;
      let rawPrefs = window.localStorage.getItem(multiPrefStorageKey);

      // Carry forward explicit pre-login guest language choice once when account has no saved override
      if ((!saved || !LANGUAGE_MAP[saved]) && userScopedId !== 'guest') {
        const guestSelected = window.localStorage.getItem('saksham_has_selected_lang_guest') === 'true';
        const guestLang = window.localStorage.getItem('saksham_lang_guest') as SupportedLanguage | null;
        if (guestSelected && guestLang && LANGUAGE_MAP[guestLang]) {
          saved = guestLang;
          window.localStorage.setItem(langStorageKey, guestLang);
          window.localStorage.setItem(hasSelectedKey, 'true');
          if (!rawPrefs) {
            const guestPrefs = window.localStorage.getItem('saksham_multilingual_prefs_guest');
            if (guestPrefs) {
              rawPrefs = guestPrefs;
              window.localStorage.setItem(multiPrefStorageKey, guestPrefs);
            }
          }
        }
      }

      const initialLang = saved && LANGUAGE_MAP[saved] ? saved : 'en';
      setLanguageState(initialLang);

      const defaultSpoken: SupportedLanguage[] = (
        [initialLang, 'en', 'hi', 'mr'] as SupportedLanguage[]
      ).filter((v, i, a) => a.indexOf(v) === i);

      try {
        if (rawPrefs) {
          const parsed = JSON.parse(rawPrefs);
          setPreferencesState({
            displayLanguage: parsed.displayLanguage || initialLang,
            spokenInputLanguages: parsed.spokenInputLanguages || defaultSpoken,
            responseLanguage: parsed.responseLanguage || initialLang,
            readingPreference: parsed.readingPreference || 'both',
            autoDetectSpokenLanguage: parsed.autoDetectSpokenLanguage !== false,
            allowCodeSwitching: parsed.allowCodeSwitching !== false,
          });
        } else {
          setPreferencesState({
            displayLanguage: initialLang,
            spokenInputLanguages: defaultSpoken,
            responseLanguage: initialLang,
            readingPreference: 'both',
            autoDetectSpokenLanguage: true,
            allowCodeSwitching: true,
          });
        }
      } catch {
        // storage error
      }

      // Language selection modal remains available on demand via Globe icon or Profile settings
    }
  }, [userScopedId, langStorageKey, hasSelectedKey, multiPrefStorageKey]);

  const savePreferences = useCallback((updated: MultilingualPreferences) => {
    setPreferencesState(updated);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(multiPrefStorageKey, JSON.stringify(updated));
      } catch {
        // storage error
      }
    }
  }, [multiPrefStorageKey]);

  const updatePreferences = useCallback((partial: Partial<MultilingualPreferences>) => {
    setPreferencesState((prev) => {
      const updated: MultilingualPreferences = {
        ...prev,
        ...partial,
      };
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(multiPrefStorageKey, JSON.stringify(updated));
        } catch {
          // storage error
        }
      }
      return updated;
    });
  }, [multiPrefStorageKey]);

  const setSpokenInputLanguages = useCallback((langs: SupportedLanguage[]) => {
    updatePreferences({ spokenInputLanguages: langs });
  }, [updatePreferences]);

  const setResponseLanguage = useCallback((lang: SupportedLanguage) => {
    if (!LANGUAGE_MAP[lang]) return;
    updatePreferences({ responseLanguage: lang });
  }, [updatePreferences]);

  const setReadingPreference = useCallback((pref: ReadingPreference) => {
    updatePreferences({ readingPreference: pref });
  }, [updatePreferences]);

  const setAutoDetectSpokenLanguage = useCallback((enabled: boolean) => {
    updatePreferences({ autoDetectSpokenLanguage: enabled });
  }, [updatePreferences]);

  const setAllowCodeSwitching = useCallback((enabled: boolean) => {
    updatePreferences({ allowCodeSwitching: enabled });
  }, [updatePreferences]);

  // Apply document direction and language code to root HTML element
  const activeLanguage = previewLanguage || language;
  const languageMeta = getLanguageMetadata(activeLanguage);
  const isRTL = isRTLLanguage(activeLanguage);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = languageMeta.code;
      document.documentElement.dir = languageMeta.direction;

      if (languageMeta.direction === 'rtl') {
        document.documentElement.classList.add('rtl-mode');
      } else {
        document.documentElement.classList.remove('rtl-mode');
      }
    }
  }, [languageMeta]);

  const spokenInputLangsRef = React.useRef<SupportedLanguage[]>(preferences.spokenInputLanguages);
  spokenInputLangsRef.current = preferences.spokenInputLanguages;

  const setLanguage = useCallback((newLang: SupportedLanguage) => {
    if (!LANGUAGE_MAP[newLang]) return;
    setPreviewLanguage(null);
    setLanguageState(newLang);
    const prevSpoken = spokenInputLangsRef.current || ['en', 'hi', 'mr'];
    const nextSpoken =
      prevSpoken[0] === newLang ? prevSpoken : [newLang, ...prevSpoken.filter((l) => l !== newLang)];
    updatePreferences({
      displayLanguage: newLang,
      responseLanguage: newLang,
      spokenInputLanguages: nextSpoken,
    });
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(langStorageKey, newLang);
      window.localStorage.setItem(hasSelectedKey, 'true');
      window.dispatchEvent(new CustomEvent('saksham:language-changed', { detail: newLang }));
    }
  }, [hasSelectedKey, langStorageKey, updatePreferences]);

  const confirmLanguage = useCallback((newLang: SupportedLanguage) => {
    setLanguage(newLang);
    setPreviewLanguage(null);
    setIsLanguageModalOpen(false);
  }, [setLanguage]);

  const t = useCallback((key: string, params?: Record<string, string | number>, count?: number): string => {
    return translate(activeLanguage, key, params, count);
  }, [activeLanguage]);

  const formatDate = useCallback((date: Date, options?: Intl.DateTimeFormatOptions): string => {
    return formatI18nDate(date, activeLanguage, options);
  }, [activeLanguage]);

  const formatTime = useCallback((date: Date): string => {
    return formatI18nTime(date, activeLanguage);
  }, [activeLanguage]);

  const formatNumber = useCallback((num: number): string => {
    return formatI18nNumber(num, activeLanguage);
  }, [activeLanguage]);

  // Retain savePreferences in scope cleanly if referenced by extensions
  void savePreferences;

  const contextValue = useMemo<LanguageContextType>(
    () => ({
      language,
      setLanguage,
      languageMeta,
      isRTL,
      t,
      formatDate,
      formatTime,
      formatNumber,
      allLanguages: ALL_LANGUAGES,
      previewLanguage,
      setPreviewLanguage,
      isLanguageModalOpen,
      setIsLanguageModalOpen,
      confirmLanguage,
      // Decoupled Preferences
      preferences,
      displayLanguage: preferences.displayLanguage,
      spokenInputLanguages: preferences.spokenInputLanguages,
      responseLanguage: preferences.responseLanguage,
      readingPreference: preferences.readingPreference,
      autoDetectSpokenLanguage: preferences.autoDetectSpokenLanguage,
      allowCodeSwitching: preferences.allowCodeSwitching,
      setSpokenInputLanguages,
      setResponseLanguage,
      setReadingPreference,
      setAutoDetectSpokenLanguage,
      setAllowCodeSwitching,
      updatePreferences,
    }),
    [
      language,
      setLanguage,
      languageMeta,
      isRTL,
      t,
      formatDate,
      formatTime,
      formatNumber,
      previewLanguage,
      isLanguageModalOpen,
      confirmLanguage,
      preferences,
      setSpokenInputLanguages,
      setResponseLanguage,
      setReadingPreference,
      setAutoDetectSpokenLanguage,
      setAllowCodeSwitching,
      updatePreferences,
    ]
  );

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
};

const defaultPreferences: MultilingualPreferences = {
  displayLanguage: 'en',
  spokenInputLanguages: ['en', 'hi', 'mr'],
  responseLanguage: 'en',
  readingPreference: 'both',
  autoDetectSpokenLanguage: true,
  allowCodeSwitching: true,
};

const defaultLanguageContext: LanguageContextType = {
  language: 'en',
  setLanguage: () => {},
  isRTL: false,
  languageMeta: ALL_LANGUAGES[0],
  allLanguages: ALL_LANGUAGES,
  t: (key: string, params?: Record<string, string | number>) => translate('en', key, params),
  previewLanguage: 'en',
  setPreviewLanguage: () => {},
  isLanguageModalOpen: false,
  setIsLanguageModalOpen: () => {},
  confirmLanguage: () => {},
  formatDate: (date: Date | number, options?: Intl.DateTimeFormatOptions) => formatI18nDate(date, 'en', options),
  formatTime: (date: Date | number) => formatI18nTime(date, 'en'),
  formatNumber: (num: number) => formatI18nNumber(num, 'en'),
  preferences: defaultPreferences,
  displayLanguage: 'en',
  spokenInputLanguages: ['en', 'hi', 'mr'],
  responseLanguage: 'en',
  readingPreference: 'both',
  autoDetectSpokenLanguage: true,
  allowCodeSwitching: true,
  setSpokenInputLanguages: () => {},
  setResponseLanguage: () => {},
  setReadingPreference: () => {},
  setAutoDetectSpokenLanguage: () => {},
  setAllowCodeSwitching: () => {},
  updatePreferences: () => {},
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    return defaultLanguageContext;
  }
  return context;
};
