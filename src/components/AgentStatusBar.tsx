import { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { useLocale } from '../i18n';

export type OrcaAgentState = 'working' | 'blocked' | 'waiting' | 'done';

export interface OrcaAgentEntry {
  terminalId: string | null;
  title: string | null;
  agent: string | null;
  state: OrcaAgentState;
  stateStartedAt: number;
  sessionId?: string | null;
  task?: { title: string } | null;
}

export interface AgentStatusChangedPayload {
  workspaceId: string | null;
  workspaceListId?: string;
  paneKey: string;
  terminalId?: string;
  title?: string;
  state: OrcaAgentState;
  receivedAt: number;
  sessionId?: string;
}

export interface OrcaDisposable {
  dispose(): void;
}

export interface OrcaBridgeLike {
  host?: {
    call: (method: string, params?: unknown) => Promise<unknown>;
    has?: (method: string) => boolean;
  };
  on?: (event: string, handler: (payload: unknown) => unknown) => OrcaDisposable;
}

export const MAX_EXTRA_STATUS_DOTS = 4;

export function getOrcaBridge(): OrcaBridgeLike | null {
  const g = globalThis as unknown as {
    orca?: OrcaBridgeLike;
    window?: { orca?: OrcaBridgeLike };
  };
  const bridge = g.window?.orca ?? g.orca ?? null;
  if (!bridge || typeof bridge.host?.call !== 'function') {
    return null;
  }
  return bridge;
}

const AGENT_DISPLAY_NAMES: Record<string, string> = {
  claude: 'Claude',
  codex: 'Codex',
  gemini: 'Gemini',
  antigravity: 'Antigravity',
  opencode: 'OpenCode',
  opencode2: 'OpenCode',
  copilot: 'Copilot',
  cursor: 'Cursor',
  codebuddy: 'CodeBuddy',
  qoder: 'Qoder',
  'qoder-cn': 'Qoder',
  'qwen-code': 'Qwen',
  kimi: 'Kimi',
  devin: 'Devin',
  grok: 'Grok',
  kiro: 'Kiro',
  hermes: 'Hermes',
  droid: 'Droid',
  pi: 'Pi',
};

export function formatAgentDisplayName(
  entry: Pick<OrcaAgentEntry, 'agent' | 'title'>,
  fallback = 'Agent'
): string {
  const rawAgent = entry.agent?.trim();
  if (rawAgent) {
    const mapped = AGENT_DISPLAY_NAMES[rawAgent.toLowerCase()];
    if (mapped) return mapped;
    return rawAgent.charAt(0).toUpperCase() + rawAgent.slice(1);
  }
  const rawTitle = entry.title?.trim();
  if (rawTitle) {
    return rawTitle;
  }
  return fallback;
}

export function formatElapsedTime(stateStartedAt: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(stateStartedAt) || stateStartedAt <= 0) {
    return '00:00';
  }
  const totalSeconds = Math.max(0, Math.floor((nowMs - stateStartedAt) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export interface AgentBarSummary {
  tone: 'attention' | 'done' | 'working';
  primary: OrcaAgentEntry;
  otherAgents: readonly OrcaAgentEntry[];
  sortedAgents: readonly OrcaAgentEntry[];
  count: number;
  workingCount: number;
  signature: string;
}

function agentIdentity(entry: OrcaAgentEntry, fallbackIdx = 0): string {
  return (
    entry.terminalId ??
    entry.sessionId ??
    entry.title ??
    entry.agent ??
    `agent-${fallbackIdx}`
  );
}

const STATE_PRIORITY: Record<OrcaAgentState, number> = {
  blocked: 0,
  waiting: 0,
  working: 1,
  done: 2,
};

export function sortAgentsForPopover(agents: readonly OrcaAgentEntry[]): OrcaAgentEntry[] {
  return [...agents].sort((a, b) => {
    const pDiff = STATE_PRIORITY[a.state] - STATE_PRIORITY[b.state];
    if (pDiff !== 0) return pDiff;
    return b.stateStartedAt - a.stateStartedAt;
  });
}

export function getExtraAgentDots(otherAgents: readonly OrcaAgentEntry[]): {
  visibleDots: readonly OrcaAgentEntry[];
  overflowCount: number;
} {
  return {
    visibleDots: otherAgents.slice(0, MAX_EXTRA_STATUS_DOTS),
    overflowCount: Math.max(0, otherAgents.length - MAX_EXTRA_STATUS_DOTS),
  };
}

export function deriveAgentBarSummary(agents: readonly OrcaAgentEntry[]): AgentBarSummary | null {
  if (agents.length === 0) return null;

  const workingCount = agents.filter((a) => a.state === 'working').length;
  const sortedAgents = sortAgentsForPopover(agents);

  const attention = agents
    .filter((a) => a.state === 'blocked' || a.state === 'waiting')
    .sort((a, b) => b.stateStartedAt - a.stateStartedAt);

  if (attention.length > 0) {
    const primary = attention[0];
    const otherAgents = sortedAgents.filter((a) => a !== primary);
    return {
      tone: 'attention',
      primary,
      otherAgents,
      sortedAgents,
      count: attention.length,
      workingCount,
      signature: `attention:${agentIdentity(primary)}:${primary.state}:${primary.stateStartedAt}:${attention.length}`,
    };
  }

  const done = agents
    .filter((a) => a.state === 'done')
    .sort((a, b) => b.stateStartedAt - a.stateStartedAt);

  if (done.length > 0) {
    const primary = done[0];
    const otherAgents = sortedAgents.filter((a) => a !== primary);
    return {
      tone: 'done',
      primary,
      otherAgents,
      sortedAgents,
      count: done.length,
      workingCount,
      signature: `done:${agentIdentity(primary)}:${primary.stateStartedAt}:${done.length}`,
    };
  }

  const working = agents
    .filter((a) => a.state === 'working')
    .sort((a, b) => a.stateStartedAt - b.stateStartedAt);

  if (working.length > 0) {
    const primary = working[0];
    const otherAgents = sortedAgents.filter((a) => a !== primary);
    return {
      tone: 'working',
      primary,
      otherAgents,
      sortedAgents,
      count: working.length,
      workingCount,
      signature: `working:${agentIdentity(primary)}:${working.length}`,
    };
  }

  return null;
}

export function applyAgentStatusChange(
  prev: readonly OrcaAgentEntry[],
  payload: AgentStatusChangedPayload
): OrcaAgentEntry[] {
  const matchIdx = prev.findIndex(
    (entry) =>
      (payload.terminalId && entry.terminalId === payload.terminalId) ||
      (payload.sessionId && entry.sessionId === payload.sessionId)
  );

  if (matchIdx >= 0) {
    const next = [...prev];
    const existing = next[matchIdx];
    next[matchIdx] = {
      ...existing,
      title: payload.title ?? existing.title,
      state: payload.state,
      stateStartedAt: payload.receivedAt || Date.now(),
    };
    return next;
  }

  return [
    ...prev,
    {
      terminalId: payload.terminalId ?? payload.paneKey ?? null,
      title: payload.title ?? null,
      agent: null,
      state: payload.state,
      stateStartedAt: payload.receivedAt || Date.now(),
      sessionId: payload.sessionId ?? null,
    },
  ];
}

function getMiniDotClass(state: OrcaAgentState): string {
  switch (state) {
    case 'blocked':
    case 'waiting':
      return 'bg-amber-400';
    case 'done':
      return 'bg-emerald-400';
    case 'working':
      return 'animate-island-breathe bg-rose-400';
  }
}

export interface AgentStatusBarProps {
  initialAgents?: readonly OrcaAgentEntry[];
  initialExpanded?: boolean;
  nowMs?: number;
  onVisibilityChange?: (visible: boolean) => void;
}

export function AgentStatusBar({
  initialAgents,
  initialExpanded = false,
  nowMs,
  onVisibilityChange,
}: AgentStatusBarProps) {
  const { t } = useLocale();
  const bridge = getOrcaBridge();
  const [agents, setAgents] = useState<readonly OrcaAgentEntry[]>(() => initialAgents ?? []);
  const [dismissedSignature, setDismissedSignature] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<boolean>(initialExpanded);
  const [tickNow, setTickNow] = useState<number>(() => nowMs ?? Date.now());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!bridge?.host?.call) return;

    let cancelled = false;

    const refreshAgents = async () => {
      try {
        const res = (await bridge.host?.call('agents.list')) as
          | { agents?: OrcaAgentEntry[] }
          | null
          | undefined;
        if (!cancelled && res && Array.isArray(res.agents)) {
          setAgents(res.agents);
        }
      } catch {
        // Gracefully ignore host call errors outside permitted contexts
      }
    };

    void refreshAgents();

    const disposables: OrcaDisposable[] = [];
    if (typeof bridge.on === 'function') {
      try {
        disposables.push(
          bridge.on('agent.status.changed', (raw) => {
            if (cancelled || !raw || typeof raw !== 'object') return;
            const payload = raw as AgentStatusChangedPayload;
            if (
              payload.state === 'working' ||
              payload.state === 'blocked' ||
              payload.state === 'waiting' ||
              payload.state === 'done'
            ) {
              setAgents((prev) => applyAgentStatusChange(prev, payload));
            }
            void refreshAgents();
          })
        );
      } catch {
        // Ignore if event subscription is unavailable
      }

      try {
        disposables.push(
          bridge.on('workspace.changed', () => {
            if (!cancelled) {
              void refreshAgents();
            }
          })
        );
      } catch {
        // Ignore if event subscription is unavailable
      }
    }

    return () => {
      cancelled = true;
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // Ignore dispose errors
        }
      }
    };
  }, [bridge]);

  const hasWorkingAgent = agents.some((a) => a.state === 'working');

  // Tick every 1s ONLY while at least one agent is actively working
  useEffect(() => {
    if (!hasWorkingAgent || nowMs !== undefined) return;
    setTickNow(Date.now());
    const id = setInterval(() => {
      setTickNow(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [hasWorkingAgent, nowMs]);

  // Close floating popover on outside click or Escape key
  useEffect(() => {
    if (!expanded || typeof document === 'undefined') return;
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setExpanded(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExpanded(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [expanded]);

  const effectiveNow = nowMs ?? tickNow;
  const summary = bridge || initialAgents ? deriveAgentBarSummary(agents) : null;
  const isDismissed = summary !== null && dismissedSignature === summary.signature;

  // Compute active display state (null means capsule is hidden/collapsed)
  let displayTone: AgentBarSummary['tone'] | null = summary ? summary.tone : null;
  let displayPrimary: OrcaAgentEntry | null = summary ? summary.primary : null;
  let displayOthers: readonly OrcaAgentEntry[] = summary ? summary.otherAgents : [];
  let activeSignature: string | null = summary ? summary.signature : null;

  if (summary && isDismissed) {
    if (summary.tone !== 'working' && summary.workingCount > 0) {
      const workingPrimary = summary.sortedAgents.find((a) => a.state === 'working') ?? null;
      const workingSig = workingPrimary
        ? `working:${agentIdentity(workingPrimary)}:${summary.workingCount}`
        : null;
      if (workingPrimary && workingSig && dismissedSignature !== workingSig) {
        displayTone = 'working';
        displayPrimary = workingPrimary;
        displayOthers = summary.sortedAgents.filter((a) => a !== workingPrimary);
        activeSignature = workingSig;
      } else {
        displayTone = null;
        displayPrimary = null;
      }
    } else {
      displayTone = null;
      displayPrimary = null;
    }
  }

  const isVisible = Boolean(summary && displayTone && displayPrimary && activeSignature);

  useEffect(() => {
    onVisibilityChange?.(isVisible);
    return () => {
      onVisibilityChange?.(false);
    };
  }, [isVisible, onVisibilityChange]);

  if (!isVisible || !summary || !displayTone || !displayPrimary || !activeSignature) {
    return null;
  }

  const primaryName = formatAgentDisplayName(displayPrimary, t('agentBar.defaultName'));
  const isWorking = displayTone === 'working';
  const isAttention = displayTone === 'attention';
  const isDone = displayTone === 'done';

  const pillText = isWorking
    ? primaryName
    : isAttention
      ? displayPrimary.state === 'blocked'
        ? t('agentBar.blocked', { name: primaryName })
        : t('agentBar.waiting', { name: primaryName })
      : t('agentBar.done', { name: primaryName });

  const { visibleDots, overflowCount } = getExtraAgentDots(displayOthers);

  const capsuleStyle = isAttention
    ? 'border-amber-400/45 bg-slate-950/75 text-amber-100 shadow-[0_6px_22px_rgba(251,191,36,0.22),inset_0_1px_0_rgba(255,255,255,0.08)]'
    : isDone
      ? 'border-emerald-400/45 bg-emerald-950/75 text-emerald-100 shadow-[0_6px_22px_rgba(16,185,129,0.22),inset_0_1px_0_rgba(255,255,255,0.08)]'
      : 'border-rose-400/35 bg-slate-950/75 text-rose-50 shadow-[0_6px_20px_rgba(244,63,94,0.16),inset_0_1px_0_rgba(255,255,255,0.08)]';

  const getBadgeMeta = (state: OrcaAgentState) => {
    switch (state) {
      case 'blocked':
        return {
          label: t('agentBar.badgeBlocked'),
          className: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
        };
      case 'waiting':
        return {
          label: t('agentBar.badgeWaiting'),
          className: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
        };
      case 'done':
        return {
          label: t('agentBar.badgeDone'),
          className: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
        };
      case 'working':
        return {
          label: t('agentBar.badgeWorking'),
          className: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
        };
    }
  };

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-x-0 top-1.5 z-50 flex flex-col items-center px-3"
    >
      {/* Floating Dynamic Island Frosted-Glass Capsule */}
      <div
        role="status"
        aria-label={t('agentBar.aria')}
        data-testid="agent-status-bar"
        data-tone={displayTone}
        className={`pointer-events-auto relative inline-flex max-w-[min(320px,calc(100%-8px))] items-center gap-1.5 overflow-hidden rounded-full border px-2.5 py-1 text-[11px] leading-none backdrop-blur-md transition-all duration-200 motion-reduce:transition-none ${capsuleStyle}`}
      >
        {/* Main clickable pill body to toggle popover */}
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={t('agentBar.expandAria')}
          data-testid="agent-island-trigger"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 items-center gap-1.5 text-left outline-none"
        >
          {/* Leading status dot */}
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              isAttention
                ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]'
                : isDone
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                  : 'animate-island-breathe bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]'
            }`}
          />

          {/* Primary agent name / status */}
          <span className="min-w-0 truncate font-semibold tracking-tight">{pillText}</span>

          {/* Live MM:SS elapsed timer when working */}
          {isWorking && (
            <span
              data-testid="agent-elapsed-timer"
              className="shrink-0 font-mono text-[10px] font-medium tabular-nums text-rose-200/85"
            >
              {formatElapsedTime(displayPrimary.stateStartedAt, effectiveNow)}
            </span>
          )}

          {/* Multi-agent mini status dots cluster */}
          {visibleDots.length > 0 && (
            <span
              data-testid="agent-extra-dots"
              className="ml-0.5 flex shrink-0 items-center gap-1 border-l border-white/15 pl-1.5"
            >
              {visibleDots.map((other, idx) => (
                <span
                  key={agentIdentity(other, idx)}
                  data-testid="agent-mini-dot"
                  data-state={other.state}
                  title={formatAgentDisplayName(other, t('agentBar.defaultName'))}
                  className={`h-1.5 w-1.5 rounded-full ${getMiniDotClass(other.state)}`}
                />
              ))}
              {overflowCount > 0 && (
                <span
                  data-testid="agent-extra-overflow"
                  className="font-mono text-[9px] font-bold text-slate-300"
                >
                  {t('agentBar.moreCount', { count: overflowCount })}
                </span>
              )}
            </span>
          )}

          <ChevronDown
            aria-hidden="true"
            className={`h-3 w-3 shrink-0 opacity-65 transition-transform duration-200 motion-reduce:transition-none ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Subtle dismiss / collapse button */}
        <button
          type="button"
          aria-label={t('agentBar.dismissAria')}
          data-testid="agent-status-dismiss"
          onClick={() => {
            setExpanded(false);
            setDismissedSignature(activeSignature);
          }}
          className="ml-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white/60 transition hover:bg-white/15 hover:text-white"
        >
          <X className="h-2.5 w-2.5" aria-hidden="true" />
        </button>

        {/* Subtle 2px flowing shimmer progress line along bottom edge while working */}
        {isWorking && (
          <div
            aria-hidden="true"
            data-testid="agent-shimmer-line"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-rose-400/15"
          >
            <div className="animate-island-shimmer h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-rose-400/85 to-transparent" />
          </div>
        )}
      </div>

      {/* Click-to-Expand Floating Frosted-Glass Popover (Zero Layout Shift) */}
      {expanded && (
        <div
          role="dialog"
          aria-label={t('agentBar.popoverAria')}
          data-testid="agent-status-popover"
          className="pointer-events-auto mt-1.5 w-[min(304px,calc(100%-8px))] overflow-hidden rounded-2xl border border-white/15 bg-slate-950/90 p-2.5 text-slate-100 shadow-[0_14px_38px_rgba(0,0,0,0.68)] backdrop-blur-xl"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-bold tracking-tight text-white/90">
              {t('agentBar.popoverTitle')} ({summary.sortedAgents.length})
            </span>
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={() => setExpanded(false)}
              className="flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <ul className="max-h-[210px] space-y-1 overflow-y-auto">
            {summary.sortedAgents.map((entry, idx) => {
              const name = formatAgentDisplayName(entry, t('agentBar.defaultName'));
              const badge = getBadgeMeta(entry.state);
              const taskTitle = entry.task?.title?.trim();
              const elapsed = formatElapsedTime(entry.stateStartedAt, effectiveNow);

              return (
                <li
                  key={agentIdentity(entry, idx)}
                  data-testid="agent-popover-row"
                  className="flex items-start justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.04] px-2.5 py-1.5"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span
                      aria-hidden="true"
                      className={`mt-1 h-2 w-2 shrink-0 rounded-full ${getMiniDotClass(entry.state)}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-semibold text-white">{name}</div>
                      {taskTitle && (
                        <div className="mt-0.5 truncate text-[10px] text-slate-400">
                          {taskTitle}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span
                      className={`rounded-full border px-1.5 py-[1px] text-[9px] font-semibold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="font-mono text-[9px] tabular-nums text-slate-400">
                      {elapsed}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
