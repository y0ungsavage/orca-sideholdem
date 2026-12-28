import { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { useLocale } from '../i18n';

export type OrcaAgentState = 'working' | 'blocked' | 'waiting' | 'done';

export type OrcaAgentOutcome =
  | 'success'
  | 'failure'
  | 'cancellation'
  | 'superseded'
  | 'interruption'
  | 'unconfirmed';

export type AgentDisplayState = 'error' | 'approval' | 'working' | 'done';

export interface OrcaAgentEntry {
  terminalId: string | null;
  title: string | null;
  agent: string | null;
  state: OrcaAgentState;
  stateStartedAt: number;
  sessionId?: string | null;
  task?: { title: string } | null;
  outcome?: OrcaAgentOutcome;
  workspaceId?: string | null;
  paneKey?: string | null;
}

export interface WorkspaceLifecyclePayload {
  workspaceId?: string | null;
  workspaceListId?: string;
}

export interface WorkspaceChangedPayload {
  context?: {
    workspaceId?: string | null;
  } | null;
}

export interface AgentStatusChangedPayload {
  workspaceId: string | null;
  workspaceListId?: string;
  paneKey: string;
  terminalId?: string;
  title?: string;
  state: OrcaAgentState;
  receivedAt: number;
  mainAgent?: {
    state: OrcaAgentState;
    outcome?: OrcaAgentOutcome;
    stateStartedAt: number;
  };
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

const ERROR_OUTCOMES: ReadonlySet<OrcaAgentOutcome> = new Set([
  'failure',
  'interruption',
  'cancellation',
]);

export function isErrorOutcome(outcome?: OrcaAgentOutcome | null): boolean {
  return Boolean(outcome && ERROR_OUTCOMES.has(outcome));
}

export function getAgentDisplayState(
  entry: Pick<OrcaAgentEntry, 'state' | 'outcome'>
): AgentDisplayState {
  if (entry.state !== 'working' && isErrorOutcome(entry.outcome)) {
    return 'error';
  }
  if (entry.state === 'waiting' || entry.state === 'blocked') {
    return 'approval';
  }
  if (entry.state === 'working') {
    return 'working';
  }
  return 'done';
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
  tone: AgentDisplayState;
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
    entry.paneKey ??
    entry.title ??
    entry.agent ??
    `agent-${fallbackIdx}`
  );
}

function getAgentTrackingKeys(
  source:
    | Pick<AgentStatusChangedPayload, 'terminalId' | 'sessionId' | 'paneKey'>
    | Pick<OrcaAgentEntry, 'terminalId' | 'sessionId' | 'paneKey'>
): string[] {
  const keys: string[] = [];
  if (source.terminalId) keys.push(`term:${source.terminalId}`);
  if (source.sessionId) keys.push(`sess:${source.sessionId}`);
  if (source.paneKey) keys.push(`pane:${source.paneKey}`);
  return keys;
}

function entriesMatch(
  a: Pick<OrcaAgentEntry, 'terminalId' | 'sessionId' | 'paneKey'>,
  b: Pick<OrcaAgentEntry, 'terminalId' | 'sessionId' | 'paneKey'>
): boolean {
  return Boolean(
    (a.terminalId && b.terminalId && a.terminalId === b.terminalId) ||
      (a.sessionId && b.sessionId && a.sessionId === b.sessionId) ||
      (a.paneKey && b.paneKey && a.paneKey === b.paneKey) ||
      (a.paneKey && b.terminalId && a.paneKey === b.terminalId) ||
      (a.terminalId && b.paneKey && a.terminalId === b.paneKey)
  );
}

export function updateTrackedOutcomes(
  outcomes: Map<string, OrcaAgentOutcome>,
  payload: AgentStatusChangedPayload
): void {
  const keys = getAgentTrackingKeys(payload);
  if (keys.length === 0) return;

  const effectiveState = payload.mainAgent?.state ?? payload.state;
  const outcome = payload.mainAgent?.outcome;

  if (effectiveState === 'working' || outcome === 'success') {
    for (const key of keys) {
      outcomes.delete(key);
    }
    return;
  }

  if (isErrorOutcome(outcome)) {
    for (const key of keys) {
      outcomes.set(key, outcome!);
    }
  }
}

export function mergeAgentListWithOutcomes(
  agents: readonly OrcaAgentEntry[],
  outcomes: Map<string, OrcaAgentOutcome>
): OrcaAgentEntry[] {
  return agents.map((entry) => {
    const keys = getAgentTrackingKeys(entry);
    if (entry.state === 'working') {
      for (const key of keys) {
        outcomes.delete(key);
      }
      return entry.outcome ? { ...entry, outcome: undefined } : entry;
    }

    if (isErrorOutcome(entry.outcome)) {
      return entry;
    }

    for (const key of keys) {
      const tracked = outcomes.get(key);
      if (isErrorOutcome(tracked)) {
        return { ...entry, outcome: tracked };
      }
    }

    return entry;
  });
}

// Priority order: Red (error) > Purple (approval) > Yellow (working) > Green (done)
const DISPLAY_STATE_PRIORITY: Record<AgentDisplayState, number> = {
  error: 0,
  approval: 1,
  working: 2,
  done: 3,
};

export function sortAgentsForPopover(agents: readonly OrcaAgentEntry[]): OrcaAgentEntry[] {
  return [...agents].sort((a, b) => {
    const pDiff =
      DISPLAY_STATE_PRIORITY[getAgentDisplayState(a)] -
      DISPLAY_STATE_PRIORITY[getAgentDisplayState(b)];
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

  const workingCount = agents.filter((a) => getAgentDisplayState(a) === 'working').length;
  const sortedAgents = sortAgentsForPopover(agents);

  // 1st priority: Error / Attention Needed (Red)
  const errors = agents
    .filter((a) => getAgentDisplayState(a) === 'error')
    .sort((a, b) => b.stateStartedAt - a.stateStartedAt);

  if (errors.length > 0) {
    const primary = errors[0];
    const otherAgents = sortedAgents.filter((a) => a !== primary);
    return {
      tone: 'error',
      primary,
      otherAgents,
      sortedAgents,
      count: errors.length,
      workingCount,
      signature: `error:${agentIdentity(primary)}:${primary.outcome ?? 'error'}:${primary.stateStartedAt}:${errors.length}`,
    };
  }

  // 2nd priority: Pending Approval / Waiting for User (Purple)
  const approvals = agents
    .filter((a) => getAgentDisplayState(a) === 'approval')
    .sort((a, b) => b.stateStartedAt - a.stateStartedAt);

  if (approvals.length > 0) {
    const primary = approvals[0];
    const otherAgents = sortedAgents.filter((a) => a !== primary);
    return {
      tone: 'approval',
      primary,
      otherAgents,
      sortedAgents,
      count: approvals.length,
      workingCount,
      signature: `approval:${agentIdentity(primary)}:${primary.state}:${primary.stateStartedAt}:${approvals.length}`,
    };
  }

  // 3rd priority: Working (Yellow)
  const working = agents
    .filter((a) => getAgentDisplayState(a) === 'working')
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

  // 4th priority: Done (Green)
  const done = agents
    .filter((a) => getAgentDisplayState(a) === 'done')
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

  return null;
}

export function applyAgentStatusChange(
  prev: readonly OrcaAgentEntry[],
  payload: AgentStatusChangedPayload
): OrcaAgentEntry[] {
  const matchIdx = prev.findIndex((entry) =>
    entriesMatch(entry, {
      terminalId: payload.terminalId ?? null,
      sessionId: payload.sessionId ?? null,
      paneKey: payload.paneKey ?? null,
    })
  );

  const effectiveState = payload.mainAgent?.state ?? payload.state;
  const incomingOutcome = payload.mainAgent?.outcome;

  const resolveOutcome = (existing?: OrcaAgentOutcome): OrcaAgentOutcome | undefined => {
    if (effectiveState === 'working' || incomingOutcome === 'success') {
      return undefined;
    }
    if (isErrorOutcome(incomingOutcome)) {
      return incomingOutcome;
    }
    return existing;
  };

  if (matchIdx >= 0) {
    const next = [...prev];
    const existing = next[matchIdx];
    next[matchIdx] = {
      ...existing,
      terminalId: payload.terminalId ?? existing.terminalId,
      title: payload.title ?? existing.title,
      state: effectiveState,
      stateStartedAt: payload.mainAgent?.stateStartedAt || payload.receivedAt || Date.now(),
      sessionId: payload.sessionId ?? existing.sessionId ?? null,
      outcome: resolveOutcome(existing.outcome),
      workspaceId: payload.workspaceId ?? existing.workspaceId ?? null,
      paneKey: payload.paneKey || existing.paneKey || null,
    };
    return next;
  }

  return [
    ...prev,
    {
      terminalId: payload.terminalId ?? null,
      title: payload.title ?? null,
      agent: null,
      state: effectiveState,
      stateStartedAt: payload.mainAgent?.stateStartedAt || payload.receivedAt || Date.now(),
      sessionId: payload.sessionId ?? null,
      outcome: resolveOutcome(undefined),
      workspaceId: payload.workspaceId ?? null,
      paneKey: payload.paneKey ?? null,
    },
  ];
}

export function mergeWorkspaceAgents(
  prev: readonly OrcaAgentEntry[],
  incoming: readonly OrcaAgentEntry[],
  workspaceId: string | null,
  outcomes: Map<string, OrcaAgentOutcome>,
  preservePayload?: AgentStatusChangedPayload
): OrcaAgentEntry[] {
  // When no workspace is focused (e.g. focused on a bot chat) and agents.list() returns empty,
  // do not wipe cross-workspace or unattached agents.
  if (workspaceId === null) {
    if (incoming.length === 0) {
      return [...prev];
    }
    const enriched = mergeAgentListWithOutcomes(
      incoming.map((entry) => {
        const prevMatch = prev.find((p) => entriesMatch(p, entry));
        return {
          ...entry,
          workspaceId: entry.workspaceId ?? prevMatch?.workspaceId ?? null,
          paneKey: entry.paneKey ?? prevMatch?.paneKey ?? null,
        };
      }),
      outcomes
    );
    const otherWorkspaces = prev.filter(
      (entry) => entry.workspaceId != null && !enriched.some((e) => entriesMatch(e, entry))
    );
    return [...otherWorkspaces, ...enriched];
  }

  const normalizedIncoming = incoming.map((entry) => {
    const prevMatch = prev.find((p) => entriesMatch(p, entry));
    return {
      ...entry,
      workspaceId: entry.workspaceId ?? workspaceId,
      paneKey: entry.paneKey ?? prevMatch?.paneKey ?? null,
    };
  });

  const mergedIncoming = mergeAgentListWithOutcomes(normalizedIncoming, outcomes);

  // Keep agents from all other workspaces (including unattached workspaceId === null agents),
  // deduplicating any entry that now appears in the refreshed workspace snapshot.
  const retainedOthers = prev.filter((entry) => {
    if (entry.workspaceId === workspaceId) return false;
    return !mergedIncoming.some((inc) => entriesMatch(inc, entry));
  });

  // If this refresh was triggered by an active agent.status.changed event for this workspace
  // and the host list omitted it (e.g. race or providerSessionOnly), preserve the live entry.
  if (preservePayload && preservePayload.workspaceId === workspaceId) {
    const payloadMatched = mergedIncoming.some((inc) =>
      entriesMatch(inc, {
        terminalId: preservePayload.terminalId ?? null,
        sessionId: preservePayload.sessionId ?? null,
        paneKey: preservePayload.paneKey ?? null,
      })
    );
    const effectiveState = preservePayload.mainAgent?.state ?? preservePayload.state;
    if (!payloadMatched && effectiveState !== 'done') {
      const existingLive = prev.find((p) =>
        entriesMatch(p, {
          terminalId: preservePayload.terminalId ?? null,
          sessionId: preservePayload.sessionId ?? null,
          paneKey: preservePayload.paneKey ?? null,
        })
      );
      if (existingLive) {
        return [...retainedOthers, ...mergedIncoming, existingLive];
      }
    }
  }

  return [...retainedOthers, ...mergedIncoming];
}

export function pruneInactiveOtherWorkspaceAgents(
  prev: readonly OrcaAgentEntry[],
  focusedWorkspaceId: string | null
): OrcaAgentEntry[] {
  return prev.filter((entry) => {
    if (focusedWorkspaceId !== null && entry.workspaceId === focusedWorkspaceId) {
      return true;
    }
    return getAgentDisplayState(entry) !== 'done';
  });
}

export function removeWorkspaceAgents(
  prev: readonly OrcaAgentEntry[],
  workspaceId: string
): OrcaAgentEntry[] {
  return prev.filter((entry) => entry.workspaceId !== workspaceId);
}

function getMiniDotClass(displayState: AgentDisplayState): string {
  switch (displayState) {
    case 'error':
      return 'bg-rose-400';
    case 'approval':
      return 'bg-violet-400';
    case 'working':
      return 'animate-island-breathe bg-amber-400';
    case 'done':
      return 'bg-emerald-400';
  }
}

export interface AgentStatusBarProps {
  initialAgents?: readonly OrcaAgentEntry[];
  initialExpanded?: boolean;
  nowMs?: number;
  onVisibilityChange?: (visible: boolean) => void;
  onWorkingChange?: (hasWorkingAgent: boolean) => void;
}

export function AgentStatusBar({
  initialAgents,
  initialExpanded = false,
  nowMs,
  onVisibilityChange,
  onWorkingChange,
}: AgentStatusBarProps) {
  const { t } = useLocale();
  const bridge = getOrcaBridge();
  const [agents, setAgents] = useState<readonly OrcaAgentEntry[]>(() => initialAgents ?? []);
  const [dismissedSignature, setDismissedSignature] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<boolean>(initialExpanded);
  const [tickNow, setTickNow] = useState<number>(() => nowMs ?? Date.now());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackedOutcomesRef = useRef<Map<string, OrcaAgentOutcome>>(new Map());
  const focusedWorkspaceIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!bridge?.host?.call) return;

    let cancelled = false;

    const refreshWorkspaceAgents = async (
      targetWorkspaceId?: string | null,
      preservePayload?: AgentStatusChangedPayload
    ) => {
      try {
        const hasTarget = typeof targetWorkspaceId === 'string' && targetWorkspaceId.length > 0;
        const isDifferentFromFocused = hasTarget && targetWorkspaceId !== focusedWorkspaceIdRef.current;
        const res = (await (isDifferentFromFocused
          ? bridge.host?.call('agents.list', { workspaceId: targetWorkspaceId })
          : bridge.host?.call('agents.list'))) as
          | { agents?: OrcaAgentEntry[] }
          | null
          | undefined;
        if (!cancelled && res && Array.isArray(res.agents)) {
          const scopeWorkspaceId = hasTarget ? targetWorkspaceId : focusedWorkspaceIdRef.current;
          setAgents((prev) =>
            mergeWorkspaceAgents(
              prev,
              res.agents!,
              scopeWorkspaceId,
              trackedOutcomesRef.current,
              preservePayload
            )
          );
        }
      } catch {
        // Gracefully ignore host call errors (e.g. older Orca without workspaceId param)
      }
    };

    const initFocusedWorkspace = async () => {
      try {
        const ctx = (await bridge.host?.call('workspace.readContext')) as
          | { workspaceId?: string | null }
          | null
          | undefined;
        if (!cancelled) {
          focusedWorkspaceIdRef.current = ctx?.workspaceId ?? null;
        }
      } catch {
        // workspace.readContext is optional; fall back to focused agents.list()
      }
      if (!cancelled) {
        await refreshWorkspaceAgents(focusedWorkspaceIdRef.current);
      }
    };

    void initFocusedWorkspace();

    const disposables: OrcaDisposable[] = [];
    if (typeof bridge.on === 'function') {
      try {
        disposables.push(
          bridge.on('agent.status.changed', (raw) => {
            if (cancelled || !raw || typeof raw !== 'object') return;
            const payload = raw as AgentStatusChangedPayload;
            updateTrackedOutcomes(trackedOutcomesRef.current, payload);
            if (
              payload.state === 'working' ||
              payload.state === 'blocked' ||
              payload.state === 'waiting' ||
              payload.state === 'done'
            ) {
              setAgents((prev) => applyAgentStatusChange(prev, payload));
            }
            if (typeof payload.workspaceId === 'string' && payload.workspaceId.length > 0) {
              void refreshWorkspaceAgents(payload.workspaceId, payload);
            }
          })
        );
      } catch {
        // Ignore if event subscription is unavailable
      }

      try {
        disposables.push(
          bridge.on('workspace.changed', (raw) => {
            if (cancelled) return;
            const payload =
              raw && typeof raw === 'object' ? (raw as WorkspaceChangedPayload) : null;
            const nextFocusedId = payload?.context?.workspaceId ?? null;
            focusedWorkspaceIdRef.current = nextFocusedId;
            setAgents((prev) => pruneInactiveOtherWorkspaceAgents(prev, nextFocusedId));
            void refreshWorkspaceAgents(nextFocusedId);
          })
        );
      } catch {
        // Ignore if event subscription is unavailable
      }

      try {
        disposables.push(
          bridge.on('workspace.created', (raw) => {
            if (cancelled || !raw || typeof raw !== 'object') return;
            const payload = raw as WorkspaceLifecyclePayload;
            if (typeof payload.workspaceId === 'string' && payload.workspaceId.length > 0) {
              void refreshWorkspaceAgents(payload.workspaceId);
            }
          })
        );
      } catch {
        // Ignore if event subscription is unavailable
      }

      try {
        disposables.push(
          bridge.on('workspace.removed', (raw) => {
            if (cancelled || !raw || typeof raw !== 'object') return;
            const payload = raw as WorkspaceLifecyclePayload;
            if (typeof payload.workspaceId === 'string' && payload.workspaceId.length > 0) {
              setAgents((prev) => removeWorkspaceAgents(prev, payload.workspaceId!));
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

  const hasWorkingAgent = agents.some((a) => getAgentDisplayState(a) === 'working');

  useEffect(() => {
    onWorkingChange?.(hasWorkingAgent);
    return () => {
      onWorkingChange?.(false);
    };
  }, [hasWorkingAgent, onWorkingChange]);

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
  let displayTone: AgentDisplayState | null = summary ? summary.tone : null;
  let displayPrimary: OrcaAgentEntry | null = summary ? summary.primary : null;
  let displayOthers: readonly OrcaAgentEntry[] = summary ? summary.otherAgents : [];
  let activeSignature: string | null = summary ? summary.signature : null;

  if (summary && isDismissed) {
    if (summary.tone !== 'working' && summary.workingCount > 0) {
      const workingPrimary =
        summary.sortedAgents.find((a) => getAgentDisplayState(a) === 'working') ?? null;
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
  const isError = displayTone === 'error';
  const isApproval = displayTone === 'approval';
  const isWorking = displayTone === 'working';

  const pillText = isError
    ? t('agentBar.error', { name: primaryName })
    : isApproval
      ? t('agentBar.waiting', { name: primaryName })
      : isWorking
        ? primaryName
        : t('agentBar.done', { name: primaryName });

  const { visibleDots, overflowCount } = getExtraAgentDots(displayOthers);

  const capsuleStyle = isError
    ? 'border-rose-400/50 bg-slate-950/80 text-rose-100 shadow-[0_6px_22px_rgba(244,63,94,0.28),inset_0_1px_0_rgba(255,255,255,0.08)]'
    : isApproval
      ? 'border-violet-400/50 bg-slate-950/80 text-violet-100 shadow-[0_6px_22px_rgba(167,139,250,0.24),inset_0_1px_0_rgba(255,255,255,0.08)]'
      : isWorking
        ? 'border-amber-400/40 bg-slate-950/75 text-amber-50 shadow-[0_6px_20px_rgba(251,191,36,0.18),inset_0_1px_0_rgba(255,255,255,0.08)]'
        : 'border-emerald-400/45 bg-emerald-950/75 text-emerald-100 shadow-[0_6px_22px_rgba(16,185,129,0.22),inset_0_1px_0_rgba(255,255,255,0.08)]';

  const getBadgeMeta = (displayState: AgentDisplayState) => {
    switch (displayState) {
      case 'error':
        return {
          label: t('agentBar.badgeError'),
          className: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
        };
      case 'approval':
        return {
          label: t('agentBar.badgeWaiting'),
          className: 'border-violet-400/40 bg-violet-500/15 text-violet-200',
        };
      case 'working':
        return {
          label: t('agentBar.badgeWorking'),
          className: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
        };
      case 'done':
        return {
          label: t('agentBar.badgeDone'),
          className: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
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
              isError
                ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]'
                : isApproval
                  ? 'bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.9)]'
                  : isWorking
                    ? 'animate-island-breathe bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]'
                    : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
            }`}
          />

          {/* Primary agent name / status */}
          <span className="min-w-0 truncate font-semibold tracking-tight">{pillText}</span>

          {/* Live MM:SS elapsed timer when working */}
          {isWorking && (
            <span
              data-testid="agent-elapsed-timer"
              className="shrink-0 font-mono text-[10px] font-medium tabular-nums text-amber-200/85"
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
              {visibleDots.map((other, idx) => {
                const otherDisplayState = getAgentDisplayState(other);
                return (
                  <span
                    key={agentIdentity(other, idx)}
                    data-testid="agent-mini-dot"
                    data-state={otherDisplayState}
                    title={formatAgentDisplayName(other, t('agentBar.defaultName'))}
                    className={`h-1.5 w-1.5 rounded-full ${getMiniDotClass(otherDisplayState)}`}
                  />
                );
              })}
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
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-amber-400/15"
          >
            <div className="animate-island-shimmer h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-amber-400/85 to-transparent" />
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
              const entryDisplayState = getAgentDisplayState(entry);
              const badge = getBadgeMeta(entryDisplayState);
              const taskTitle = entry.task?.title?.trim();
              const elapsed = formatElapsedTime(entry.stateStartedAt, effectiveNow);

              return (
                <li
                  key={agentIdentity(entry, idx)}
                  data-testid="agent-popover-row"
                  data-state={entryDisplayState}
                  className="flex items-start justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.04] px-2.5 py-1.5"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span
                      aria-hidden="true"
                      className={`mt-1 h-2 w-2 shrink-0 rounded-full ${getMiniDotClass(entryDisplayState)}`}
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
