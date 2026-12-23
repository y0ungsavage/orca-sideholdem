import { AlertTriangle, RefreshCw, WifiOff, Home } from 'lucide-react';
import { useLocale } from '../i18n';
import type { NetworkErrorInfo } from '../network';

export interface NetworkErrorModalProps {
  error: NetworkErrorInfo;
  onRetry: () => void;
  onBackToLobby: () => void;
}

export function NetworkErrorModal({
  error,
  onRetry,
  onBackToLobby,
}: NetworkErrorModalProps) {
  const { t } = useLocale();
  const isDisconnected = error.code === 'host_disconnected';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="network-error-title"
      data-testid="network-error-modal"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 px-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-[336px] overflow-hidden rounded-3xl border border-white/15 bg-slate-900/90 p-5 text-center shadow-[0_24px_60px_rgba(0,0,0,0.6)] backdrop-blur-xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-400/30 bg-rose-500/15 text-rose-300 shadow-inner">
          {isDisconnected ? (
            <WifiOff className="h-6 w-6" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          )}
        </div>

        <h2
          id="network-error-title"
          className="mt-3.5 text-base font-bold tracking-tight text-white"
        >
          {error.title}
        </h2>

        {error.roomCode && (
          <div className="mt-2 inline-flex items-center rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-widest text-slate-300">
            {t('netError.roomCode', { code: error.roomCode })}
          </div>
        )}

        <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
          {error.message}
        </p>

        <div className="mt-5 flex flex-col gap-2">
          {error.canRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-amber-400 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/20 transition hover:bg-amber-300 active:scale-[0.98]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t('common.retry')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBackToLobby}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 py-2.5 text-sm font-semibold text-white transition hover:bg-white/15 active:scale-[0.98]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>{t('common.backToLobby')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
