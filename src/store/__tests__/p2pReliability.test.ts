import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../../engine'; // CHANGED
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

  it('classifies blocked signaling relays (0 open WebSockets) as relay_unreachable and clears active room', () => {
    const harness = createHarness();
    useTableStore.getState().joinGuestRoom('B2K3', {
      roomFactory: harness.factory,
      relaySocketsGetter: () => ({}),
      joinTimeoutMs: 3_000,
    });

    vi.advanceTimersByTime(3_000);

    expect(harness.leaveMock).toHaveBeenCalledTimes(1);
    expect(useTableStore.getState().mode).toBe('lobby');
    expect(useTableStore.getState().roomCode).toBeNull();
    expect(useTableStore.getState().lastJoinRoomCode).toBe('B2K3');
    expect(useTableStore.getState().connectionPhase).toBe('error');
    expect(useTableStore.getState().connectionError?.code).toBe('relay_unreachable');
  });

  it('keeps the initial snapshot deadline running after QUEUED_FOR_NEXT_HAND until a real snapshot arrives', () => {
    const harness = createHarness();
    useTableStore.getState().joinGuestRoom('Q2U3', {
      roomFactory: harness.factory,
      joinTimeoutMs: 4_000,
      joinRetryIntervalMs: 1_500,
    });

    harness.emitJoin('host-peer');
    harness.emitMsg(
      {
        type: 'ROOM_NOTICE',
        level: 'info',
        code: 'QUEUED_FOR_NEXT_HAND',
        message: '牌局进行中，本手结束后将自动入座',
        timestamp: Date.now(),
      },
      'host-peer'
    );

    expect(useTableStore.getState().connectionPhase).toBe('waiting_for_host');
    expect(useTableStore.getState().gameState).toBeNull();

    // Deadline must NOT have been cancelled by the queue notice
    vi.advanceTimersByTime(4_000);
    expect(harness.leaveMock).toHaveBeenCalledTimes(1);
    expect(useTableStore.getState().connectionPhase).toBe('error');
    expect(useTableStore.getState().connectionError?.code).toBe('handshake_timeout');
    expect(useTableStore.getState().mode).toBe('lobby');
    expect(useTableStore.getState().roomCode).toBeNull();
  });

  it('awaits pending room.leave() before creating a new room on immediate same-code retry', async () => {
    let resolveFirstLeave!: () => void;
    const firstLeavePromise = new Promise<void>((res) => {
      resolveFirstLeave = res;
    });

    let callIndex = 0;
    const roomEvents: Array<{ emitMsg: (data: unknown, peerId: string) => void }> = [];
    const factory = vi.fn<TrysteroRoomFactory>(() => {
      const idx = callIndex++;
      let onMsg: ((data: unknown, peerId: string) => void) | null = null;
      roomEvents.push({ emitMsg: (data, peerId) => onMsg?.(data, peerId) });
      return {
        makeAction: () => [
          vi.fn(),
          (receiver) => {
            onMsg = receiver as (data: unknown, peerId: string) => void;
          },
        ],
        onPeerJoin: () => {},
        onPeerLeave: () => {},
        leave: () => (idx === 0 ? firstLeavePromise : Promise.resolve()),
      };
    });

    useTableStore.getState().joinGuestRoom('R3T4', {
      roomFactory: factory,
      joinTimeoutMs: 10_000,
    });
    expect(factory).toHaveBeenCalledTimes(1);

    // Immediately retry same room code while first leave is still pending
    useTableStore.getState().joinGuestRoom('R3T4', {
      roomFactory: factory,
      joinTimeoutMs: 10_000,
    });
    // Must NOT call factory synchronously before first leave resolves
    expect(factory).toHaveBeenCalledTimes(1);

    // Stale message on departing room must be ignored
    roomEvents[0].emitMsg(makeSnapshot('guest-p1', 99), 'old-host');
    expect(useTableStore.getState().gameState).toBeNull();

    resolveFirstLeave();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(factory).toHaveBeenCalledTimes(2);
    expect(useTableStore.getState().mode).toBe('guest');
    expect(useTableStore.getState().roomCode).toBe('R3T4');
  });

  it('supports retryJoin after synchronous host room creation failure', () => {
    let attempts = 0;
    const origJoinRoom = createHarness().factory;
    useTableStore.setState({ localPlayerId: 'host-retry' });

    const failingFactory = vi.fn<TrysteroRoomFactory>(() => {
      attempts++;
      throw new Error('relay down');
    });

    useTableStore.getState().createHostRoom({
      roomCode: 'H8R9',
      roomFactory: failingFactory,
    });

    expect(useTableStore.getState().mode).toBe('lobby');
    expect(useTableStore.getState().lastJoinRoomCode).toBe('H8R9');
    expect(useTableStore.getState().lastConnectionAttempt).toBe('host');
    expect(useTableStore.getState().connectionError?.code).toBe('relay_unreachable');
    expect(attempts).toBe(1);

    // retryJoin attempts host room creation again (never silently inert)
    const beforeState = useTableStore.getState();
    expect(beforeState.lastJoinRoomCode).toBe('H8R9');
    expect(beforeState.lastConnectionAttempt).toBe('host');
    expect(origJoinRoom).not.toHaveBeenCalled();

    // Verify retryJoin routes back to createHostRoom with same code
    const createSpy = vi.spyOn(useTableStore.getState(), 'createHostRoom');
    useTableStore.getState().retryJoin();
    expect(createSpy).toHaveBeenCalledWith({ roomCode: 'H8R9' });
    createSpy.mockRestore();
  });

  it('clears snapshot dedupe cache and suppresses unhandled rejection when sendToPeer fails', async () => {
    let failNextSend = true;
    const hooks: {
      onJoin: ((peerId: string) => void) | null;
      onMsg: ((data: unknown, peerId: string) => void) | null;
    } = { onJoin: null, onMsg: null };
    const sendMock = vi.fn((): Promise<void[]> => {
      if (failNextSend) {
        return Promise.reject(new Error('datachannel closed'));
      }
      return Promise.resolve([]);
    });

    const factory = vi.fn<TrysteroRoomFactory>(() => ({
      makeAction: () => [
        sendMock,
        (receiver) => {
          hooks.onMsg = receiver as (data: unknown, peerId: string) => void;
        },
      ],
      onPeerJoin: (cb) => {
        hooks.onJoin = cb;
      },
      onPeerLeave: () => {},
      leave: () => {},
    }));

    useTableStore.setState({ localPlayerId: 'host-dedupe' });
    useTableStore.getState().createHostRoom({
      roomCode: 'S5F6',
      roomFactory: factory,
      botDelayMs: 10,
    });

    hooks.onJoin?.('peer-1');
    hooks.onMsg?.(
      {
        type: 'JOIN_REQUEST',
        playerId: 'guest-1',
        playerName: 'Guest1',
      },
      'peer-1'
    );

    expect(sendMock).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    await Promise.resolve();

    // Next send succeeds because failed send evicted the cached payload
    failNextSend = false;
    useTableStore.getState().startNextHand();
    expect(sendMock).toHaveBeenCalledTimes(2);
  });

  // CHANGED: A failed resync must allow the next identical broadcast snapshot.
  it('retries an identical snapshot after a seated guest resync send rejects', async () => {
    vi.useRealTimers();
    const harness = createHarness();
    useTableStore.setState({ localPlayerId: 'host-resync' });
    const { createHostRoom, startNextHand } = useTableStore.getState();
    createHostRoom({ roomCode: 'S5F6', roomFactory: harness.factory });
    const joinRequest: ProtocolMessage = {
      type: 'JOIN_REQUEST',
      playerId: 'guest-resync',
      playerName: 'Guest',
    };
    harness.emitJoin('peer-1');
    harness.emitMsg(joinRequest, 'peer-1');
    expect(harness.sendMock).toHaveBeenCalledTimes(1);

    // Run the normal host sync without changing the snapshot payload.
    const startHand = vi.spyOn(engine, 'startHand').mockImplementation((state) => state);
    const onUnhandledRejection = vi.fn();
    process.on('unhandledRejection', onUnhandledRejection);
    try {
      startNextHand();
      expect(harness.sendMock).toHaveBeenCalledTimes(1);

      harness.sendMock.mockRejectedValueOnce(new Error('resync datachannel closed'));
      harness.emitMsg(joinRequest, 'peer-1');
      expect(harness.sendMock).toHaveBeenCalledTimes(2);
      const [failedSnapshot] = harness.sendMock.mock.calls[1];

      await new Promise<void>((resolve) => setImmediate(resolve));
      expect.soft(onUnhandledRejection).not.toHaveBeenCalled();

      startNextHand();
      expect(harness.sendMock).toHaveBeenCalledTimes(3);
      expect(harness.sendMock).toHaveBeenLastCalledWith({
        ...failedSnapshot,
        sentAt: expect.any(Number),
        sequence: failedSnapshot.sequence + 1,
      }, 'peer-1');
    } finally {
      process.off('unhandledRejection', onUnhandledRejection);
      startHand.mockRestore();
    }
  });

  // CHANGED: Cover rejected broadcasts from both host emotes and peer forwarding.
  it('handles rejected TABLE_EMOTE broadcasts from the host and a seated peer', async () => {
    vi.useRealTimers();
    const harness = createHarness();
    useTableStore.setState({ localPlayerId: 'host-emote' });
    const { createHostRoom, sendEmote } = useTableStore.getState();
    createHostRoom({ roomCode: 'S5F6', roomFactory: harness.factory });
    harness.emitJoin('peer-1');
    harness.emitMsg({ type: 'JOIN_REQUEST', playerId: 'guest-emote', playerName: 'Guest' }, 'peer-1');
    harness.sendMock.mockClear();
    harness.sendMock
      .mockRejectedValueOnce(new Error('host emote broadcast failed'))
      .mockRejectedValueOnce(new Error('peer emote forwarding failed'));

    const onUnhandledRejection = vi.fn();
    process.on('unhandledRejection', onUnhandledRejection);
    try {
      sendEmote('fire');
      harness.emitMsg({
        type: 'TABLE_EMOTE', playerId: 'guest-emote', emoteId: 'clap', timestamp: Date.now(),
      }, 'peer-1');

      expect(harness.sendMock).toHaveBeenCalledTimes(2);
      expect(harness.sendMock).toHaveBeenNthCalledWith(1, expect.objectContaining({
        type: 'TABLE_EMOTE', playerId: 'host-emote', emoteId: 'fire',
      }));
      expect(harness.sendMock).toHaveBeenNthCalledWith(2, expect.objectContaining({
        type: 'TABLE_EMOTE', playerId: 'guest-emote', emoteId: 'clap',
      }));
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(onUnhandledRejection).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', onUnhandledRejection);
    }
  });
});
