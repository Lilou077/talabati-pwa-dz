import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  name: string;
  message: string;
  stack: string;
  componentStack: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {
    hasError: false,
    name: '',
    message: '',
    stack: '',
    componentStack: '',
  };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      name: error?.name || 'Error',
      message: error?.message || String(error) || 'Unexpected runtime error',
      stack: error?.stack || '',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Talabati ErrorBoundary caught:', error, info);
    this.setState({
      name: error?.name || 'Error',
      message: error?.message || String(error),
      stack: error?.stack || '',
      componentStack: info?.componentStack || '',
    });
  }

  handleResetAndReload = () => {
    try {
      localStorage.removeItem('talabati_session_v1');
      localStorage.removeItem('bootstrapped_v1');
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="ltr"
          className="flex min-h-screen items-center justify-center bg-[#F8F9FA] p-4 sm:p-6 font-sans"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-red-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  طلباتي — Talabati Runtime Error
                </h1>
                <p className="mt-1 text-sm font-semibold text-[#C81E2B] break-words">
                  {this.state.name}: {this.state.message}
                </p>
              </div>
            </div>

            {this.state.stack && (
              <div>
                <div className="mb-1 text-xs font-semibold text-slate-500">
                  Stack Trace
                </div>
                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 text-[11px] leading-relaxed text-emerald-200 font-mono whitespace-pre-wrap break-words">
                  {this.state.stack}
                </pre>
              </div>
            )}

            {this.state.componentStack && (
              <div>
                <div className="mb-1 text-xs font-semibold text-slate-500">
                  Component Stack
                </div>
                <pre className="max-h-40 overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-3 text-[11px] leading-relaxed text-slate-700 font-mono whitespace-pre-wrap break-words">
                  {this.state.componentStack}
                </pre>
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#006E3A] px-4 text-sm font-semibold text-white cursor-pointer"
              >
                Reload
              </button>
              <button
                type="button"
                onClick={this.handleResetAndReload}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 cursor-pointer"
              >
                Reset Session &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
