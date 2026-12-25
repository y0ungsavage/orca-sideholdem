import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import {
  AgentStatusBar,
  applyAgentStatusChange,
  deriveAgentBarSummary,
  formatAgentDisplayName,
  type OrcaAgentEntry,
} from '../AgentStatusBar';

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

describe('AgentStatusBar', () => {
  it('degrades gracefully and renders nothing when window.orca is absent', () => {
    const html = renderToStaticMarkup(React.createElement(AgentStatusBar));
    expect(html).toBe('');
  });

  it('renders quiet low-contrast working strip in zh-CN and en', () => {
    const workingAgents: OrcaAgentEntry[] = [
      {
        terminalId: 't1',
        title: 'Codex',
        agent: 'codex',
        state: 'working',
        stateStartedAt: 1000,
      },
    ];

    const zhHtml = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: workingAgents })
    );
    expect(zhHtml).toContain('data-testid="agent-status-bar"');
    expect(zhHtml).toContain('data-tone="working"');
    expect(zhHtml).toContain('Agent 运行中…');
    expect(zhHtml).not.toContain('data-testid="agent-status-dismiss"');

    setLocale('en', { persist: false });
    const enHtml = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: workingAgents })
    );
    expect(enHtml).toContain('Agent working…');
  });

  it('highlights done state in soft green with agent name and dismiss button', () => {
    const agents: OrcaAgentEntry[] = [
      {
        terminalId: 't1',
        title: 'Build',
        agent: 'codex',
        state: 'done',
        stateStartedAt: 2000,
      },
    ];

    const zhHtml = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: agents })
    );
    expect(zhHtml).toContain('data-tone="done"');
    expect(zhHtml).toContain('Codex 已完成');
    expect(zhHtml).toContain('data-testid="agent-status-dismiss"');

    setLocale('en', { persist: false });
    const enHtml = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: agents })
    );
    expect(enHtml).toContain('Codex done');
  });

  it('prioritizes waiting/blocked over done and working with soft amber highlight', () => {
    const agents: OrcaAgentEntry[] = [
      {
        terminalId: 't1',
        title: 'Codex',
        agent: 'codex',
        state: 'done',
        stateStartedAt: 2000,
      },
      {
        terminalId: 't2',
        title: 'Claude',
        agent: 'claude',
        state: 'waiting',
        stateStartedAt: 1500,
      },
      {
        terminalId: 't3',
        title: 'Gemini',
        agent: 'gemini',
        state: 'working',
        stateStartedAt: 1000,
      },
    ];

    const summary = deriveAgentBarSummary(agents);
    expect(summary?.tone).toBe('attention');
    if (summary?.tone === 'attention') {
      expect(summary.primary.agent).toBe('claude');
      expect(summary.workingCount).toBe(1);
    }

    const zhHtml = renderToStaticMarkup(
      React.createElement(AgentStatusBar, { initialAgents: agents })
    );
    expect(zhHtml).toContain('data-tone="attention"');
    expect(zhHtml).toContain('Claude 等待审批');
    expect(zhHtml).toContain('data-testid="agent-status-dismiss"');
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
