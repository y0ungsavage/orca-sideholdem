import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  PanelRightOpen,
  Play,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { GameVariant } from '../engine/types';
import { useLocale } from '../i18n';
import {
  dockBackToSidePanel,
  isStandalonePopupWindow,
  openStandalonePopupWindow,
  refreshDockTargetWindowId,
} from '../lib/popupWindow';
import { ROOM_CODE_LENGTH, isValidRoomCode, normalizeRoomCode } from '../network';
import {
  STACK_DEPTH_OPTIONS,
  TABLE_PRESETS,
  getEffectivePresetStacks,
  useTableStore,
} from '../store/useTableStore';
import { PixelCardRain } from './PixelCardRain';
import { SettingsModal } from './SettingsModal';
import { TutorialView } from './TutorialView';

type LobbySubview = 'menu' | 'solo_setup' | 'p2p' | 'tutorial';
type P2PTab = 'create' | 'join';

const STANDARD_SEATS = [5, 6, 7, 8, 9] as const;
const SHORT_DECK_SEATS = [3, 4, 5, 6, 7, 8, 9] as const;

/** Refined 16x16 pixel-art spade + casino chip micro-badge for the main menu */
function PixelSpadeBadge() {
  return (
    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/20 bg-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.35)] backdrop-blur-md">
      <svg
        viewBox="0 0 16 16"
        width={34}
        height={34}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Pixel gold chip rim */}
        <rect x={4} y={0} width={8} height={1} fill="#fbbf24" />
        <rect x={2} y={1} width={2} height={1} fill="#fbbf24" />
        <rect x={12} y={1} width={2} height={1} fill="#fbbf24" />
        <rect x={1} y={2} width={1} height={2} fill="#fbbf24" />
        <rect x={14} y={2} width={1} height={2} fill="#fbbf24" />
        <rect x={0} y={4} width={1} height={8} fill="#fbbf24" />
        <rect x={15} y={4} width={1} height={8} fill="#fbbf24" />
        <rect x={1} y={12} width={1} height={2} fill="#fbbf24" />
        <rect x={14} y={12} width={1} height={2} fill="#fbbf24" />
        <rect x={2} y={14} width={2} height={1} fill="#fbbf24" />
        <rect x={12} y={14} width={2} height={1} fill="#fbbf24" />
        <rect x={4} y={15} width={8} height={1} fill="#fbbf24" />
        {/* Emerald chip body */}
        <rect x={4} y={1} width={8} height={14} fill="#064e3b" />
        <rect x={2} y={2} width={12} height={12} fill="#064e3b" />
        <rect x={1} y={4} width={14} height={8} fill="#064e3b" />
        {/* Crisp white pixel spade */}
        <rect x={7} y={3} width={2} height={1} fill="#f8fafc" />
        <rect x={6} y={4} width={4} height={1} fill="#f8fafc" />
        <rect x={5} y={5} width={6} height={1} fill="#f8fafc" />
        <rect x={4} y={6} width={8} height={3} fill="#f8fafc" />
        <rect x={4} y={9} width={3} height={1} fill="#f8fafc" />
        <rect x={9} y={9} width={3} height={1} fill="#f8fafc" />
        <rect x={7} y={9} width={2} height={2} fill="#f8fafc" />
        <rect x={6} y={11} width={4} height={1} fill="#f8fafc" />
      </svg>
    </div>
  );
}

interface NicknameFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
}

const DEFAULT_NICKNAME_ZH = '玩家';

function NicknameField({ id, value, onChange }: NicknameFieldProps) {
  const { locale, t } = useLocale();
  const displayValue =
    locale === 'en' && value.trim() === DEFAULT_NICKNAME_ZH ? t('common.player') : value;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-200">
        {t('lobby.nicknameLabel')}
      </label>
      <input
        id={id}
        type="text"
        maxLength={16}
        value={displayValue}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('lobby.nicknamePlaceholder')}
        className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400/70"
      />
    </div>
  );
}

interface PillSwitchProps {
  checked: boolean;
  ariaLabel: string;
  onToggle: () => void;
}

function PillSwitch({ checked, ariaLabel, onToggle }: PillSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
        checked ? 'border-emerald-400 bg-emerald-500' : 'border-white/15 bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

interface GameConfigFieldsProps {
  idPrefix: string;
}

function GameConfigFields({ idPrefix }: GameConfigFieldsProps) {
  const { t } = useLocale();
  const settings = useTableStore((s) => s.settings);
  const updateSettings = useTableStore((s) => s.updateSettings);

  const isShortDeck = settings.variant === 'short_deck';
  const isTournament = settings.mode === 'tournament';
  const seatOptions = isShortDeck ? SHORT_DECK_SEATS : STANDARD_SEATS;

  const handleVariantChange = (variant: GameVariant) => {
    updateSettings({ variant });
  };

  return (
    <div className="space-y-3">
      <NicknameField
        id={`${idPrefix}-nickname`}
        value={settings.nickname}
        onChange={(nickname) => updateSettings({ nickname })}
      />

      {/* Variant */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-slate-200">{t('lobby.variantLabel')}</span>
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-1">
          <button
            type="button"
            onClick={() => handleVariantChange('standard')}
            className={`rounded-lg px-2 py-2 text-left transition ${
              !isShortDeck
                ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">{t('lobby.variantStandard')}</div>
            <div className="mt-0.5 text-[10px] opacity-80">{t('lobby.variantStandardSub')}</div>
          </button>

          <button
            type="button"
            onClick={() => handleVariantChange('short_deck')}
            className={`rounded-lg px-2 py-2 text-left transition ${
              isShortDeck
                ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-1 text-xs font-bold">
              <span>{t('lobby.variantShortDeck')}</span>
              <Sparkles className="h-3 w-3 text-amber-400" />
            </div>
            <div className="mt-0.5 text-[10px] opacity-80">{t('lobby.variantShortDeckSub')}</div>
          </button>
        </div>

        {isShortDeck && (
          <p className="mt-1.5 rounded-lg border border-amber-400/25 bg-amber-950/35 px-2.5 py-1 text-[10px] leading-snug text-amber-200/90">
            {t('lobby.shortDeckNote')}
          </p>
        )}
      </div>

      {/* Table Mode */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-slate-200">{t('lobby.modeLabel')}</span>
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-1">
          <button
            type="button"
            onClick={() => updateSettings({ mode: 'tournament' })}
            className={`rounded-lg px-2 py-2 text-left transition ${
              isTournament
                ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">{t('lobby.modeTournament')}</div>
            <div className="mt-0.5 text-[10px] leading-tight opacity-85">
              {t('lobby.modeTournamentSub')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ mode: 'cash' })}
            className={`rounded-lg px-2 py-2 text-left transition ${
              !isTournament
                ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">{t('lobby.modeCash')}</div>
            <div className="mt-0.5 text-[10px] leading-tight opacity-85">
              {t('lobby.modeCashSub')}
            </div>
          </button>
        </div>
      </div>

      {/* Seat Count */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-slate-200">
          {t('lobby.seatsLabel', {
            range: isShortDeck ? t('lobby.seatsRangeShort') : t('lobby.seatsRangeStandard'),
          })}
        </span>
        <div className={`grid gap-1 ${isShortDeck ? 'grid-cols-7' : 'grid-cols-5'}`}>
          {seatOptions.map((count) => {
            const active = settings.maxPlayers === count;
            return (
              <button
                key={count}
                type="button"
                onClick={() => updateSettings({ maxPlayers: count })}
                className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? isShortDeck
                      ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                      : 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                    : 'border-white/10 bg-slate-950/60 text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                {t('lobby.seatCount', { count })}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stack Depth & Blind Tier */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-200">{t('lobby.stackAndBlinds')}</span>
          <span className="text-[10px] text-slate-400">{t('common.complianceShort')}</span>
        </div>

        {/* Stack Depth BB Selector */}
        <div className="grid grid-cols-3 gap-1.5">
          {STACK_DEPTH_OPTIONS.map((depth) => {
            const active = settings.stackDepthBB === depth;
            return (
              <button
                key={depth}
                type="button"
                onClick={() => updateSettings({ stackDepthBB: depth })}
                className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                  active
                    ? 'border-amber-400/70 bg-amber-400/20 text-amber-200'
                    : 'border-white/10 bg-slate-950/60 text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                {depth}BB
              </button>
            );
          })}
        </div>

        {/* Blind Tier Selector displaying effective starting stack */}
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {TABLE_PRESETS.map((preset) => {
            const active = settings.presetId === preset.id;
            const { startingStack } = getEffectivePresetStacks(
              preset.id,
              settings.stackDepthBB
            );
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateSettings({ presetId: preset.id })}
                className={`rounded-xl border px-1.5 py-2 text-center transition ${
                  active
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-slate-950/60 text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <div className="font-mono text-[11px] font-bold">
                  {preset.smallBlind}/{preset.bigBlind}
                </div>
                <div className="mt-0.5 font-mono text-[10px] tabular-nums opacity-85">
                  {t('lobby.presetPoints', { points: startingStack.toLocaleString('en-US') })}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Squid Game iOS Pill Toggle */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white">🦑 {t('lobby.squidTitle')}</div>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
            {t('lobby.squidDesc')}
          </p>
        </div>
        <PillSwitch
          checked={settings.squidGameEnabled}
          ariaLabel={t('lobby.squidToggleAria')}
          onToggle={() => updateSettings({ squidGameEnabled: !settings.squidGameEnabled })}
        />
      </div>
    </div>
  );
}

export function Lobby() {
  const { t } = useLocale();
  const settings = useTableStore((s) => s.settings);
  const updateSettings = useTableStore((s) => s.updateSettings);
  const startSoloGame = useTableStore((s) => s.startSoloGame);
  const createHostRoom = useTableStore((s) => s.createHostRoom);
  const joinGuestRoom = useTableStore((s) => s.joinGuestRoom);

  const [subview, setSubview] = useState<LobbySubview>('menu');
  const [p2pTab, setP2PTab] = useState<P2PTab>('create');
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [popupBusy, setPopupBusy] = useState(false);
  const [popupError, setPopupError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isPopupWindow = isStandalonePopupWindow();

  useEffect(() => {
    if (!isPopupWindow) return;
    try {
      window.focus?.();
    } catch {
      // Ignore focus errors in restricted window contexts.
    }
    void refreshDockTargetWindowId();
    const handleWindowFocus = () => {
      void refreshDockTargetWindowId();
    };
    window.addEventListener?.('focus', handleWindowFocus);
    return () => {
      window.removeEventListener?.('focus', handleWindowFocus);
    };
  }, [isPopupWindow]);

  const handlePopOut = async () => {
    if (popupBusy) return;
    setPopupBusy(true);
    setPopupError(null);
    try {
      const result = await openStandalonePopupWindow();
      if (!result.ok) {
        setPopupError(result.error ?? t('lobby.popOutError'));
      }
    } finally {
      setPopupBusy(false);
    }
  };

  const handleDockBack = () => {
    if (popupBusy) return;
    setPopupBusy(true);
    setPopupError(null);
    // Keep dockBackToSidePanel() synchronous in the click handler to preserve the MV3 user gesture.
    void dockBackToSidePanel()
      .then((result) => {
        if (!result.ok) {
          setPopupError(result.error ?? t('lobby.dockBackError'));
        }
      })
      .finally(() => {
        setPopupBusy(false);
      });
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeRoomCode(joinCode);
    if (!isValidRoomCode(normalized)) {
      setJoinError(t('lobby.roomCodeInvalid', { length: ROOM_CODE_LENGTH }));
      return;
    }
    setJoinError(null);
    joinGuestRoom(normalized);
  };

  if (subview === 'tutorial') {
    return (
      <TutorialView
        onBack={() => setSubview('menu')}
        onStartGame={() => startSoloGame()}
      />
    );
  }

  if (subview === 'solo_setup') {
    return (
      <div className="relative flex min-h-full w-full flex-col bg-gradient-to-b from-emerald-950/60 via-slate-950 to-slate-950 px-3 py-3 text-slate-100">
        <header className="flex items-center justify-between gap-2 pb-3">
          <button
            type="button"
            onClick={() => setSubview('menu')}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-100 backdrop-blur-md transition hover:bg-white/15 active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('common.back')}</span>
          </button>
          <h1 className="text-sm font-bold tracking-tight text-white">{t('lobby.soloSetupTitle')}</h1>
          <span className="w-12" />
        </header>

        <section className="flex-1 rounded-2xl border border-white/15 bg-white/[0.06] p-3.5 shadow-xl backdrop-blur-md">
          <GameConfigFields idPrefix="solo" />
        </section>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => startSoloGame()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>{t('lobby.startMatch')}</span>
          </button>
        </div>
      </div>
    );
  }

  if (subview === 'p2p') {
    return (
      <div className="relative flex min-h-full w-full flex-col bg-gradient-to-b from-emerald-950/60 via-slate-950 to-slate-950 px-3 py-3 text-slate-100">
        <header className="flex items-center justify-between gap-2 pb-3">
          <button
            type="button"
            onClick={() => setSubview('menu')}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-100 backdrop-blur-md transition hover:bg-white/15 active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('common.back')}</span>
          </button>
          <h1 className="text-sm font-bold tracking-tight text-white">{t('lobby.p2pTitle')}</h1>
          <span className="w-12" />
        </header>

        {/* Segmented Control */}
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/5 p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setP2PTab('create')}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              p2pTab === 'create'
                ? 'bg-white/15 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t('lobby.createRoom')}
          </button>
          <button
            type="button"
            onClick={() => setP2PTab('join')}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              p2pTab === 'join'
                ? 'bg-white/15 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t('lobby.joinRoom')}
          </button>
        </div>

        {p2pTab === 'create' ? (
          <>
            <section className="flex-1 rounded-2xl border border-white/15 bg-white/[0.06] p-3.5 shadow-xl backdrop-blur-md">
              <GameConfigFields idPrefix="p2p-create" />

              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2">
                <span className="text-xs font-medium text-slate-200">{t('lobby.fillBots')}</span>
                <PillSwitch
                  checked={settings.fillBotsInHost}
                  ariaLabel={t('lobby.fillBots')}
                  onToggle={() => updateSettings({ fillBotsInHost: !settings.fillBotsInHost })}
                />
              </div>
            </section>

            <div className="mt-3">
              <button
                type="button"
                onClick={() => createHostRoom()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
              >
                <span>{t('lobby.createRoom')}</span>
              </button>
            </div>
          </>
        ) : (
          <section className="rounded-2xl border border-white/15 bg-white/[0.06] p-4 shadow-xl backdrop-blur-md">
            <form onSubmit={handleJoinSubmit} className="space-y-3">
              <NicknameField
                id="p2p-join-nickname"
                value={settings.nickname}
                onChange={(nickname) => updateSettings({ nickname })}
              />

              <div>
                <label
                  htmlFor="p2p-room-code"
                  className="mb-1 block text-xs font-medium text-slate-200"
                >
                  {t('lobby.roomCodeLabel', { length: ROOM_CODE_LENGTH })}
                </label>
                <input
                  id="p2p-room-code"
                  type="text"
                  maxLength={ROOM_CODE_LENGTH}
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    if (joinError) setJoinError(null);
                  }}
                  placeholder={t('lobby.roomCodePlaceholder', { length: ROOM_CODE_LENGTH })}
                  aria-label={t('lobby.roomCodeAria')}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2.5 text-center font-mono text-base font-bold uppercase tracking-[0.25em] text-white placeholder-slate-500 outline-none focus:border-amber-400/70"
                />
                {joinError && <p className="mt-1.5 text-[11px] text-rose-400">{joinError}</p>}
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
              >
                <span>{t('lobby.joinRoom')}</span>
              </button>
            </form>
          </section>
        )}
      </div>
    );
  }

  // Default Main Menu ('menu')
  return (
    <div className="relative flex min-h-full w-full flex-col justify-between overflow-hidden px-5 py-7 text-slate-100">
      <PixelCardRain />

      {/* Top Spacer / Compliance Pill */}
      <div className="relative z-10 flex justify-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-emerald-200 backdrop-blur-md">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <span className="truncate">{t('common.compliancePill')}</span>
        </div>
      </div>

      {/* Center Hero Title + 3 Clean Apple-Style Action Buttons */}
      <div className="relative z-10 my-auto flex flex-col items-center py-6">
        <PixelSpadeBadge />

        <h1 className="mt-4 text-center text-3xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
          SideHoldem
        </h1>
        <p className="mt-1.5 text-center text-xs font-medium tracking-wide text-emerald-100/75">
          {t('lobby.subtitle')}
        </p>

        <div className="mt-8 flex w-full max-w-[300px] flex-col gap-3">
          <button
            type="button"
            onClick={() => setSubview('solo_setup')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>{t('lobby.startGame')}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubview('p2p')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/15 active:scale-[0.99]"
          >
            <Users className="h-4 w-4 text-emerald-300" />
            <span>{t('lobby.playWithFriends')}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubview('tutorial')}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/15 active:scale-[0.99]"
          >
            <BookOpen className="h-4 w-4 text-amber-300" />
            <span>{t('lobby.tutorial')}</span>
          </button>
        </div>

        {/* Utility Pills: Pop Out Window (side panel) / Dock to Side Panel (popup) + Settings */}
        <div className="mt-4 flex flex-col items-center gap-1.5">
          <div className="flex flex-wrap items-center justify-center gap-2">
            {isPopupWindow ? (
              <button
                type="button"
                onClick={handleDockBack}
                disabled={popupBusy}
                data-testid="dock-back-button"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-1.5 text-xs font-medium text-emerald-100/90 backdrop-blur-md transition hover:border-white/25 hover:bg-white/15 hover:text-white active:scale-[0.98] disabled:opacity-60"
              >
                <PanelRightOpen className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span>{t('lobby.dockBack')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handlePopOut()}
                disabled={popupBusy}
                data-testid="popup-window-button"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-1.5 text-xs font-medium text-emerald-100/90 backdrop-blur-md transition hover:border-white/25 hover:bg-white/15 hover:text-white active:scale-[0.98] disabled:opacity-60"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span>{t('lobby.popOut')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label={t('settings.openAria')}
              data-testid="settings-button"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-1.5 text-xs font-medium text-emerald-100/90 backdrop-blur-md transition hover:border-white/25 hover:bg-white/15 hover:text-white active:scale-[0.98]"
            >
              <Settings className="h-3.5 w-3.5 shrink-0 text-slate-200" />
              <span>{t('settings.button')}</span>
            </button>
          </div>
          {popupError && (
            <p
              role="alert"
              className="max-w-[280px] rounded-lg border border-rose-400/30 bg-rose-950/75 px-2.5 py-1 text-center text-[11px] leading-snug text-rose-200"
            >
              {popupError}
            </p>
          )}
        </div>
      </div>

      {/* Bottom Disclaimer */}
      <footer className="relative z-10 text-center">
        <p className="text-[11px] font-medium tracking-wide text-emerald-100/70">
          {t('common.complianceFooter')}
        </p>
      </footer>

      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
