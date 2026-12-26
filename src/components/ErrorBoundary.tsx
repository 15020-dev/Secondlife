import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
  onGoHome?: () => void;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  errorMessage: string;
}

function detectChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('ChunkLoadError') ||
    msg.includes('Loading chunk')
  );
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const isChunk = detectChunkLoadError(error);
    return {
      hasError: true,
      isChunkError: isChunk,
      errorMessage: isChunk
        ? 'Pembaruan halaman terdeteksi atau koneksi sempat terputus. Muat ulang halaman untuk melanjutkan.'
        : 'Halaman ini mengalami gangguan tak terduga. Kamu bisa mencoba memuat ulang bagian ini.',
    };
  }

  componentDidCatch(error: unknown) {
    console.error('[SECOND LIFE ErrorBoundary]', error);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false, errorMessage: '' });
    }
  }

  handleRetry = () => {
    if (this.state.isChunkError) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, isChunkError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="mx-auto my-6 max-w-lg rounded-3xl border border-[#D12C4A]/20 bg-white p-6 text-center shadow-[0_16px_42px_rgba(2,44,34,0.08)] dark:border-[#FDA4AF]/20 dark:bg-[#0E2720]"
      >
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="font-heading text-lg font-bold text-[#172B25] dark:text-[#EAF4F1]">
          {this.props.fallbackTitle || 'Terjadi Gangguan Tampilan'}
        </h2>
        <p className="mt-2 text-xs leading-relaxed font-medium text-[#3F5951] sm:text-sm dark:text-[#B4CDC6]">
          {this.state.errorMessage}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#064E3B] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {this.state.isChunkError ? 'Muat Ulang Halaman' : 'Coba Muat Ulang'}
          </button>
          {this.props.onGoHome && (
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, isChunkError: false, errorMessage: '' });
                this.props.onGoHome?.();
              }}
              className="sl-btn-secondary inline-flex min-h-[42px] items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold"
            >
              <Home className="h-3.5 w-3.5" />
              Kembali ke Beranda
            </button>
          )}
        </div>
      </div>
    );
  }
}
