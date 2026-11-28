import React from 'react';
import { RefreshCw, Home, AlertTriangle } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  compact?: boolean;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Dementia-friendly ErrorBoundary that prevents canvas, game, or UI crashes
 * from freezing navigation or leaving the patient on a blank screen.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected display error',
    };
  }

  componentDidCatch(_error: Error, _errorInfo: React.ErrorInfo): void {
    // Error captured cleanly without crashing the React tree
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const {
      fallbackTitle = 'Something paused gently',
      fallbackMessage = 'You are safe. Tap below to continue or return to your home screen.',
      compact = false,
    } = this.props;

    if (compact) {
      return (
        <div
          role="alert"
          className="rounded-3xl border-2 border-purple-200 dark:border-purple-700 bg-white dark:bg-slate-900 p-5 text-center space-y-3 shadow-soft-purple"
        >
          <div className="w-12 h-12 rounded-2xl bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-200 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-base font-bold text-saksham-darkText dark:text-slate-100">{fallbackTitle}</h3>
          <p className="text-sm text-gray-600 dark:text-slate-300">{fallbackMessage}</p>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Try Again</span>
          </button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="min-h-[60vh] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full rounded-3xl border-2 border-purple-200 dark:border-purple-700 bg-white dark:bg-slate-900 p-7 text-center space-y-5 shadow-soft-purple">
          <div className="w-16 h-16 rounded-2xl bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-200 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-8 h-8" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-extrabold text-saksham-darkText dark:text-slate-100">{fallbackTitle}</h2>
          <p className="text-sm text-gray-600 dark:text-slate-300 leading-relaxed">{fallbackMessage}</p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[52px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-base transition cursor-pointer"
            >
              <RefreshCw className="w-5 h-5" aria-hidden="true" />
              <span>Try Again</span>
            </button>
            <a
              href="/patient"
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[52px] rounded-2xl bg-lavender-100 dark:bg-slate-800 hover:bg-lavender-200 dark:hover:bg-slate-700 text-purple-900 dark:text-purple-200 font-bold text-base transition"
            >
              <Home className="w-5 h-5" aria-hidden="true" />
              <span>Go Home</span>
            </a>
          </div>
        </div>
      </div>
    );
  }
}
