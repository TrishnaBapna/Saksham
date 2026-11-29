import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { RegistrationForm } from '../components/RegistrationForm.js';
import { RegistrationService } from '../services/registrationService.js';
import { PatientRegistrationData } from '../types/auth.types.js';
import { ArrowLeft, Sparkles, Heart } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext.js';
import { getAuthUi } from '../../portals/utils/portalTranslation.js';
import { LanguageSwitcherPill } from '../../../components/layout/LanguageSwitcherPill.js';
import '../styles/auth.css';

export const PatientRegistrationPage: React.FC = () => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const ui = getAuthUi(language);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleRegister = async (data: PatientRegistrationData) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      await RegistrationService.registerPatient(data);
      navigate('/patient');
    } catch (err: any) {
      setErrorMessage(err.message || 'Registration failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-lavender-50 via-white to-pink-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex items-center justify-center p-4 py-8">
      <div className="max-w-lg w-full bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 md:p-8 border-2 border-purple-200 dark:border-slate-700 shadow-soft-purple">
        {/* Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-5 pb-3 border-b border-purple-100 dark:border-slate-800">
          <Link
            to="/login?role=patient"
            className="text-xs font-bold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>{ui.regBackToSignIn}</span>
          </Link>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <LanguageSwitcherPill />
            <span className="text-[11px] font-bold text-purple-700 dark:text-purple-200 bg-purple-50 dark:bg-purple-950/60 px-2.5 py-1 rounded-full border border-purple-200 dark:border-purple-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
              <Heart className="w-3 h-3 text-rose-500 fill-rose-500 shrink-0" />
              <span>{ui.regPatientBadge}</span>
            </span>
          </div>
        </div>

        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center mx-auto mb-2 shadow-xs">
            <Sparkles className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-saksham-darkText">{ui.regJoinTitle}</h1>
          <p className="text-xs text-gray-500 mt-1">
            {ui.regJoinSub}
          </p>
        </div>

        {/* Form */}
        <RegistrationForm
          role="patient"
          onSubmit={handleRegister}
          isLoading={isLoading}
          errorMessage={errorMessage}
        />

        <div className="mt-5 text-center text-xs text-gray-500">
          {ui.regAlreadyAcct}{' '}
          <Link to="/login?role=patient" className="font-bold text-purple-700 hover:underline">
            {ui.regSignInHere}
          </Link>
        </div>
      </div>
    </div>
  );
};
