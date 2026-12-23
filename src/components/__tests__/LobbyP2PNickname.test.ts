// CHANGED: Verify the displayed default against the real store action's submitted nickname.
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { setLocale, t } from '../../i18n';
import type { TrysteroRoomFactory } from '../../network';
import { useTableStore } from '../../store/useTableStore';
import { Lobby } from '../Lobby';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return { ...actual, useState: vi.fn(actual.useState) };
});

vi.mock('../../store/useTableStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useTableStore')>();
  const store = actual.useTableStore;
  const select = (selector: (state: ReturnType<typeof store.getState>) => unknown) => selector(store.getState());
  return { ...actual, useTableStore: Object.assign(select, store) };
});

type FormElement = React.ReactElement<{
  children?: React.ReactNode;
  onClick?: () => void;
  onSubmit?: (event: Pick<React.FormEvent, 'preventDefault'>) => void;
}>;

function findElement(node: React.ReactNode, match: (element: FormElement) => boolean): FormElement | undefined {
  if (!React.isValidElement<FormElement['props']>(node)) return undefined;
  if (match(node)) return node;
  for (const child of React.Children.toArray(node.props.children)) {
    const found = findElement(child, match);
    if (found) return found;
  }
}

const { createHostRoom, joinGuestRoom, settings } = useTableStore.getState();

afterEach(() => {
  useTableStore.getState().leaveTable();
  useTableStore.setState({ createHostRoom, joinGuestRoom, settings });
  setLocale('zh-CN', { persist: false });
});

it.each(['create', 'join'] as const)('submits the untouched English %s nickname as Player', (tab) => {
  setLocale('en', { persist: false });
  const code = 'K9M2';
  const send = vi.fn<(message: unknown) => void>();
  let peerJoined = (_peerId: string) => {};
  const roomFactory: TrysteroRoomFactory = () => ({
    makeAction: () => [send, () => {}],
    onPeerJoin: (handler) => { peerJoined = handler; },
    onPeerLeave: () => {},
    leave: () => {},
  });
  useTableStore.setState({
    createHostRoom: () => createHostRoom({ roomCode: code, roomFactory }),
    joinGuestRoom: (roomCode) => joinGuestRoom(roomCode, { roomFactory }),
  });
  vi.mocked(React.useState<string>)
    .mockReturnValueOnce(['p2p', vi.fn()])
    .mockReturnValueOnce([tab, vi.fn()])
    .mockReturnValueOnce([code, vi.fn()]);

  const capture = vi.fn<(tree: React.ReactElement) => void>();
  const html = renderToStaticMarkup(React.createElement(() => {
    const tree = Lobby();
    capture(tree);
    return tree;
  }));
  expect(html).toMatch(new RegExp(`id="p2p-${tab}-nickname"[^>]*value="Player"`));
  const [[tree]] = capture.mock.calls;

  if (tab === 'create') {
    findElement(tree, ({ type, props: { children } }) =>
      type === 'button' && React.isValidElement<{ children: React.ReactNode }>(children) &&
      children.props.children === t('lobby.createRoom'))!.props.onClick!();
    const { gameState, localPlayerId } = useTableStore.getState();
    expect(gameState?.players.find(({ id }) => id === localPlayerId)?.name).toBe('Player');
  } else {
    findElement(tree, ({ type }) => type === 'form')!.props.onSubmit!({ preventDefault: vi.fn() });
    peerJoined('host-peer');
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'JOIN_REQUEST', playerName: 'Player' }), 'host-peer');
  }
});
