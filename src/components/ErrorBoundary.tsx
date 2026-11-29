import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { sanitizeUserFacingError } from '../services/authValidation.ts';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: sanitizeUserFacingError(
        error?.message,
        'An unexpected error occurred while displaying this page. Please reload and try again.'
      ),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Study Buddy ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#121212] text-[#F5F5F5] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#242424] border border-[#383838] rounded-xl p-8 space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-semibold font-display text-[#F5F5F5]">
                Something went wrong in Study Buddy
              </h1>
            </div>
            <p className="text-sm font-body text-[#AEB4BC] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Study Buddy
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
