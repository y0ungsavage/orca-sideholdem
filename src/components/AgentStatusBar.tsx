import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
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

export type AgentBarSummary =
  | {
      tone: 'attention';
      primary: OrcaAgentEntry;
      count: number;
      workingCount: number;
      signature: string;
    }
  | {
      tone: 'done';
      primary: OrcaAgentEntry;
      count: number;
      workingCount: number;
      signature: string;
    }
  | {
      tone: 'working';
      workingCount: number;
      signature: string;
    };

function agentIdentity(entry: OrcaAgentEntry): string {
  return entry.terminalId ?? entry.sessionId ?? entry.title ?? entry.agent ?? 'agent';
}

export function deriveAgentBarSummary(agents: readonly OrcaAgentEntry[]): AgentBarSummary | null {
  if (agents.length === 0) return null;

  const workingCount = agents.filter((a) => a.state === 'working').length;
  const attention = agents
    .filter((a) => a.state === 'blocked' || a.state === 'waiting')
    .sort((a, b) => b.stateStartedAt - a.stateStartedAt);

  if (attention.length > 0) {
    const primary = attention[0];
    return {
      tone: 'attention',
      primary,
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
    return {
      tone: 'done',
      primary,
      count: done.length,
      workingCount,
      signature: `done:${agentIdentity(primary)}:${primary.stateStartedAt}:${done.length}`,
    };
  }

  if (workingCount > 0) {
    return {
      tone: 'working',
      workingCount,
      signature: `working:${workingCount}`,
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

export interface AgentStatusBarProps {
  initialAgents?: readonly OrcaAgentEntry[];
}

export function AgentStatusBar({ initialAgents }: AgentStatusBarProps) {
  const { t } = useLocale();
  const bridge = getOrcaBridge();
  const [agents, setAgents] = useState<readonly OrcaAgentEntry[]>(() => initialAgents ?? []);
  const [dismissedSignature, setDismissedSignature] = useState<string | null>(null);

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

  // Degrade gracefully when window.orca is absent and no test agents were injected
  if (!bridge && !initialAgents) {
    return null;
  }

  const summary = deriveAgentBarSummary(agents);
  if (!summary) {
    return null;
  }

  const isDismissed = dismissedSignature === summary.signature;

  if (summary.tone === 'working' || isDismissed) {
    const workingCount = summary.workingCount;
    if (workingCount <= 0) {
      return null;
    }
    const label =
      workingCount > 1
        ? t('agentBar.workingMany', { count: workingCount })
        : t('agentBar.working');

    return (
      <div
        role="status"
        aria-label={t('agentBar.aria')}
        data-testid="agent-status-bar"
        data-tone="working"
        className="flex h-[26px] shrink-0 items-center gap-1.5 border-b border-white/[0.06] bg-slate-950/95 px-2.5 text-[11px] leading-none text-slate-400"
      >
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-400/70"
        />
        <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      </div>
    );
  }

  const agentName = formatAgentDisplayName(summary.primary, t('agentBar.defaultName'));
  const isAttention = summary.tone === 'attention';
  const statusText = isAttention
    ? summary.primary.state === 'blocked'
      ? t('agentBar.blocked', { name: agentName })
      : t('agentBar.waiting', { name: agentName })
    : t('agentBar.done', { name: agentName });

  const extraCount = summary.count > 1 ? summary.count - 1 : 0;

  return (
    <div
      role="status"
      aria-label={t('agentBar.aria')}
      data-testid="agent-status-bar"
      data-tone={summary.tone}
      className={`flex h-[26px] shrink-0 items-center justify-between gap-1.5 border-b px-2.5 text-[11px] leading-none transition-colors ${
        isAttention
          ? 'border-amber-400/30 bg-amber-950/55 text-amber-200'
          : 'border-emerald-400/30 bg-emerald-950/55 text-emerald-200'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            isAttention
              ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.75)]'
              : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]'
          }`}
        />
        <span className="min-w-0 truncate font-semibold">{statusText}</span>
        {extraCount > 0 && (
          <span
            className={`shrink-0 rounded px-1 py-[1px] font-mono text-[9px] font-bold ${
              isAttention ? 'bg-amber-400/20 text-amber-100' : 'bg-emerald-400/20 text-emerald-100'
            }`}
          >
            {t('agentBar.moreCount', { count: extraCount })}
          </span>
        )}
      </div>
      <button
        type="button"
        aria-label={t('agentBar.dismissAria')}
        data-testid="agent-status-dismiss"
        onClick={() => setDismissedSignature(summary.signature)}
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded transition ${
          isAttention
            ? 'text-amber-200/75 hover:bg-amber-400/20 hover:text-amber-100'
            : 'text-emerald-200/75 hover:bg-emerald-400/20 hover:text-emerald-100'
        }`}
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </div>
  );
}
