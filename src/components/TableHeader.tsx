import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, LogOut, X } from 'lucide-react';
import { isSquidAlivePlayer } from '../engine/game';
import { useLocale } from '../i18n';
import { useTableStore } from '../store/useTableStore';
import { HandRankings } from './HandRankings';
import { LogLedgerDrawer } from './LogLedgerDrawer';
import { SquidToken } from './SquidToken';
import { getDisplayedSquidPlayers, useTableChoreography } from './useTableChoreography'; // CHANGED

export function TableHeader() {
  const { t } = useLocale();
  const mode = useTableStore((s) => s.mode);
  const roomCode = useTableStore((s) => s.roomCode);
  const peerCount = useTableStore((s) => s.peerCount);
  const gameState = useTableStore((s) => s.gameState);
  const dealSeq = useTableStore((s) => s.dealSeq); // CHANGED
  const localPlayerId = useTableStore((s) => s.localPlayerId); // CHANGED
  const soundEnabled = useTableStore((s) => s.settings.soundEnabled);
  const updateSettings = useTableStore((s) => s.updateSettings);
  const leaveTable = useTableStore((s) => s.leaveTable);
  const choreography = useTableChoreography(gameState, mode, dealSeq, localPlayerId); // CHANGED

  const [copied, setCopied] = useState(false);
  const [peekOpen, setPeekOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable in some contexts
    }
  };

  const variant = gameState?.config.variant ?? 'standard';
  const isShortDeck = variant === 'short_deck';
  const squidEnabled = Boolean(gameState?.config.squidGameEnabled);
  const squidPlayers = squidEnabled && gameState // CHANGED
    ? getDisplayedSquidPlayers(gameState, dealSeq, choreography)
    : [];
  const zeroSquidCount = squidPlayers.filter((p) => isSquidAlivePlayer(p) && p.squidCount === 0).length; // CHANGED

  return (
    <header className="relative z-40 shrink-0 border-b border-slate-800/90 bg-slate-950/95 px-2 py-1.5 backdrop-blur">
      <div className="flex items-center justify-between gap-1">
        {/* Left: Hand Rankings Peek + Optional P2P Room Code */}
        <div className="flex min-w-0 shrink-0 items-center gap-1">
          <div
            className="relative shrink-0"
            onMouseEnter={() => setPeekOpen(true)}
            onMouseLeave={() => setPeekOpen(false)}
          >
            <button
              type="button"
              onClick={() => setPeekOpen((v) => !v)}
              aria-expanded={peekOpen}
              aria-label={t('header.handRankingsAria')}
              className={`flex shrink-0 items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                peekOpen
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                  : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:border-emerald-400/55 hover:bg-emerald-500/25'
              }`}
            >
              <span aria-hidden="true">♠</span>
              <span>{t('header.handRankings')}</span>
            </button>

            {peekOpen && (
              <div className="fixed left-1 right-1 top-7 z-40 mx-auto max-w-[352px] pt-3">
                <div
                  role="dialog"
                  aria-label={t('header.handRankingsDialogAria')}
                  className="rounded-2xl border border-white/15 bg-slate-950/60 p-2.5 shadow-2xl backdrop-blur-md"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
                    <span className="text-xs font-bold tracking-tight text-white">
                      {isShortDeck
                        ? t('header.handRankingsShortDeck')
                        : t('header.handRankingsStandard')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPeekOpen(false)}
                      aria-label={t('header.closeHandRankingsAria')}
                      className="rounded-full p-0.5 text-slate-300/80 transition hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <HandRankings variant={variant} compact />
                </div>
              </div>
            )}
          </div>

          {mode !== 'solo' && (
            <button
              type="button"
              onClick={handleCopyCode}
              title={t('header.copyRoomCodeTitle')}
              className="flex shrink-0 items-center gap-0.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300 transition hover:bg-sky-500/25"
            >
              <span>{roomCode}</span>
              {copied ? (
                <Check className="h-2.5 w-2.5 text-emerald-400" />
              ) : (
                <Copy className="h-2.5 w-2.5" />
              )}
              <span className="font-sans font-normal text-sky-200/75">
                ·{peerCount + 1}
              </span>
            </button>
          )}
        </div>

        {/* Center: Compact Blinds / Level / Squid Pill */}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
          {squidEnabled && (choreography.settlementRevealed || squidPlayers.length > 0) && ( // CHANGED
            <span
              title={t('header.squidLeftTitle')}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200"
            >
              <SquidToken size="xs" animate={false} />
              <span>{t('header.squidLeft', { count: zeroSquidCount })}</span>
            </span>
          )}

          {gameState && gameState.config.mode === 'tournament' ? (
            <span className="min-w-0 truncate rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200">
              Lv.{gameState.blindLevel} · {gameState.config.smallBlind}/
              {gameState.config.bigBlind}
              {gameState.handsUntilNextBlind !== null
                ? ` (${gameState.handsUntilNextBlind})`
                : ''}
            </span>
          ) : gameState ? (
            <span className="min-w-0 truncate rounded-md border border-slate-700/70 bg-slate-900/80 px-1.5 py-0.5 text-[10px] tabular-nums text-slate-300">
              #{gameState.handNumber} · {gameState.config.smallBlind}/
              {gameState.config.bigBlind}
            </span>
          ) : null}
        </div>

        {/* Right: Log Drawer Toggle, Sound Mute Toggle, Exit */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-expanded={drawerOpen}
            aria-label={t('header.openLogAria')}
            title={t('header.openLogTitle')}
            className={`flex h-6 w-6 items-center justify-center rounded-md border text-[11px] transition ${
              drawerOpen
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-slate-700/80 bg-slate-900 text-slate-200 hover:border-slate-600'
            }`}
          >
            <span aria-hidden="true">📜</span>
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ soundEnabled: !soundEnabled })}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? t('header.mute') : t('header.unmute')}
            title={soundEnabled ? t('header.muteTitle') : t('header.unmuteTitle')}
            className={`flex h-6 w-6 items-center justify-center rounded-md border text-[11px] transition ${
              soundEnabled
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/55'
                : 'border-slate-700/80 bg-slate-900 text-slate-400 hover:border-slate-600'
            }`}
          >
            <span aria-hidden="true">{soundEnabled ? '🔊' : '🔇'}</span>
          </button>

          <button
            type="button"
            onClick={leaveTable}
            aria-label={t('header.exitAria')}
            title={t('header.exitAria')}
            className="flex h-6 items-center gap-0.5 rounded-md border border-slate-700/80 bg-slate-900 px-1.5 text-[10px] font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            <LogOut className="h-3 w-3" />
            <span className="hidden min-[390px]:inline">{t('header.exit')}</span>
          </button>
        </div>
      </div>

      <p className="mt-0.5 text-center text-[9px] tracking-wide text-slate-500">
        {t('common.compliancePill')}
      </p>

      {drawerOpen &&
        typeof document !== 'undefined' &&
        createPortal(<LogLedgerDrawer onClose={() => setDrawerOpen(false)} />, document.body)}
    </header>
  );
}
