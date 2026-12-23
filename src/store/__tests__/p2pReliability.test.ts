import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTable } from '../../engine';
import { sanitizeStateForPlayer, type ProtocolMessage, type TrysteroRoomFactory } from '../../network';
import { GUEST_JOIN_RETRY_INTERVAL_MS, useTableStore } from '../useTableStore';

interface MockPeerHarness {
  factory: TrysteroRoomFactory;
  sendMock: ReturnType<typeof vi.fn>;
  leaveMock: ReturnType<typeof vi.fn>;
  emitJoin: (peerId: string) => void;
  emitLeave: (peerId: string) => void;
  emitMsg: (data: unknown, peerId: string) => void;
}

function createHarness(): MockPeerHarness {
  let onJoin: ((peerId: string) => void) | null = null;
  let onLeave: ((peerId: string) => void) | null = null;
  let onMsg: ((data: unknown, peerId: string) => void) | null = null;
  const sendMock = vi.fn();
  const leaveMock = vi.fn();

  const factory = vi.fn<TrysteroRoomFactory>(() => ({
    makeAction: () => [
      sendMock,
      (receiver) => {
        onMsg = receiver as (data: unknown, peerId: string) => void;
      },
    ],
    onPeerJoin: (cb) => {
      onJoin = cb;
    },
    onPeerLeave: (cb) => {
      onLeave = cb;
    },
    leave: leaveMock,
  }));

  return {
    factory,
    sendMock,
    leaveMock,
    emitJoin: (peerId) => onJoin?.(peerId),
    emitLeave: (peerId) => onLeave?.(peerId),
    emitMsg: (data, peerId) => onMsg?.(data, peerId),
  };
}

function makeSnapshot(viewerPlayerId: string, handNumber = 0, stack = 5000): ProtocolMessage {
  const table = createTable({
    players: [{ id: viewerPlayerId, name: 'Guest', seatIndex: 0 }],
  });
  const state = sanitizeStateForPlayer(table, viewerPlayerId);
  return {
    type: 'STATE_SNAPSHOT',
    viewerPlayerId,
    sentAt: Date.now(),
    sequence: 1,
    state: {
      ...state,
      handNumber,
      players: state.players.map((p) => ({ ...p, stack })),
    },
  };
}

describe('P2P reliability, retries, timeout teardown, and deduplication', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useTableStore.getState().leaveTable();
    useTableStore.setState({
      localPlayerId: 'guest-p1',
      settings: {
        nickname: '访客测试',
        variant: 'standard',
        mode: 'cash',
        maxPlayers: 5,
        presetId: '10-20',
        stackDepthBB: 250,
        squidGameEnabled: false,
        fillBotsInHost: false,
        runItTwiceEnabled: false,
        soundEnabled: true,
      },
    });
  });

  afterEach(() => {
    useTableStore.getState().leaveTable();
    vi.useRealTimers();
  });

  it('retries JOIN_REQUEST on peer join and interval until first valid snapshot arrives', () => {
    const harness = createHarness();
    useTableStore.getState().joinGuestRoom('R2T3', {
      roomFactory: harness.factory,
      joinTimeoutMs: 15_000,
      joinRetryIntervalMs: GUEST_JOIN_RETRY_INTERVAL_MS,
    });

    expect(useTableStore.getState().connectionPhase).toBe('connecting_relay');

    // Peer joins -> immediately transitions to waiting_for_host and sends JOIN_REQUEST
    harness.emitJoin('host-peer');
    expect(useTableStore.getState().connectionPhase).toBe('waiting_for_host');
    expect(harness.sendMock).toHaveBeenCalledTimes(1);
    expect(harness.sendMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'JOIN_REQUEST', playerId: 'guest-p1' }),
      'host-peer'
    );

    // Retry fires twice before snapshot arrives
    vi.advanceTimersByTime(GUEST_JOIN_RETRY_INTERVAL_MS * 2);
    expect(harness.sendMock).toHaveBeenCalledTimes(3);

    // Valid snapshot arrives -> transitions to connected and stops retrying
    harness.emitMsg(makeSnapshot('guest-p1', 0), 'host-peer');
    expect(useTableStore.getState().connectionPhase).toBe('connected');
    expect(useTableStore.getState().connectionError).toBeNull();

    vi.advanceTimersByTime(GUEST_JOIN_RETRY_INTERVAL_MS * 4);
    expect(harness.sendMock).toHaveBeenCalledTimes(3);
  });

  it('tears down zombie room and surfaces join_timeout error when no host peer is found', () => {
    const harness = createHarness();
    useTableStore.getState().joinGuestRoom('N0H2'.replace('0', '2'), {
      roomFactory: harness.factory,
      joinTimeoutMs: 5_000,
      joinRetryIntervalMs: 1_000,
    });

    vi.advanceTimersByTime(5_000);

    expect(harness.leaveMock).toHaveBeenCalledTimes(1);
    expect(useTableStore.getState().connectionPhase).toBe('error');
    expect(useTableStore.getState().connectionError?.code).toBe('join_timeout');
    expect(useTableStore.getState().connectionError?.canRetry).toBe(true);
    expect(useTableStore.getState().lastJoinRoomCode).toBe('N2H2');

    // No zombie sends after timeout
    vi.advanceTimersByTime(5_000);
    expect(harness.sendMock).not.toHaveBeenCalled();
  });

  it('tears down zombie room and surfaces handshake_timeout with VPN/NAT guidance when peer connected without snapshot', () => {
    const harness = createHarness();
    useTableStore.getState().joinGuestRoom('V7P8', {
      roomFactory: harness.factory,
      joinTimeoutMs: 4_000,
      joinRetryIntervalMs: 1_500,
    });

    harness.emitJoin('host-peer');
    expect(harness.sendMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(4_000);

    expect(harness.leaveMock).toHaveBeenCalledTimes(1);
    expect(useTableStore.getState().connectionPhase).toBe('error');
    const error = useTableStore.getState().connectionError;
    expect(error?.code).toBe('handshake_timeout');
    expect(error?.message).toContain('VPN');
    expect(error?.message).toContain('UDP');

    const countAtTimeout = harness.sendMock.mock.calls.length;
    vi.advanceTimersByTime(6_000);
    expect(harness.sendMock).toHaveBeenCalledTimes(countAtTimeout);
  });

  it('surfaces host_disconnected error cleanly on mid-game host disconnect', () => {
    const harness = createHarness();
    useTableStore.getState().joinGuestRoom('H4D5', {
      roomFactory: harness.factory,
    });

    harness.emitJoin('host-peer');
    harness.emitMsg(makeSnapshot('guest-p1', 1), 'host-peer');
    expect(useTableStore.getState().connectionPhase).toBe('connected');

    harness.emitLeave('host-peer');
    expect(useTableStore.getState().hostOffline).toBe(true);
    expect(useTableStore.getState().connectionPhase).toBe('disconnected');
    expect(useTableStore.getState().connectionError?.code).toBe('host_disconnected');
  });

  it('deduplicates identical per-peer STATE_SNAPSHOT payloads on host broadcasts', () => {
    const harness = createHarness();
    useTableStore.setState({ localPlayerId: 'host-p1' });
    useTableStore.getState().createHostRoom({
      roomCode: 'D3D9',
      roomFactory: harness.factory,
      botDelayMs: 10,
    });

    harness.emitJoin('peer-guest');
    harness.emitMsg(
      {
        type: 'JOIN_REQUEST',
        playerId: 'guest-p2',
        playerName: 'Guest2',
      },
      'peer-guest'
    );

    const snapshotCallsAfterJoin = harness.sendMock.mock.calls.filter(
      ([msg]) => (msg as ProtocolMessage).type === 'STATE_SNAPSHOT'
    ).length;
    expect(snapshotCallsAfterJoin).toBe(1);

    // Calling requestRebuy at full stack throws/no-ops -> no duplicate snapshot
    useTableStore.getState().requestRebuy();
    // Calling requestShowCards when not ended by fold no-ops -> no duplicate snapshot
    useTableStore.getState().requestShowCards();
    // Calling requestRabbitHunt when not ended by fold no-ops -> no duplicate snapshot
    useTableStore.getState().requestRabbitHunt();

    const snapshotCallsAfterNoOps = harness.sendMock.mock.calls.filter(
      ([msg]) => (msg as ProtocolMessage).type === 'STATE_SNAPSHOT'
    ).length;
    expect(snapshotCallsAfterNoOps).toBe(1);

    // Starting a hand actually changes state -> sends a new snapshot
    useTableStore.getState().startNextHand();
    const snapshotCallsAfterStart = harness.sendMock.mock.calls.filter(
      ([msg]) => (msg as ProtocolMessage).type === 'STATE_SNAPSHOT'
    ).length;
    expect(snapshotCallsAfterStart).toBe(2);
  });

  it('handles relay creation failure gracefully by surfacing relay_unreachable error', () => {
    const failingFactory = vi.fn<TrysteroRoomFactory>(() => {
      throw new Error('WebSocket blocked');
    });

    useTableStore.getState().joinGuestRoom('F8L9', {
      roomFactory: failingFactory,
    });

    expect(useTableStore.getState().mode).toBe('lobby');
    expect(useTableStore.getState().connectionPhase).toBe('error');
    const error = useTableStore.getState().connectionError;
    expect(error?.code).toBe('relay_unreachable');
    expect(error?.message).toContain('WebSocket blocked');
    expect(error?.canRetry).toBe(true);
  });
});
