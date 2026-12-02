import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage, SupportedLanguage, LANGUAGE_OPTIONS } from '../../context/LanguageContext.js';
import { useAccessibility } from '../../context/AccessibilityContext.js';
import { Sparkles, Shield, User, Globe, Eye, LogOut, Moon, Sun, AlertTriangle } from 'lucide-react';
import { RoleSwitcherModal } from './RoleSwitcherModal.js';
import { LanguageSelectionModal } from './LanguageSelectionModal.js';
import { NotificationBell } from '../../features/notifications/components/NotificationBell.js';
import { EmergencyResponseModal } from '../../features/safety/components/EmergencyResponseModal.js';
import { EmergencyScenario } from '../../features/safety/services/emergencyRoutingService.js';
import { getEffectivePatientId } from '../../features/auth/services/identityService.js';

export const TopBar: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser, role, signOut } = useAuth();
  const { t, language, setLanguage, isLanguageModalOpen, setIsLanguageModalOpen } = useLanguage();
  const { fontSize, setFontSize, highContrast, setHighContrast, darkMode, setDarkMode } = useAccessibility();
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [sosModalState, setSosModalState] = useState<{
    isOpen: boolean;
    scenario: EmergencyScenario | null;
    details: string;
    hasInjury: boolean;
  }>({
    isOpen: false,
    scenario: null,
    details: '',
    hasInjury: false,
  });

  useEffect(() => {
    const handleOpenSos = (e: Event) => {
      const detail = (e as CustomEvent<{ scenario?: EmergencyScenario; details?: string; hasInjury?: boolean }>).detail;
      setSosModalState({
        isOpen: true,
        scenario: detail?.scenario || null,
        details: detail?.details || '',
        hasInjury: Boolean(detail?.hasInjury),
      });
    };
    window.addEventListener('saksham:open-sos', handleOpenSos);
    return () => window.removeEventListener('saksham:open-sos', handleOpenSos);
  }, []);

  const getRoleBadgeColor = () => {
    switch (role) {
      case 'patient':
        return 'bg-purple-100 text-purple-700 border-purple-200';
      case 'caregiver':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'doctor':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'admin':
        return 'bg-rose-100 text-rose-800 border-rose-200';
    }
  };

  const cycleFontSize = () => {
    if (fontSize === 'normal') setFontSize('large');
    else if (fontSize === 'large') setFontSize('extra-large');
    else setFontSize('normal');
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/95 backdrop-blur-md border-b border-purple-100 dark:border-slate-800 px-3 md:px-6 py-2.5 shadow-xs">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          {/* Brand Logo & Name */}
          <div
            onClick={() => navigate(role === 'patient' ? '/patient' : `/${role}`)}
            className="flex items-center space-x-2.5 cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-lavender-500 flex items-center justify-center text-white shadow-soft-purple group-hover:scale-105 transition-transform">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-1.5">
                <span className="font-extrabold text-xl md:text-2xl text-saksham-darkText tracking-tight">
                  Saksham
                </span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                  सक्षम
                </span>
              </div>
              <p className="text-[11px] text-gray-500 hidden sm:block font-medium">
                {t('app.tagline')}
              </p>
            </div>
          </div>

          {/* Quick Controls: Role Selector, Accessibility, Language */}
          <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
            {/* Language Selector */}
            <div className="flex items-center bg-white border border-gray-200 hover:border-purple-300 rounded-xl px-2.5 py-1 text-xs font-semibold text-gray-700 transition shadow-2xs">
              <button
                type="button"
                onClick={() => setIsLanguageModalOpen(true)}
                className="flex items-center text-purple-600 mr-1 hover:text-purple-800 cursor-pointer"
                title={t('topbar.open_modal_title')}
                aria-label={t('topbar.open_modal_title')}
              >
                <Globe className="w-3.5 h-3.5" />
              </button>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="bg-transparent text-xs font-bold text-gray-800 outline-none cursor-pointer"
                aria-label={t('topbar.select_language_aria')}
                title={t('topbar.select_language_aria')}
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeName} ({opt.name})
                  </option>
                ))}
              </select>
            </div>

            {/* Font Size Scaling (desktop/tablet; mobile accessible via Profile) */}
            <button
              onClick={cycleFontSize}
              className="hidden sm:flex items-center space-x-1 px-2.5 py-1.5 rounded-xl border border-gray-200 hover:border-purple-300 text-xs font-semibold text-gray-700 hover:text-purple-700 transition bg-white"
              title={t('topbar.font_title')}
              aria-label="Toggle font scale"
            >
              <span className="font-bold">A</span>
              <span className="text-[10px] text-gray-500 uppercase">{fontSize === 'extra-large' ? 'XL' : fontSize === 'large' ? 'L' : 'M'}</span>
            </button>

            {/* Dark Mode Toggle (visible on all viewports) */}
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              data-testid="dark-mode-toggle"
              className={`flex items-center justify-center p-2 min-h-[38px] min-w-[38px] rounded-xl border transition cursor-pointer ${
                darkMode
                  ? 'bg-slate-800 text-amber-300 border-slate-600 hover:bg-slate-700'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-purple-300'
              }`}
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* High Contrast Toggle (desktop/tablet; mobile accessible via Profile) */}
            <button
              onClick={() => setHighContrast(!highContrast)}
              className={`hidden sm:flex p-1.5 rounded-xl border transition ${
                highContrast ? 'bg-saksham-darkText text-white border-black' : 'bg-white text-gray-600 border-gray-200'
              }`}
              title={highContrast ? t('topbar.contrast_on') : t('topbar.contrast_off')}
              aria-label="Toggle High Contrast"
            >
              <Eye className="w-4 h-4" />
            </button>

            {/* Asha 2D Live Demo Quick Link */}
            <button
              onClick={() => navigate('/asha-demo')}
              className="hidden md:flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200 text-xs font-bold text-purple-700 transition shadow-2xs"
              title={t('topbar.asha_demo_title')}
              aria-label={t('topbar.asha_demo_title')}
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-600" />
              <span>{t('topbar.asha_demo')}</span>
            </button>

            {/* Restored Patient SOS / Emergency Access Button */}
            {role === 'patient' && (
              <button
                type="button"
                data-testid="topbar-sos-button"
                onClick={() =>
                  setSosModalState({
                    isOpen: true,
                    scenario: null,
                    details: '',
                    hasInjury: false,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm border border-rose-500 transition cursor-pointer whitespace-nowrap shrink-0"
                title="Emergency SOS Assistance"
                aria-label="Emergency SOS Assistance"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>SOS</span>
              </button>
            )}

            {/* Role Switcher Pill */}
            <button
              onClick={() => setShowRoleModal(true)}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold capitalize transition shadow-xs ${getRoleBadgeColor()}`}
              title={t('topbar.role_switch_title')}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{t('topbar.role_label')}: {t(`topbar.role_${role}`)}</span>
            </button>

            {/* In-App Notification Bell */}
            <NotificationBell />

            {/* Profile Avatar */}
            <button
              onClick={() => navigate(role === 'patient' ? '/patient/profile' : `/${role}`)}
              className="w-9 h-9 rounded-full overflow-hidden border-2 border-purple-200 hover:border-purple-400 transition"
              title={currentUser?.displayName || 'User Profile'}
            >
              {currentUser?.photoURL ? (
                <img src={currentUser.photoURL} alt={currentUser.displayName || ''} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-purple-100 flex items-center justify-center text-purple-700">
                  <User className="w-4 h-4" />
                </div>
              )}
            </button>

            {/* Sign Out / Switch User */}
            <button
              onClick={async () => {
                try {
                  await signOut();
                } catch {
                  // Fallback safely
                }
                navigate('/login');
              }}
              className="p-1.5 rounded-xl border border-gray-200 hover:border-purple-300 text-gray-600 hover:text-purple-700 bg-white transition"
              title={t('topbar.sign_out_title')}
              aria-label={t('profile.logout')}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Role Switcher Modal */}
      <RoleSwitcherModal isOpen={showRoleModal} onClose={() => setShowRoleModal(false)} />

      {/* Pan-India 22 Languages Selection Modal */}
      <LanguageSelectionModal
        isOpen={isLanguageModalOpen}
        onClose={() => setIsLanguageModalOpen(false)}
      />

      {/* Restored Emergency & SOS Modal */}
      <EmergencyResponseModal
        isOpen={sosModalState.isOpen}
        onClose={() =>
          setSosModalState({
            isOpen: false,
            scenario: null,
            details: '',
            hasInjury: false,
          })
        }
        patientId={getEffectivePatientId(currentUser)}
        patientName={currentUser?.displayName || 'Patient'}
        initialScenario={sosModalState.scenario}
        initialDetails={sosModalState.details}
        initialHasInjury={sosModalState.hasInjury}
      />
    </>
  );
};
