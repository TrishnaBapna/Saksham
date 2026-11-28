import React from 'react';
import { UserRole } from '../types/auth.types.js';
import { useLanguage } from '../../../context/LanguageContext.js';
import { getAuthUi } from '../../portals/utils/portalTranslation.js';
import { Sparkles, User, HeartHandshake, Stethoscope, ShieldCheck, ArrowRight } from 'lucide-react';
import '../styles/auth.css';

interface RoleSelectorProps {
  onSelectRole: (role: UserRole) => void;
}

export const RoleSelector: React.FC<RoleSelectorProps> = ({ onSelectRole }) => {
  const { t, language } = useLanguage();
  const ui = getAuthUi(language);
  const assistedUi = (
    {
      hi: {
        badge: 'डिफ़ॉल्ट • अनुशंसित',
        heading: 'क्या आप अपनी दैनिक देखभाल और गतिविधियों के लिए आए हैं?',
        sub: 'रोगी साइन-इन के लिए बटन दबाएँ, या नीचे दूसरी भूमिका चुनें।',
        cta: 'रोगी के रूप में आगे बढ़ें',
      },
      mr: {
        badge: 'डीफॉल्ट • शिफारस केलेले',
        heading: 'तुम्ही तुमच्या दैनंदिन काळजी आणि उपक्रमांसाठी आला आहात का?',
        sub: 'रुग्ण साइन-इनसाठी बटण दाबा किंवा खाली दुसरी भूमिका निवडा.',
        cta: 'रुग्ण म्हणून पुढे जा',
      },
      bn: {
        badge: 'ডিফল্ট • প্রস্তাবিত',
        heading: 'আপনি কি আপনার দৈনন্দিন যত্ন ও কার্যক্রমের জন্য এসেছেন?',
        sub: 'রোগী সাইন-ইন করতে বোতামে ট্যাপ করুন, অথবা নিচে অন্য ভূমিকা বেছে নিন।',
        cta: 'রোগী হিসেবে এগিয়ে যান',
      },
      ta: {
        badge: 'இயல்புநிலை • பரிந்துரைக்கப்பட்டது',
        heading: 'உங்கள் தினசரி பராமரிப்பு மற்றும் செயல்பாடுகளுக்காக வந்துள்ளீர்களா?',
        sub: 'நோயாளி உள்நுழைவுக்கு பொத்தானைத் தட்டவும் அல்லது கீழே வேறு பங்கைத் தேர்ந்தெடுக்கவும்.',
        cta: 'நோயாளியாகத் தொடரவும்',
      },
      te: {
        badge: 'డిఫాల్ట్ • సిఫార్సు చేయబడింది',
        heading: 'మీరు మీ రోజువారీ సంరక్షణ & కార్యకలాపాల కోసం వచ్చారా?',
        sub: 'పేషెంట్ సైన్-ఇన్ కోసం బటన్ నొక్కండి లేదా క్రింద మరొక పాత్రను ఎంచుకోండి.',
        cta: 'పేషెంట్‌గా కొనసాగండి',
      },
      kn: {
        badge: 'ಡೀಫಾಲ್ಟ್ • ಶಿಫಾರಸು ಮಾಡಲಾಗಿದೆ',
        heading: 'ನೀವು ನಿಮ್ಮ ದೈನಂದಿನ ಆರೈಕೆ ಮತ್ತು ಚಟುವಟಿಕೆಗಳಿಗಾಗಿ ಬಂದಿದ್ದೀರಾ?',
        sub: 'ರೋಗಿ ಸೈನ್-ಇನ್‌ಗಾಗಿ ಬಟನ್ ಒತ್ತಿರಿ ಅಥವಾ ಕೆಳಗೆ ಬೇರೆ ಪಾತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
        cta: 'ರೋಗಿಯಾಗಿ ಮುಂದುವರಿಯಿರಿ',
      },
    } as Record<string, { badge: string; heading: string; sub: string; cta: string }>
  )[language] || {
    badge: 'Default • Recommended',
    heading: 'Are you here for your daily care & activities?',
    sub: 'Tap the button to enter Patient Sign-In, or choose another role below.',
    cta: 'Continue as Patient',
  };
  const roles = [
    {
      id: 'patient' as UserRole,
      title: language === 'en' ? t('login.patient_sanctuary') || ui.patientTitle : ui.patientTitle,
      tagline: language === 'en' ? t('login.patient_tagline') || ui.patientTagline : ui.patientTagline,
      description: ui.patientDesc,
      icon: User,
      badge: ui.patientBadge,
      colorClass: 'border-purple-200 hover:border-purple-500 bg-gradient-to-br from-white via-purple-50/40 to-pink-50/30 dark:from-slate-900 dark:via-slate-900 dark:to-purple-950/40',
      iconBg: 'bg-purple-100 text-purple-700',
      badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
      buttonBg: 'bg-purple-600 hover:bg-purple-700 text-white',
    },
    {
      id: 'caregiver' as UserRole,
      title: ui.caregiverTitle,
      tagline: ui.caregiverTagline,
      description: ui.caregiverDesc,
      icon: HeartHandshake,
      badge: ui.caregiverBadge,
      colorClass: 'border-teal-200 hover:border-teal-500 bg-gradient-to-br from-white via-teal-50/40 to-sky-50/30 dark:from-slate-900 dark:via-slate-900 dark:to-teal-950/40',
      iconBg: 'bg-teal-100 text-teal-700',
      badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
      buttonBg: 'bg-teal-600 hover:bg-teal-700 text-white',
    },
    {
      id: 'doctor' as UserRole,
      title: language === 'en' ? t('login.doctor_console') || ui.doctorTitle : ui.doctorTitle,
      tagline: language === 'en' ? t('login.doctor_tagline') || ui.doctorTagline : ui.doctorTagline,
      description: ui.doctorDesc,
      icon: Stethoscope,
      badge: ui.doctorBadge,
      colorClass: 'border-blue-200 hover:border-blue-500 bg-gradient-to-br from-white via-blue-50/40 to-indigo-50/30 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/40',
      iconBg: 'bg-blue-100 text-blue-700',
      badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
      buttonBg: 'bg-blue-600 hover:bg-blue-700 text-white',
    },
    {
      id: 'admin' as UserRole,
      title: ui.adminTitle,
      tagline: ui.adminTagline,
      description: ui.adminDesc,
      icon: ShieldCheck,
      badge: ui.adminBadge,
      colorClass: 'border-slate-300 hover:border-slate-600 bg-gradient-to-br from-white via-slate-50 to-gray-100/50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800',
      iconBg: 'bg-slate-200 text-slate-800',
      badgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
      buttonBg: 'bg-slate-900 hover:bg-black text-white',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 md:py-12">
      {/* Brand Header */}
      <div className="text-center max-w-2xl mx-auto mb-10 md:mb-14 space-y-3">
        <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-purple-100 text-purple-800 text-xs font-bold border border-purple-200 shadow-xs mb-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{ui.brandPill}</span>
        </div>

        <div className="flex items-center justify-center space-x-3">
          <div className="w-12 h-12 md:w-14 md:h-14 rounded-3xl bg-gradient-to-tr from-purple-600 to-lavender-500 flex items-center justify-center text-white shadow-soft-purple">
            <Sparkles className="w-7 h-7" />
          </div>
          <div className="text-left">
            <h1 className="text-3xl md:text-4xl font-extrabold text-saksham-darkText tracking-tight">
              {t('app.title')}
            </h1>
            <p className="text-xs font-semibold text-purple-700">{t('app.title_native')} — {t('app.tagline')}</p>
          </div>
        </div>

        <p className="text-sm md:text-base text-gray-600 leading-relaxed pt-2">
          {ui.roleWelcome}
        </p>
      </div>

      {/* Assisted Entry Default Banner (Patient Selected by Default) */}
      <div className="mb-8 rounded-3xl border-2 border-purple-300 dark:border-purple-700 bg-gradient-to-r from-purple-50 via-white to-lavender-50 dark:from-slate-800 dark:via-slate-900 dark:to-purple-950/40 p-5 md:p-6 shadow-soft-purple flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4 text-center sm:text-left">
          <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <User className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/60 px-2.5 py-0.5 rounded-full mb-1">
              {assistedUi.badge}
            </span>
            <h2 className="text-lg md:text-xl font-extrabold text-saksham-darkText dark:text-slate-100">
              {assistedUi.heading}
            </h2>
            <p className="text-xs md:text-sm text-gray-600 dark:text-slate-300 mt-0.5">
              {assistedUi.sub}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSelectRole('patient')}
          data-testid="assisted-default-patient-btn"
          className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-6 py-4 min-h-[56px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-base shadow-md transition cursor-pointer focus:outline-none focus:ring-4 focus:ring-purple-300"
        >
          <span>{assistedUi.cta}</span>
          <ArrowRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Role Selection Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
        {roles.map((role) => {
          const Icon = role.icon;
          const isDefaultPatient = role.id === 'patient';
          return (
            <div
              key={role.id}
              onClick={() => onSelectRole(role.id)}
              className={`rounded-3xl p-6 md:p-7 border-2 auth-card-transition auth-card-hover cursor-pointer flex flex-col justify-between shadow-xs ${role.colorClass} ${
                isDefaultPatient ? 'ring-2 ring-purple-400/70' : ''
              }`}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onSelectRole(role.id)}
              aria-label={`${ui.selectAriaPrefix} ${role.title}`}
              data-testid={`role-card-${role.id}`}
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-xs ${role.iconBg}`}>
                    <Icon className="w-7 h-7" />
                  </div>
                  <span className={`text-[11px] font-bold px-3 py-1 rounded-full border ${role.badgeClass}`}>
                    {role.badge}
                  </span>
                </div>

                <h3 className="text-xl font-extrabold text-saksham-darkText">{role.title}</h3>
                <p className="text-xs font-bold text-gray-500 mb-2">{role.tagline}</p>
                <p className="text-xs md:text-sm text-gray-600 leading-relaxed mb-6">
                  {role.description}
                </p>
              </div>

              <div className="pt-4 border-t border-gray-200/50 flex items-center justify-between">
                <span className="text-xs font-bold text-gray-700">{ui.accessPortal}</span>
                <button
                  type="button"
                  className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-xs transition ${role.buttonBg}`}
                >
                  <span>{ui.enterBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Security Disclaimer */}
      <div className="mt-12 text-center text-xs text-gray-400 max-w-lg mx-auto">
        {ui.rbacDisclaimer}
      </div>
    </div>
  );
};
