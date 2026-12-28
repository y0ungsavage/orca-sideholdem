import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import {
  AgentStatusBar,
  MAX_EXTRA_STATUS_DOTS,
  applyAgentStatusChange,
  deriveAgentBarSummary,
  formatAgentDisplayName,
  formatElapsedTime,
  getAgentDisplayState,
  getExtraAgentDots,
  mergeAgentListWithOutcomes,
  mergeWorkspaceAgents,
  pruneInactiveOtherWorkspaceAgents,
  removeWorkspaceAgents,
  updateTrackedOutcomes,
  type OrcaAgentEntry,
  type OrcaAgentOutcome,
} from '../AgentStatusBar';
import { CardView } from '../CardView';
import { Lobby } from '../Lobby';
import { TableHeader } from '../TableHeader';

const originalOrcaDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'orca');

beforeEach(() => {
  setLocale(DEFAULT_LOCALE, { persist: false });
  Reflect.deleteProperty(globalThis, 'orca');
});

afterEach(() => {
  setLocale(DEFAULT_LOCALE, { persist: false });
  if (originalOrcaDescriptor) {
    Object.defineProperty(globalThis, 'orca', originalOrcaDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'orca');
  }
});

describe('AgentStatusBar (4-State Dynamic Island Floating Capsule)', () => {
  it('degrades gracefully and renders nothing when window.orca is absent', () => {
    const html = renderToStaticMarkup(React.createElement(AgentStatusBar, {}));
    expect(html).toBe('');
  });

  it('formats elapsed time as MM:SS and clamps negative deltas to 00:00', () => {
    expect(formatElapsedTime(10_000, 10_000)).toBe('00:00');
    expect(formatElapsedTime(10_000, 15_000)).toBe('00:05');
    expect(formatElapsedTime(10_000, 75_000)).toBe('01:05');
    expect(formatElapsedTime(10_000, 3_670_000)).toBe('61:00');
    expect(formatElapsedTime(20_000, 10_000)).toBe('00:00');
    expect(formatElapsedTime(0, 50_000)).toBe('00:00');
  });

  it('renders working state in warm amber/yellow with breathing pulse, 2px shimmer line, and live MM:SS timer', () => {
    const workingAgents: OrcaAgentEntry[] = [
      {
        terminalId: 't1',
        title: 'Codex',
        agent: 'codex',
        state: 'working',
        stateStartedAt: 100_000,
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(AgentStatusBar, {
        initialAgents: workingAgents,
        nowMs: 165_000,
      })
    );
    expect(html).toContain('data-testid="agent-status-bar"');
    expect(html).toContain('data-tone="working"');
    expect(html).toContain('backdrop-blur-md');
    expect(html).toContain('rounded-full');
    expect(html).toContain('Codex');
    expect(html).toContain('data-testid="agent-elapsed-timer"');
    expect(html).toContain('01:05');
    expect(html).toContain('data-testid="agent-shimmer-line"');
    expect(html).toContain('animate-island-shimmer');
    expect(html).toContain('bg-amber-400');
    expect(html).toContain('border-amber-400/40');
    expect(html).toContain('data-testid="agent-status-dismiss"');
  });

  it('renders all 4 traffic-light colors: red (error), purple (approval), yellow (working), green (done) in English and Chinese', () => {
    // 1. Error (Red)
    const errorAgents: OrcaAgentEntry[] = [
      {
        terminalId: 't-err',
        title: 'Build',
        agent: 'codex',
        state: 'done',
        stateStartedAt: 4000,
        outcome: 'failure',
      },
    ];
    const enError = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: errorAgents, nowMs: 12_000 })
    );
    expect(enError).toContain('data-tone="error"');
    expect(enError).toContain('Codex needs attention');
    expect(enError).toContain('bg-rose-400');
    expect(enError).toContain('border-rose-400/50');
    expect(enError).not.toContain('data-testid="agent-shimmer-line"');

    setLocale('zh-CN', { persist: false });
    const zhError = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: errorAgents, nowMs: 12_000 })
    );
    expect(zhError).toContain('Codex 需要介入');

    // 2. Approval / Waiting & Blocked (Purple)
    setLocale('en', { persist: false });
    const waitingAgents: OrcaAgentEntry[] = [
      {
        terminalId: 't-wait',
        title: 'Review',
        agent: 'claude',
        state: 'waiting',
        stateStartedAt: 5000,
      },
    ];
    const enWait = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: waitingAgents, nowMs: 15_000 })
    );
    expect(enWait).toContain('data-tone="approval"');
    expect(enWait).toContain('Claude awaiting approval');
    expect(enWait).toContain('bg-violet-400');
    expect(enWait).toContain('border-violet-400/50');

    setLocale('zh-CN', { persist: false });
    const zhWait = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: waitingAgents, nowMs: 15_000 })
    );
    expect(zhWait).toContain('Claude 等待批准');

    // Blocked also maps to purple approval
    setLocale('en', { persist: false });
    const blockedAgents: OrcaAgentEntry[] = [
      {
        terminalId: 't-blk',
        title: 'Review',
        agent: 'claude',
        state: 'blocked',
        stateStartedAt: 5000,
      },
    ];
    const enBlocked = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: blockedAgents, nowMs: 15_000 })
    );
    expect(enBlocked).toContain('data-tone="approval"');
    expect(enBlocked).toContain('bg-violet-400');

    // 4. Done (Green)
    const doneAgents: OrcaAgentEntry[] = [
      {
        terminalId: 't-done',
        title: 'Build',
        agent: 'antigravity',
        state: 'done',
        stateStartedAt: 2000,
      },
    ];
    const enDone = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: doneAgents, nowMs: 12_000 })
    );
    expect(enDone).toContain('data-tone="done"');
    expect(enDone).toContain('Antigravity done');
    expect(enDone).toContain('bg-emerald-400');
    expect(enDone).toContain('border-emerald-400/45');

    setLocale('zh-CN', { persist: false });
    const zhDone = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: doneAgents, nowMs: 12_000 })
    );
    expect(zhDone).toContain('Antigravity 已完成');
  });

  it('enforces strict priority ordering: Red (error) > Purple (approval) > Yellow (working) > Green (done)', () => {
    const allFour: OrcaAgentEntry[] = [
      { terminalId: 't-done', title: null, agent: 'gemini', state: 'done', stateStartedAt: 4000 },
      { terminalId: 't-work', title: null, agent: 'codex', state: 'working', stateStartedAt: 3000 },
      { terminalId: 't-wait', title: null, agent: 'claude', state: 'waiting', stateStartedAt: 2000 },
      {
        terminalId: 't-err',
        title: null,
        agent: 'antigravity',
        state: 'done',
        stateStartedAt: 1000,
        outcome: 'interruption',
      },
    ];

    // Error wins over approval, working, done
    const s1 = deriveAgentBarSummary(allFour)!;
    expect(s1.tone).toBe('error');
    expect(s1.primary.agent).toBe('antigravity');
    expect(s1.sortedAgents.map((a) => getAgentDisplayState(a))).toEqual([
      'error',
      'approval',
      'working',
      'done',
    ]);

    // Without error: approval wins over working and done
    const s2 = deriveAgentBarSummary(allFour.slice(0, 3))!;
    expect(s2.tone).toBe('approval');
    expect(s2.primary.agent).toBe('claude');

    // Without error & approval: working wins over done
    const s3 = deriveAgentBarSummary(allFour.slice(0, 2))!;
    expect(s3.tone).toBe('working');
    expect(s3.primary.agent).toBe('codex');

    // Only done left
    const s4 = deriveAgentBarSummary(allFour.slice(0, 1))!;
    expect(s4.tone).toBe('done');
    expect(s4.primary.agent).toBe('gemini');
  });

  it('tracks mainAgent.outcome failure/interruption/cancellation across refreshes and clears when working or success', () => {
    const tracked = new Map<string, OrcaAgentOutcome>();
    const initial: OrcaAgentEntry[] = [
      {
        terminalId: 't1',
        title: 'Codex',
        agent: 'codex',
        state: 'working',
        stateStartedAt: 100,
        sessionId: 'sess-1',
      },
    ];

    // Agent fails with mainAgent.outcome = 'failure'
    const failurePayload = {
      workspaceId: 'ws1',
      paneKey: 'pane1',
      terminalId: 't1',
      sessionId: 'sess-1',
      state: 'done' as const,
      receivedAt: 500,
      mainAgent: {
        state: 'done' as const,
        outcome: 'failure' as const,
        stateStartedAt: 500,
      },
    };
    updateTrackedOutcomes(tracked, failurePayload);
    const afterFail = applyAgentStatusChange(initial, failurePayload);
    expect(afterFail[0].outcome).toBe('failure');
    expect(getAgentDisplayState(afterFail[0])).toBe('error');

    // Subsequent agents.list refresh (without outcome field) preserves tracked error outcome
    const refreshedFromList = mergeAgentListWithOutcomes(
      [
        {
          terminalId: 't1',
          title: 'Codex',
          agent: 'codex',
          state: 'done',
          stateStartedAt: 500,
          sessionId: 'sess-1',
        },
      ],
      tracked
    );
    expect(refreshedFromList[0].outcome).toBe('failure');
    expect(getAgentDisplayState(refreshedFromList[0])).toBe('error');

    // Agent resumes working -> clears tracked error outcome immediately
    const resumePayload = {
      workspaceId: 'ws1',
      paneKey: 'pane1',
      terminalId: 't1',
      sessionId: 'sess-1',
      state: 'working' as const,
      receivedAt: 900,
      mainAgent: {
        state: 'working' as const,
        stateStartedAt: 900,
      },
    };
    updateTrackedOutcomes(tracked, resumePayload);
    const afterResume = applyAgentStatusChange(refreshedFromList, resumePayload);
    expect(afterResume[0].outcome).toBeUndefined();
    expect(getAgentDisplayState(afterResume[0])).toBe('working');

    // Cancellation also marks error, and subsequent success clears it
    const cancelPayload = {
      workspaceId: 'ws1',
      paneKey: 'pane1',
      terminalId: 't1',
      sessionId: 'sess-1',
      state: 'done' as const,
      receivedAt: 1200,
      mainAgent: {
        state: 'done' as const,
        outcome: 'cancellation' as const,
        stateStartedAt: 1200,
      },
    };
    updateTrackedOutcomes(tracked, cancelPayload);
    const afterCancel = applyAgentStatusChange(afterResume, cancelPayload);
    expect(getAgentDisplayState(afterCancel[0])).toBe('error');

    const successPayload = {
      workspaceId: 'ws1',
      paneKey: 'pane1',
      terminalId: 't1',
      sessionId: 'sess-1',
      state: 'done' as const,
      receivedAt: 1500,
      mainAgent: {
        state: 'done' as const,
        outcome: 'success' as const,
        stateStartedAt: 1500,
      },
    };
    updateTrackedOutcomes(tracked, successPayload);
    const afterSuccess = applyAgentStatusChange(afterCancel, successPayload);
    expect(afterSuccess[0].outcome).toBeUndefined();
    expect(getAgentDisplayState(afterSuccess[0])).toBe('done');
  });

  it('renders colored mini status dots for other agents and only shows +N when >4 extra agents', () => {
    const threeAgents: OrcaAgentEntry[] = [
      { terminalId: 't1', title: null, agent: 'claude', state: 'waiting', stateStartedAt: 3000 },
      { terminalId: 't2', title: null, agent: 'codex', state: 'working', stateStartedAt: 2000 },
      { terminalId: 't3', title: null, agent: 'gemini', state: 'done', stateStartedAt: 1000 },
    ];

    const summary3 = deriveAgentBarSummary(threeAgents);
    expect(summary3?.tone).toBe('approval');
    expect(summary3?.primary.agent).toBe('claude');
    expect(summary3?.otherAgents).toHaveLength(2);

    const html3 = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: threeAgents, nowMs: 10_000 })
    );
    expect(html3).toContain('data-testid="agent-extra-dots"');
    expect(html3.match(/data-testid="agent-mini-dot"/g)).toHaveLength(2);
    expect(html3).not.toContain('data-testid="agent-extra-overflow"');

    // 6 agents total -> 1 primary + 5 extra -> 4 mini dots + "+1"
    const sixAgents: OrcaAgentEntry[] = [
      { terminalId: 't1', title: null, agent: 'claude', state: 'blocked', stateStartedAt: 6000 },
      { terminalId: 't2', title: null, agent: 'codex', state: 'working', stateStartedAt: 5000 },
      { terminalId: 't3', title: null, agent: 'gemini', state: 'working', stateStartedAt: 4000 },
      { terminalId: 't4', title: null, agent: 'cursor', state: 'done', stateStartedAt: 3000 },
      { terminalId: 't5', title: null, agent: 'copilot', state: 'done', stateStartedAt: 2000 },
      { terminalId: 't6', title: null, agent: 'kimi', state: 'done', stateStartedAt: 1000 },
    ];

    const { visibleDots, overflowCount } = getExtraAgentDots(
      deriveAgentBarSummary(sixAgents)!.otherAgents
    );
    expect(visibleDots).toHaveLength(MAX_EXTRA_STATUS_DOTS);
    expect(overflowCount).toBe(1);

    const html6 = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: sixAgents, nowMs: 20_000 })
    );
    expect(html6.match(/data-testid="agent-mini-dot"/g)).toHaveLength(4);
    expect(html6).toContain('data-testid="agent-extra-overflow"');
    expect(html6).toContain('+1');
  });

  it('renders click-to-expand floating popover listing every agent with task.title, badge, and elapsed time', () => {
    const agents: OrcaAgentEntry[] = [
      {
        terminalId: 't0',
        title: 'Antigravity',
        agent: 'antigravity',
        state: 'done',
        stateStartedAt: 5_000,
        outcome: 'failure',
        task: { title: 'Fix build' },
      },
      {
        terminalId: 't1',
        title: 'Claude',
        agent: 'claude',
        state: 'waiting',
        stateStartedAt: 10_000,
        task: { title: 'Review PR #42' },
      },
      {
        terminalId: 't2',
        title: 'Codex',
        agent: 'codex',
        state: 'working',
        stateStartedAt: 40_000,
        task: { title: 'Run unit tests' },
      },
    ];

    // Collapsed by default
    const collapsedHtml = renderToStaticMarkup(
      React.createElement(AgentStatusBar, {
        initialAgents: agents,
        initialExpanded: false,
        nowMs: 100_000,
      })
    );
    expect(collapsedHtml).not.toContain('data-testid="agent-status-popover"');

    // Expanded floating popover
    const expandedHtml = renderToStaticMarkup(
      React.createElement(AgentStatusBar, {
        initialAgents: agents,
        initialExpanded: true,
        nowMs: 100_000,
      })
    );
    expect(expandedHtml).toContain('data-testid="agent-status-popover"');
    expect(expandedHtml.match(/data-testid="agent-popover-row"/g)).toHaveLength(3);
    expect(expandedHtml).toContain('Fix build');
    expect(expandedHtml).toContain('Review PR #42');
    expect(expandedHtml).toContain('Run unit tests');
    expect(expandedHtml).toContain('Needs attention');
    expect(expandedHtml).toContain('Awaiting approval');
    expect(expandedHtml).toContain('Working');
    expect(expandedHtml).toContain('01:30');
    expect(expandedHtml).toContain('01:00');
  });

  it('formats known and fallback agent names cleanly and applies live status changes', () => {
    expect(formatAgentDisplayName({ agent: 'codex', title: null })).toBe('Codex');
    expect(formatAgentDisplayName({ agent: 'claude', title: 'Task' })).toBe('Claude');
    expect(formatAgentDisplayName({ agent: null, title: 'Worker 1' })).toBe('Worker 1');
    expect(formatAgentDisplayName({ agent: null, title: null }, 'Agent')).toBe('Agent');

    const initial: OrcaAgentEntry[] = [
      {
        terminalId: 't1',
        title: 'Codex',
        agent: 'codex',
        state: 'working',
        stateStartedAt: 100,
      },
    ];

    const updated = applyAgentStatusChange(initial, {
      workspaceId: 'ws1',
      paneKey: 'pane1',
      terminalId: 't1',
      state: 'done',
      receivedAt: 500,
    });
    expect(updated).toHaveLength(1);
    expect(updated[0].state).toBe('done');
    expect(updated[0].stateStartedAt).toBe(500);
    expect(updated[0].agent).toBe('codex');
    expect(updated[0].workspaceId).toBe('ws1');
    expect(updated[0].paneKey).toBe('pane1');
  });

  it('preserves bot-spawned workers in other workspaces when focused agents.list() returns empty or different agents', () => {
    const outcomes = new Map<string, OrcaAgentOutcome>();

    // Focused workspace has one done agent
    const initial: OrcaAgentEntry[] = [
      {
        terminalId: 't-focused',
        title: 'Claude',
        agent: 'claude',
        state: 'done',
        stateStartedAt: 1000,
        workspaceId: 'ws-focused',
        paneKey: 'pane-focused',
      },
    ];

    // Bot spawns a worker in another worktree -> global agent.status.changed fires
    const botWorkerPayload = {
      workspaceId: 'ws-bot-worker',
      paneKey: 'pane-bot-1',
      terminalId: 't-bot-1',
      title: 'Worker',
      state: 'working' as const,
      receivedAt: 2000,
      sessionId: 'sess-bot-1',
      mainAgent: {
        state: 'working' as const,
        stateStartedAt: 2000,
      },
    };
    const afterEvent = applyAgentStatusChange(initial, botWorkerPayload);
    expect(afterEvent).toHaveLength(2);
    expect(deriveAgentBarSummary(afterEvent)?.tone).toBe('working');

    // Refreshing the focused workspace (ws-focused) does NOT wipe the bot-spawned worker
    const afterFocusedRefresh = mergeWorkspaceAgents(
      afterEvent,
      [
        {
          terminalId: 't-focused',
          title: 'Claude',
          agent: 'claude',
          state: 'done',
          stateStartedAt: 1000,
        },
      ],
      'ws-focused',
      outcomes
    );
    expect(afterFocusedRefresh).toHaveLength(2);
    expect(afterFocusedRefresh.some((a) => a.sessionId === 'sess-bot-1' && a.state === 'working')).toBe(
      true
    );
    expect(deriveAgentBarSummary(afterFocusedRefresh)?.tone).toBe('working');

    // Focusing a bot chat (focusedWorkspaceId === null) where agents.list() returns [] also preserves the worker
    const afterBotChatRefresh = mergeWorkspaceAgents(afterFocusedRefresh, [], null, outcomes);
    expect(afterBotChatRefresh).toHaveLength(2);
    expect(deriveAgentBarSummary(afterBotChatRefresh)?.tone).toBe('working');
  });

  it('enriches cross-workspace bot worker via agents.list({ workspaceId }) without duplicating or dropping focused agents', () => {
    const outcomes = new Map<string, OrcaAgentOutcome>();
    const focusedEntry: OrcaAgentEntry = {
      terminalId: 't-focused',
      title: 'Claude',
      agent: 'claude',
      state: 'done',
      stateStartedAt: 1000,
      workspaceId: 'ws-focused',
    };

    const botPayload = {
      workspaceId: 'ws-bot',
      paneKey: 'pane-bot-2',
      terminalId: 't-bot-2',
      title: 'Worker',
      state: 'working' as const,
      receivedAt: 3000,
      sessionId: 'sess-bot-2',
    };
    const afterEvent = applyAgentStatusChange([focusedEntry], botPayload);

    // agents.list({ workspaceId: 'ws-bot' }) returns full metadata (agent kind + task title, no paneKey)
    const afterEnrich = mergeWorkspaceAgents(
      afterEvent,
      [
        {
          terminalId: 't-bot-2',
          title: 'Worker',
          agent: 'antigravity',
          state: 'working',
          stateStartedAt: 3000,
          sessionId: 'sess-bot-2',
          task: { title: 'Investigate AgentStatusBar' },
        },
      ],
      'ws-bot',
      outcomes,
      botPayload
    );

    expect(afterEnrich).toHaveLength(2);
    const enrichedWorker = afterEnrich.find((a) => a.sessionId === 'sess-bot-2')!;
    expect(enrichedWorker.agent).toBe('antigravity');
    expect(enrichedWorker.task?.title).toBe('Investigate AgentStatusBar');
    expect(enrichedWorker.workspaceId).toBe('ws-bot');
    expect(enrichedWorker.paneKey).toBe('pane-bot-2');
    expect(afterEnrich.some((a) => a.terminalId === 't-focused')).toBe(true);
  });

  it('preserves live worker entry if agents.list({ workspaceId }) temporarily omits it, and keeps unattached (workspaceId: null) workers', () => {
    const outcomes = new Map<string, OrcaAgentOutcome>();
    const livePayload = {
      workspaceId: 'ws-bot',
      paneKey: 'pane-bot-3',
      state: 'working' as const,
      receivedAt: 4000,
      sessionId: 'sess-bot-3',
    };
    const afterLive = applyAgentStatusChange([], livePayload);

    // Even if agents.list({ workspaceId: 'ws-bot' }) returns [] due to race or providerSessionOnly,
    // the active worker from preservePayload stays visible
    const afterEmptyList = mergeWorkspaceAgents(afterLive, [], 'ws-bot', outcomes, livePayload);
    expect(afterEmptyList).toHaveLength(1);
    expect(afterEmptyList[0].sessionId).toBe('sess-bot-3');
    expect(afterEmptyList[0].state).toBe('working');

    // Unattached pane (workspaceId: null) stays visible across focused-workspace refreshes
    const withUnattached = applyAgentStatusChange(afterEmptyList, {
      workspaceId: null,
      paneKey: 'pane-unattached',
      title: 'Background Agent',
      state: 'working',
      receivedAt: 5000,
    });
    const afterOtherWorkspaceRefresh = mergeWorkspaceAgents(
      withUnattached,
      [
        {
          terminalId: 't-other',
          title: 'Codex',
          agent: 'codex',
          state: 'done',
          stateStartedAt: 4500,
        },
      ],
      'ws-other',
      outcomes
    );
    expect(afterOtherWorkspaceRefresh.some((a) => a.paneKey === 'pane-unattached')).toBe(true);
  });

  it('prunes inactive other-workspace agents on workspace switch while keeping active workers, and removes agents on workspace.removed', () => {
    const entries: OrcaAgentEntry[] = [
      {
        terminalId: 't-old-done',
        title: 'Old Done',
        agent: 'claude',
        state: 'done',
        stateStartedAt: 1000,
        workspaceId: 'ws-old',
      },
      {
        terminalId: 't-bot-working',
        title: 'Bot Worker',
        agent: 'codex',
        state: 'working',
        stateStartedAt: 2000,
        workspaceId: 'ws-bot',
      },
      {
        terminalId: 't-bot-approval',
        title: 'Approval Worker',
        agent: 'gemini',
        state: 'waiting',
        stateStartedAt: 2500,
        workspaceId: 'ws-bot-2',
      },
      {
        terminalId: 't-new-done',
        title: 'New Focused Done',
        agent: 'antigravity',
        state: 'done',
        stateStartedAt: 3000,
        workspaceId: 'ws-new',
      },
    ];

    const afterSwitch = pruneInactiveOtherWorkspaceAgents(entries, 'ws-new');
    expect(afterSwitch.map((e) => e.terminalId)).toEqual([
      't-bot-working',
      't-bot-approval',
      't-new-done',
    ]);

    const afterRemoval = removeWorkspaceAgents(afterSwitch, 'ws-bot');
    expect(afterRemoval.map((e) => e.terminalId)).toEqual(['t-bot-approval', 't-new-done']);
  });
});

describe('CardView refined suit proportions', () => {
  it('keeps card dimensions and rank numerals intact while rendering slightly smaller suit symbols', () => {
    const smHtml = renderToStaticMarkup(
      React.createElement(CardView, { card: { rank: 'A', suit: 'spades' }, size: 'sm' })
    );
    expect(smHtml).toContain('h-[46px] w-[32px]');
    expect(smHtml).toContain('text-[10px]');
    expect(smHtml).toContain('text-[10.5px]');
    expect(smHtml).toContain('text-[15.5px]');

    const lgHtml = renderToStaticMarkup(
      React.createElement(CardView, { card: { rank: 'K', suit: 'hearts' }, size: 'lg' })
    );
    expect(lgHtml).toContain('h-[68px] w-12');
    expect(lgHtml).toContain('text-xs');
    expect(lgHtml).toContain('text-[13px]');
    expect(lgHtml).toContain('text-[22.5px]');
  });
});

describe('Dynamic Island top clearance', () => {
  it('adds top clearance to Lobby and TableHeader when capsule is visible and omits it when hidden', () => {
    const lobbyDefault = renderToStaticMarkup(React.createElement(Lobby));
    expect(lobbyDefault).toContain('pt-7');
    expect(lobbyDefault).not.toContain('pt-[42px]');

    const lobbyClear = renderToStaticMarkup(React.createElement(Lobby, { topClearance: true }));
    expect(lobbyClear).toContain('pt-[42px]');

    const headerDefault = renderToStaticMarkup(React.createElement(TableHeader));
    expect(headerDefault).toContain('pt-1.5');
    expect(headerDefault).not.toContain('pt-[40px]');

    const headerClear = renderToStaticMarkup(
      React.createElement(TableHeader, { topClearance: true })
    );
    expect(headerClear).toContain('pt-[40px]');
  });
});
