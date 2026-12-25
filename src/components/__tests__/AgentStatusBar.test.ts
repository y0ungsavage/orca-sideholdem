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
  getExtraAgentDots,
  type OrcaAgentEntry,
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

describe('AgentStatusBar (Dynamic Island Floating Capsule)', () => {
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

  it('renders working floating capsule with breathing pulse, 2px shimmer line, agent name, and live MM:SS elapsed timer', () => {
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
    expect(html).toContain('bg-rose-400');
    expect(html).toContain('border-rose-400/35');
    expect(html).toContain('data-testid="agent-status-dismiss"');
  });

  it('highlights done state in soft emerald glow and waiting/blocked in soft amber glow', () => {
    const doneAgents: OrcaAgentEntry[] = [
      {
        terminalId: 't1',
        title: 'Build',
        agent: 'codex',
        state: 'done',
        stateStartedAt: 2000,
      },
    ];

    const enDone = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: doneAgents, nowMs: 12_000 })
    );
    expect(enDone).toContain('data-tone="done"');
    expect(enDone).toContain('Codex done');
    expect(enDone).not.toContain('data-testid="agent-shimmer-line"');

    setLocale('zh-CN', { persist: false });
    const zhDone = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: doneAgents, nowMs: 12_000 })
    );
    expect(zhDone).toContain('Codex 已完成');

    setLocale('en', { persist: false });

    const waitingAgents: OrcaAgentEntry[] = [
      {
        terminalId: 't2',
        title: 'Review',
        agent: 'claude',
        state: 'waiting',
        stateStartedAt: 5000,
      },
    ];
    const enWait = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: waitingAgents, nowMs: 15_000 })
    );
    expect(enWait).toContain('data-tone="attention"');
    expect(enWait).toContain('Claude waiting');
  });

  it('renders colored mini status dots for other agents and only shows +N when >4 extra agents', () => {
    const threeAgents: OrcaAgentEntry[] = [
      { terminalId: 't1', title: null, agent: 'claude', state: 'waiting', stateStartedAt: 3000 },
      { terminalId: 't2', title: null, agent: 'codex', state: 'working', stateStartedAt: 2000 },
      { terminalId: 't3', title: null, agent: 'gemini', state: 'done', stateStartedAt: 1000 },
    ];

    const summary3 = deriveAgentBarSummary(threeAgents);
    expect(summary3?.tone).toBe('attention');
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
    expect(expandedHtml.match(/data-testid="agent-popover-row"/g)).toHaveLength(2);
    expect(expandedHtml).toContain('Review PR #42');
    expect(expandedHtml).toContain('Run unit tests');
    expect(expandedHtml).toContain('Waiting');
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
