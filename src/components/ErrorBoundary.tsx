import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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
      message: error?.message || 'Unexpected application error.',
    };
  }

  render() {
    if (this.state.hasError) {
      let readableMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed?.error) {
          readableMessage = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
        }
      } catch {
        // Keep raw message
      }

      return (
        <div className="min-h-screen bg-[#05070D] text-white flex items-center justify-center p-6">
          <div className="dope-card-elevated max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold text-white">Application Notice</h2>
            </div>
            <p className="text-sm text-[#C5D0DF] break-words">{readableMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="dope-btn-primary w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold min-h-[44px]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload DOPE CLOUD TRADING</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
