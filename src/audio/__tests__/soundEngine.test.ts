import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _resetAudioForTests,
  playCardFlip,
  playDeal,
  playDealerKnock,
  playElimination,
  playPotAward,
  playRiverSettle,
  setSoundEnabled,
} from '../soundEngine';

function createMockAudioContext() {
  const createdOscillators: Array<{ startTimes: number[] }> = [];
  const createdSources: Array<{ startTimes: number[] }> = [];

  class MockAudioContext {
    currentTime = 1.0;
    sampleRate = 44100;
    state: AudioContextState = 'running';
    destination = {};

    resume = vi.fn().mockResolvedValue(undefined);

    createOscillator() {
      const rec = { startTimes: [] as number[] };
      createdOscillators.push(rec);
      return {
        type: 'sine',
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: vi.fn((t = 0) => rec.startTimes.push(t)),
        stop: vi.fn(),
      };
    }

    createGain() {
      return {
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
    }

    createBiquadFilter() {
      return {
        type: 'bandpass',
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        Q: { value: 1 },
        connect: vi.fn(),
      };
    }

    createBuffer(_channels: number, length: number, sampleRate: number) {
      return {
        sampleRate,
        getChannelData: () => new Float32Array(length),
      };
    }

    createBufferSource() {
      const rec = { startTimes: [] as number[] };
      createdSources.push(rec);
      return {
        buffer: null,
        connect: vi.fn(),
        start: vi.fn((t = 0) => rec.startTimes.push(t)),
        stop: vi.fn(),
      };
    }
  }

  return { MockAudioContext, createdOscillators, createdSources };
}

describe('soundEngine', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    _resetAudioForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalWindow !== undefined) {
      vi.stubGlobal('window', originalWindow);
    }
  });

  it('gracefully no-ops when AudioContext is unavailable', () => {
    vi.stubGlobal('window', {});
    expect(() => {
      playDealerKnock();
      playDeal();
      playCardFlip();
      playRiverSettle();
    }).not.toThrow();
  });

  it('synthesizes double-knock, deal, flip, and river settle when AudioContext is present', () => {
    const { MockAudioContext, createdOscillators, createdSources } = createMockAudioContext();
    vi.stubGlobal('window', { AudioContext: MockAudioContext });

    playDealerKnock();
    // Two knocks spaced ~135ms apart
    expect(createdOscillators).toHaveLength(2);
    expect(createdOscillators[1].startTimes[0] - createdOscillators[0].startTimes[0]).toBeCloseTo(0.135, 3);
    expect(createdSources).toHaveLength(2);

    playDeal();
    playCardFlip();
    playRiverSettle();
    expect(createdSources.length).toBeGreaterThanOrEqual(5);
    expect(createdOscillators.length).toBeGreaterThanOrEqual(3);
  });

  it('respects mute toggle via setSoundEnabled(false)', () => {
    const { MockAudioContext, createdOscillators, createdSources } = createMockAudioContext();
    vi.stubGlobal('window', { AudioContext: MockAudioContext });

    setSoundEnabled(false);
    playDealerKnock();
    playDeal();
    playCardFlip();
    playRiverSettle();

    expect(createdOscillators).toHaveLength(0);
    expect(createdSources).toHaveLength(0);
  });

  it('synthesizes damped stamp thud for playElimination when unmuted and safely no-ops when muted or unsupported', () => {
    vi.stubGlobal('window', {});
    expect(() => playElimination()).not.toThrow();

    const { MockAudioContext, createdOscillators, createdSources } = createMockAudioContext();
    vi.stubGlobal('window', { AudioContext: MockAudioContext });

    playElimination();
    expect(createdOscillators).toHaveLength(1);
    expect(createdSources).toHaveLength(1);

    setSoundEnabled(false);
    playElimination();
    expect(createdOscillators).toHaveLength(1);
    expect(createdSources).toHaveLength(1);
  });

  it('synthesizes cascading chip clinks for playPotAward when unmuted and safely no-ops when muted or unsupported', () => {
    vi.stubGlobal('window', {});
    expect(() => playPotAward()).not.toThrow();

    const { MockAudioContext, createdOscillators } = createMockAudioContext();
    vi.stubGlobal('window', { AudioContext: MockAudioContext });

    playPotAward();
    expect(createdOscillators).toHaveLength(8);
    expect(createdOscillators[2].startTimes[0]).toBeGreaterThan(createdOscillators[0].startTimes[0]);

    setSoundEnabled(false);
    playPotAward();
    expect(createdOscillators).toHaveLength(8);
  });
});
