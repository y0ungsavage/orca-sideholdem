import { describe, expect, it, vi } from 'vitest';
import {
  ROOM_CODE_ALPHABET,
  ROOM_NAMESPACE_PREFIX,
  createP2PRoomSession,
  generateRoomCode,
  isValidRoomCode,
  type ProtocolMessage,
  type TrysteroRoomFactory,
} from '../index';

function createMockRoomHarness() {
  let joinCb: ((peerId: string) => void) | null = null;
  let leaveCb: ((peerId: string) => void) | null = null;
  let msgCb: ((data: unknown, peerId: string) => void) | null = null;

  const sendMock = vi.fn();
  const leaveMock = vi.fn();

  const factory = vi.fn<TrysteroRoomFactory>(() => ({
    makeAction: () => [
      sendMock,
      (receiver) => {
        msgCb = receiver as (data: unknown, peerId: string) => void;
      },
    ],
    onPeerJoin: (cb) => {
      joinCb = cb;
    },
    onPeerLeave: (cb) => {
      leaveCb = cb;
    },
    leave: leaveMock,
  }));

  return {
    factory,
    sendMock,
    leaveMock,
    emitJoin: (peerId: string) => joinCb?.(peerId),
    emitLeave: (peerId: string) => leaveCb?.(peerId),
    emitMessage: (data: unknown, peerId: string) => msgCb?.(data, peerId),
  };
}

describe('p2p networking', () => {
  it('generates 4-char uppercase codes excluding 0, O, 1, I', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(4);
      expect(isValidRoomCode(code)).toBe(true);
      expect(code).not.toMatch(/[0O1I]/);
      for (const ch of code) {
        expect(ROOM_CODE_ALPHABET).toContain(ch);
      }
    }
    expect(isValidRoomCode('AB0C')).toBe(false);
    expect(isValidRoomCode('ABOC')).toBe(false);
    expect(isValidRoomCode('AB1C')).toBe(false);
    expect(isValidRoomCode('ABIC')).toBe(false);
    expect(isValidRoomCode('abc')).toBe(false);
    expect(isValidRoomCode('k9m2')).toBe(true);
  });

  it('creates a room session using normalized namespace and routes peer/message events', async () => {
    const harness = createMockRoomHarness();
    const session = createP2PRoomSession({
      roomCode: ' k9m2 ',
      roomFactory: harness.factory,
      selfId: 'self-1',
    });

    expect(session.roomCode).toBe('K9M2');
    expect(session.namespace).toBe(`${ROOM_NAMESPACE_PREFIX}K9M2`);
    expect(session.getState()).toBe('connected');
    expect(harness.factory).toHaveBeenCalledWith(
      expect.objectContaining({ appId: 'side-holdem-p2p-v1' }),
      `${ROOM_NAMESPACE_PREFIX}K9M2`
    );

    const joined: string[] = [];
    const left: string[] = [];
    const received: Array<{ msg: ProtocolMessage; peerId: string }> = [];

    session.onPeerJoin((id) => joined.push(id));
    session.onPeerLeave((id) => left.push(id));
    session.onMessage((msg, peerId) => received.push({ msg, peerId }));

    harness.emitJoin('peer-a');
    expect(joined).toEqual(['peer-a']);
    expect(session.getPeers()).toEqual(['peer-a']);

    // Invalid payloads are ignored
    harness.emitMessage({ invalid: true }, 'peer-a');
    harness.emitMessage('not-an-object', 'peer-a');
    expect(received).toHaveLength(0);

    // Valid protocol message is delivered
    const joinReq: ProtocolMessage = {
      type: 'JOIN_REQUEST',
      playerId: 'p-2',
      playerName: 'Bob',
    };
    harness.emitMessage(joinReq, 'peer-a');
    expect(received).toEqual([{ msg: joinReq, peerId: 'peer-a' }]);

    await session.sendToPeer('peer-a', { type: 'START_HAND', requestedBy: 'self-1' });
    expect(harness.sendMock).toHaveBeenCalledWith(
      { type: 'START_HAND', requestedBy: 'self-1' },
      'peer-a'
    );

    await session.broadcast({
      type: 'ROOM_NOTICE',
      level: 'info',
      code: 'TEST',
      message: 'hello',
      timestamp: 123,
    });
    expect(harness.sendMock).toHaveBeenLastCalledWith({
      type: 'ROOM_NOTICE',
      level: 'info',
      code: 'TEST',
      message: 'hello',
      timestamp: 123,
    });

    harness.emitLeave('peer-a');
    expect(left).toEqual(['peer-a']);
    expect(session.getPeers()).toEqual([]);

    await session.leave();
    expect(session.getState()).toBe('disconnected');
    expect(harness.leaveMock).toHaveBeenCalledTimes(1);
  });
});
