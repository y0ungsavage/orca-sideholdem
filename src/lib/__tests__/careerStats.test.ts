import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CAREER_STATS_STORAGE_KEY,
  MAX_CAREER_HISTORY,
  buildChartSeries,
  createEmptyCareerStats,
  getWinRatePercent,
  loadCareerStats,
  recordCompletedHand,
  resetCareerStatsStorage,
  saveCareerStats,
} from '../careerStats';

const originalOrcaDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'orca');

function installMockOrcaStorage() {
  const backing = new Map<string, unknown>();
  Object.defineProperty(globalThis, 'orca', {
    configurable: true,
    writable: true,
    value: {
      storage: {
        get: async (key: string) => (backing.has(key) ? backing.get(key) : null),
        set: async (key: string, value: unknown) => {
          backing.set(key, value);
        },
        delete: async (key: string) => {
          backing.delete(key);
        },
      },
    },
  });
  return backing;
}

beforeEach(() => {
  Reflect.deleteProperty(globalThis, 'orca');
});

afterEach(() => {
  if (originalOrcaDescriptor) {
    Object.defineProperty(globalThis, 'orca', originalOrcaDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'orca');
  }
});

describe('careerStats', () => {
  it('records hands, tracks whileAgentWorking, best hand rank, biggest pot, and win rate', () => {
    let stats = createEmptyCareerStats();
    stats = recordCompletedHand(stats, {
      netDelta: 240,
      whileAgentWorking: true,
      won: true,
      potWon: 440,
      bestRankCategory: 'Pair',
      timestamp: 1000,
    });
    stats = recordCompletedHand(stats, {
      netDelta: -100,
      whileAgentWorking: false,
      won: false,
      potWon: 0,
      bestRankCategory: 'High Card',
      timestamp: 2000,
    });
    stats = recordCompletedHand(stats, {
      netDelta: 650,
      whileAgentWorking: true,
      won: true,
      potWon: 900,
      bestRankCategory: 'Flush',
      timestamp: 3000,
    });

    expect(stats.totalHands).toBe(3);
    expect(stats.handsWhileAgentWorking).toBe(2);
    expect(stats.handsWon).toBe(2);
    expect(stats.netProfit).toBe(790);
    expect(stats.biggestPotWon).toBe(900);
    expect(stats.bestHandRank).toBe('Flush');
    expect(getWinRatePercent(stats)).toBe(66.7);
    expect(stats.history).toHaveLength(3);
    expect(stats.history[2].cumulativeNet).toBe(790);
  });

  it('caps rolling history at 100 hands while preserving lifetime totals', () => {
    let stats = createEmptyCareerStats();
    for (let i = 1; i <= 125; i += 1) {
      stats = recordCompletedHand(stats, {
        netDelta: i % 2 === 0 ? 50 : -20,
        whileAgentWorking: i % 3 === 0,
        won: i % 2 === 0,
        potWon: i % 2 === 0 ? 100 : 0,
        timestamp: i * 1000,
      });
    }

    expect(stats.totalHands).toBe(125);
    expect(stats.history).toHaveLength(MAX_CAREER_HISTORY);
    expect(stats.history[0].handIndex).toBe(26);
    expect(stats.history[99].handIndex).toBe(125);
    expect(stats.history[99].cumulativeNet).toBe(stats.netProfit);
  });

  it('computes All Hands vs While Agent Working chart series accurately', () => {
    let stats = createEmptyCareerStats();
    stats = recordCompletedHand(stats, {
      netDelta: 100,
      whileAgentWorking: false,
      won: true,
      potWon: 200,
    });
    stats = recordCompletedHand(stats, {
      netDelta: 300,
      whileAgentWorking: true,
      won: true,
      potWon: 500,
    });
    stats = recordCompletedHand(stats, {
      netDelta: -50,
      whileAgentWorking: true,
      won: false,
      potWon: 0,
    });

    const allSeries = buildChartSeries(stats.history, 'all');
    expect(allSeries.points).toHaveLength(3);
    expect(allSeries.latestNet).toBe(350);
    expect(allSeries.minValue).toBe(0);
    expect(allSeries.maxValue).toBe(400);

    const agentSeries = buildChartSeries(stats.history, 'agent');
    expect(agentSeries.points).toHaveLength(2);
    expect(agentSeries.points[0].cumulativeNet).toBe(300);
    expect(agentSeries.points[1].cumulativeNet).toBe(250);
    expect(agentSeries.latestNet).toBe(250);
  });

  it('persists and resets career stats via window.orca.storage', async () => {
    const backing = installMockOrcaStorage();

    let stats = createEmptyCareerStats();
    stats = recordCompletedHand(stats, {
      netDelta: 500,
      whileAgentWorking: true,
      won: true,
      potWon: 800,
      bestRankCategory: 'Full House',
    });

    await saveCareerStats(stats);
    expect(backing.has(CAREER_STATS_STORAGE_KEY)).toBe(true);

    const loaded = await loadCareerStats();
    expect(loaded.totalHands).toBe(1);
    expect(loaded.netProfit).toBe(500);
    expect(loaded.bestHandRank).toBe('Full House');

    const cleared = await resetCareerStatsStorage();
    expect(cleared.totalHands).toBe(0);
    expect(backing.has(CAREER_STATS_STORAGE_KEY)).toBe(false);

    const afterReset = await loadCareerStats();
    expect(afterReset.totalHands).toBe(0);
    expect(afterReset.history).toHaveLength(0);
  });
});
