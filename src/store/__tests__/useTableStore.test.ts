import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProtocolMessage, TrysteroRoomFactory } from '../../network';
import { useTableStore } from '../useTableStore';

interface SimulatedPeerNode {
  peerId: string;
  onJoin?: (peerId: string) => void;
  onLeave?: (peerId: string) => void;
  onMsg?: (data: unknown, peerId: string) => void;
}

function createSimulatedNetwork() {
  const nodes = new Map<string, SimulatedPeerNode>();

  const makeFactory = (selfPeerId: string): TrysteroRoomFactory => {
    const node: SimulatedPeerNode = { peerId: selfPeerId };
    nodes.set(selfPeerId, node);

    return () => ({
      makeAction: () => [
        (data: unknown, targetPeers?: string | string[] | null) => {
          const targets =
            typeof targetPeers === 'string'
              ? [targetPeers]
              : Array.isArray(targetPeers)
                ? targetPeers
                : Array.from(nodes.keys()).filter((id) => id !== selfPeerId);

          for (const targetId of targets) {
            const target = nodes.get(targetId);
            target?.onMsg?.(data, selfPeerId);
          }
        },
        (receiver) => {
          node.onMsg = receiver as (data: unknown, peerId: string) => void;
        },
      ],
      onPeerJoin: (cb) => {
        node.onJoin = cb;
      },
      onPeerLeave: (cb) => {
        node.onLeave = cb;
      },
      leave: () => {
        nodes.delete(selfPeerId);
      },
    });
  };

  const connectPeers = (peerA: string, peerB: string) => {
    nodes.get(peerA)?.onJoin?.(peerB);
    nodes.get(peerB)?.onJoin?.(peerA);
  };

  const disconnectPeer = (leavingPeer: string, fromPeer: string) => {
    nodes.get(fromPeer)?.onLeave?.(leavingPeer);
  };

  return { makeFactory, connectPeers, disconnectPeer };
}

describe('useTableStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useTableStore.getState().leaveTable();
    useTableStore.setState({
      localPlayerId: 'local-host',
      settings: {
        nickname: '测试玩家',
        maxPlayers: 5,
        presetId: '10-20',
        fillBotsInHost: false,
      },
    });
  });

  afterEach(() => {
    useTableStore.getState().leaveTable();
    vi.useRealTimers();
  });

  it('runs a solo hand through bot turns to showdown and cleans up timers on leave', () => {
    useTableStore.getState().startSoloGame({ botDelayMs: 10 });

    let state = useTableStore.getState().gameState;
    expect(state).not.toBeNull();
    expect(state?.handNumber).toBe(1);
    expect(state?.phase).toBe('preflop');
    expect(state?.players).toHaveLength(5);

    // Advance bot turns until it is either human's turn or showdown
    for (let step = 0; step < 30; step++) {
      state = useTableStore.getState().gameState!;
      if (state.phase === 'showdown') break;

      if (state.activePlayerId === 'local-host') {
        const legal = useTableStore.getState().getMyLegalActions();
        expect(legal).not.toBeNull();
        useTableStore.getState().performAction({ type: 'fold' });
      }
      vi.advanceTimersByTime(20);
    }

    state = useTableStore.getState().gameState!;
    expect(state.phase).toBe('showdown');
    expect(state.showdownResult).not.toBeNull();

    // Start next hand
    useTableStore.getState().startNextHand();
    expect(useTableStore.getState().gameState?.handNumber).toBe(2);

    useTableStore.getState().leaveTable();
    expect(useTableStore.getState().mode).toBe('lobby');
    expect(useTableStore.getState().gameState).toBeNull();
  });

  it('handles P2P Host/Guest flow with redacted snapshots, action validation, and disconnect', () => {
    const net = createSimulatedNetwork();
    const sentToGuest: ProtocolMessage[] = [];

    // 1. Host creates room
    useTableStore.getState().createHostRoom({
      roomCode: 'K9M2',
      roomFactory: net.makeFactory('host-peer'),
      botDelayMs: 10,
    });

    expect(useTableStore.getState().mode).toBe('host');
    expect(useTableStore.getState().roomCode).toBe('K9M2');

    // 2. Register a simulated Guest peer factory that captures Host -> Guest messages
    const guestFactory = net.makeFactory('guest-peer');
    const guestRoom = guestFactory({ appId: 'test' }, 'side-holdem-v1-K9M2');
    const [, guestReceive] = guestRoom.makeAction<ProtocolMessage>('sh-msg-v1');
    guestReceive((msg) => {
      sentToGuest.push(msg);
    });

    // Connect Host and Guest
    net.connectPeers('host-peer', 'guest-peer');

    // Guest sends JOIN_REQUEST
    const [guestSend] = guestRoom.makeAction<ProtocolMessage>('sh-msg-v1');
    guestSend(
      {
        type: 'JOIN_REQUEST',
        playerId: 'guest-p1',
        playerName: '好友B',
      },
      'host-peer'
    );

    // Host should have seated guest-p1 and sent a redacted STATE_SNAPSHOT
    const hostState = useTableStore.getState().gameState!;
    expect(hostState.players.map((p) => p.id)).toEqual(['local-host', 'guest-p1']);
    expect(sentToGuest.some((m) => m.type === 'STATE_SNAPSHOT')).toBe(true);

    // 3. Host starts hand
    useTableStore.getState().startNextHand();

    const lastSnapshotMsg = [...sentToGuest]
      .reverse()
      .find((m) => m.type === 'STATE_SNAPSHOT');
    expect(lastSnapshotMsg).toBeDefined();
    if (lastSnapshotMsg?.type === 'STATE_SNAPSHOT') {
      const hostPlayerInGuestView = lastSnapshotMsg.state.players.find(
        (p) => p.id === 'local-host'
      );
      const guestPlayerInGuestView = lastSnapshotMsg.state.players.find(
        (p) => p.id === 'guest-p1'
      );
      // Anti-peek: Guest MUST NOT see Host's hole cards, MUST see own hole cards
      expect(hostPlayerInGuestView?.holeCards).toBeNull();
      expect(hostPlayerInGuestView?.holeCardCount).toBe(2);
      expect(guestPlayerInGuestView?.holeCards).toHaveLength(2);
      expect('deck' in lastSnapshotMsg.state).toBe(false);
    }

    // 4. Stale handNumber from Guest is rejected with ROOM_NOTICE
    guestSend(
      {
        type: 'PLAYER_ACTION',
        playerId: 'guest-p1',
        handNumber: 999,
        action: { type: 'fold' },
      },
      'host-peer'
    );
    expect(sentToGuest.some((m) => m.type === 'ROOM_NOTICE' && m.code === 'STALE_HAND')).toBe(
      true
    );

    // 5. Guest disconnects mid-hand -> Host handles without deadlock
    net.disconnectPeer('guest-peer', 'host-peer');
    vi.advanceTimersByTime(50);

    const afterDisconnect = useTableStore.getState().gameState!;
    expect(afterDisconnect).not.toBeNull();
  });

  it('notifies Guest when Host disconnects', () => {
    const net = createSimulatedNetwork();
    const hostFactory = net.makeFactory('host-peer');
    const hostRoom = hostFactory({ appId: 'test' }, 'side-holdem-v1-W3X4');
    const [hostSend] = hostRoom.makeAction<ProtocolMessage>('sh-msg-v1');

    useTableStore.getState().joinGuestRoom('W3X4', {
      roomFactory: net.makeFactory('guest-peer'),
    });

    net.connectPeers('host-peer', 'guest-peer');

    // Host sends a snapshot so Guest records hostPeerId
    hostSend(
      {
        type: 'ROOM_NOTICE',
        level: 'info',
        code: 'WELCOME',
        message: '已连接',
        timestamp: Date.now(),
      },
      'guest-peer'
    );

    // Simulate snapshot from host
    hostSend(
      {
        type: 'STATE_SNAPSHOT',
        viewerPlayerId: 'local-host',
        sentAt: Date.now(),
        state: {
          handNumber: 0,
          phase: 'waiting',
          config: {
            maxPlayers: 5,
            smallBlind: 10,
            bigBlind: 20,
            startingStack: 1000,
            rebuyAmount: 1000,
          },
          players: [],
          dealerSeatIndex: 0,
          smallBlindSeatIndex: null,
          bigBlindSeatIndex: null,
          activePlayerId: null,
          communityCards: [],
          pots: [],
          currentHighestBet: 0,
          minRaiseIncrement: 20,
          lastAggressorId: null,
          lastAction: null,
          showdownResult: null,
        },
      },
      'guest-peer'
    );

    expect(useTableStore.getState().hostOffline).toBe(false);

    // Host disconnects
    net.disconnectPeer('host-peer', 'guest-peer');
    expect(useTableStore.getState().hostOffline).toBe(true);
    expect(
      useTableStore.getState().notices.some((n) => n.message.includes('房主已离线'))
    ).toBe(true);
  });
});
