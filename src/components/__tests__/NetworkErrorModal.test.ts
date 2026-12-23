import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { buildNetworkError, type NetworkErrorCode } from '../../network';
import { NetworkErrorModal } from '../NetworkErrorModal';

describe('NetworkErrorModal', () => {
  const codes: NetworkErrorCode[] = [
    'relay_unreachable',
    'join_timeout',
    'handshake_timeout',
    'ice_failed',
    'host_disconnected',
  ];

  it.each(codes)('renders cleanly for %s with room code, Retry, and Back to Lobby', (code) => {
    const error = buildNetworkError(code, 'K9M2');
    const html = renderToStaticMarkup(
      React.createElement(NetworkErrorModal, {
        error,
        onRetry: vi.fn(),
        onBackToLobby: vi.fn(),
      })
    );

    expect(html).toContain('data-testid="network-error-modal"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('max-w-[336px]');
    expect(html).toContain(error.title);
    expect(html).toContain('K9M2');
    expect(html).toContain('重试');
    expect(html).toContain('返回大厅');
  });

  it('hides Retry button when error is not retryable', () => {
    const error = buildNetworkError('relay_unreachable');
    const html = renderToStaticMarkup(
      React.createElement(NetworkErrorModal, {
        error,
        onRetry: vi.fn(),
        onBackToLobby: vi.fn(),
      })
    );

    expect(html).not.toContain('<span>重试</span>');
    expect(html).toContain('<span>返回大厅</span>');
  });
});
