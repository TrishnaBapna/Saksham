import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext.js';
import { Home, Users, Gamepad2, User } from 'lucide-react';

export const BottomNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useLanguage();

  // Milestone 1 Navigation: Centralized Care Sanctuary
  // The Daily Routine experience is integrated directly on the Home page (/patient).
  // Redundant '/patient/routines' tab removed from bottom nav.
  const navItems = [
    { path: '/patient', label: t('nav.home'), icon: Home, exact: true },
    { path: '/patient/loved-ones', label: t('nav.family'), icon: Users },
    { path: '/patient/mind-games', label: t('nav.games'), icon: Gamepad2 },
    { path: '/patient/profile', label: t('nav.profile'), icon: User },
  ];

  const isActive = (itemPath: string, exact?: boolean) => {
    if (exact) return location.pathname === itemPath;
    return location.pathname.startsWith(itemPath);
  };

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-purple-100 dark:border-slate-800 py-2 px-3 shadow-lg"
      aria-label="Patient Bottom Navigation"
    >
      <div className="max-w-md mx-auto flex items-center justify-around">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path, item.exact);
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center justify-center py-1.5 px-3.5 rounded-2xl transition-all duration-200 min-w-[70px] min-h-[56px] cursor-pointer ${
                active
                  ? 'text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/40 font-extrabold scale-105'
                  : 'text-gray-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-300 hover:bg-gray-50 dark:hover:bg-slate-800 font-semibold'
              }`}
              aria-current={active ? 'page' : undefined}
              aria-label={item.label}
            >
              <Icon className={`w-6 h-6 mb-0.5 transition-transform ${active ? 'scale-110 text-purple-700 dark:text-purple-300' : ''}`} />
              <span className="text-xs tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
