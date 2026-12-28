import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import { createEmptyCareerStats, recordCompletedHand } from '../../lib/careerStats';
import { Lobby } from '../Lobby';
import { SettingsModal } from '../SettingsModal';
import { StatsRecordsSheet } from '../StatsRecordsSheet';
import { TableHeader } from '../TableHeader';

beforeEach(() => {
  setLocale(DEFAULT_LOCALE, { persist: false });
});

afterEach(() => {
  setLocale(DEFAULT_LOCALE, { persist: false });
});

describe('Unified StatsRecordsSheet & De-cluttered Header/Lobby', () => {
  it('renders Career tab with 2x2 metric cards, inline SVG bankroll chart, filter toggle, and Reset button', () => {
    let stats = createEmptyCareerStats();
    stats = recordCompletedHand(stats, {
      netDelta: 450,
      whileAgentWorking: true,
      won: true,
      potWon: 650,
      bestRankCategory: 'Full House',
    });
    stats = recordCompletedHand(stats, {
      netDelta: -100,
      whileAgentWorking: false,
      won: false,
      potWon: 0,
    });

    const html = renderToStaticMarkup(
      React.createElement(StatsRecordsSheet, {
        onClose: () => {},
        initialTab: 'career',
        careerStatsOverride: stats,
        inGame: false,
      })
    );

    expect(html).toContain('data-testid="stats-records-sheet"');
    expect(html).toContain('data-testid="stats-tab-career"');
    expect(html).toContain('data-testid="stats-tab-ledger"');
    expect(html).toContain('data-testid="stats-tab-log"');
    expect(html).toContain('data-testid="stats-panel-career"');
    expect(html).toContain('+350');
    expect(html).toContain('1 while Agent working');
    expect(html).toContain('50.0%');
    expect(html).toContain('+650');
    expect(html).toContain('Full House');
    expect(html).toContain('data-testid="career-bankroll-svg"');
    expect(html).toContain('data-testid="career-filter-all"');
    expect(html).toContain('data-testid="career-filter-agent"');
    expect(html).toContain('data-testid="career-reset-button"');
  });

  it('renders empty state when 0 hands played and switches cleanly to Ledger and Log tabs', () => {
    const emptyCareer = renderToStaticMarkup(
      React.createElement(StatsRecordsSheet, {
        onClose: () => {},
        initialTab: 'career',
        careerStatsOverride: createEmptyCareerStats(),
        inGame: false,
      })
    );
    expect(emptyCareer).toContain('data-testid="career-chart-empty"');

    const ledgerHtml = renderToStaticMarkup(
      React.createElement(StatsRecordsSheet, {
        onClose: () => {},
        initialTab: 'ledger',
        ledgerOverride: [
          {
            playerId: 'hero',
            name: 'Hero',
            initialStack: 2000,
            totalRebuys: 0,
            currentStack: 2450,
            netPoints: 450,
          },
          {
            playerId: 'busted',
            name: 'BustedAI',
            initialStack: 2000,
            totalRebuys: 0,
            currentStack: 0,
            netPoints: -2000,
          },
          {
            playerId: 'leader',
            name: 'SharkAI',
            initialStack: 2000,
            totalRebuys: 0,
            currentStack: 3550,
            netPoints: 1550,
          },
        ],
        inGame: true,
      })
    );
    expect(ledgerHtml).toContain('data-testid="stats-panel-ledger"');
    expect(ledgerHtml).toContain('Hero');
    expect(ledgerHtml).toContain('+450');
    // Verify descending order in rendered DOM: SharkAI (+1550) -> Hero (+450) -> BustedAI (-2000)
    expect(ledgerHtml.indexOf('SharkAI')).toBeLessThan(ledgerHtml.indexOf('Hero'));
    expect(ledgerHtml.indexOf('Hero')).toBeLessThan(ledgerHtml.indexOf('BustedAI'));

    const logHtml = renderToStaticMarkup(
      React.createElement(StatsRecordsSheet, {
        onClose: () => {},
        initialTab: 'log',
        handLogOverride: [
          {
            id: 'l1',
            handNumber: 1,
            text: '[Flop] Hero bet 60',
            timestamp: 1000,
            kind: 'action',
          },
        ],
        inGame: true,
      })
    );
    expect(logHtml).toContain('data-testid="stats-panel-log"');
    expect(logHtml).toContain('[Flop] Hero bet 60');
  });

  it('de-clutters TableHeader with a single unified Stats button and adds Lobby Stats pill + Settings Quips toggle', () => {
    const headerHtml = renderToStaticMarkup(React.createElement(TableHeader));
    expect(headerHtml).toContain('data-testid="header-stats-button"');
    expect(headerHtml).not.toContain('📜');

    const lobbyHtml = renderToStaticMarkup(React.createElement(Lobby));
    expect(lobbyHtml).toContain('data-testid="lobby-stats-button"');
    expect(lobbyHtml).toContain('data-testid="settings-button"');

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsModal, { onClose: () => {} })
    );
    expect(settingsHtml).toContain('data-testid="settings-quips-toggle"');
    expect(settingsHtml).toContain('AI Table Quips');
  });
});
