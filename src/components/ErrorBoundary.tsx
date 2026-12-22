import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f8f8f9] dark:bg-[#0b0b0e] px-6 text-[#111113] dark:text-[#f4f4f6]">
          <div className="max-w-md w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-8 text-center">
            <h1 className="font-display text-2xl font-semibold tracking-tight mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-6 break-words">
              {this.state.errorMessage.slice(0, 220)}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="px-5 py-2.5 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] transition-colors cursor-pointer"
            >
              Reload KinoFrame
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
