import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { Lobby } from '../Lobby';

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');

afterEach(() => {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'window');
  }
});

describe('Lobby standalone popup window button', () => {
  it('renders the pop-out button in the default side panel view', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { location: { search: '' } },
      configurable: true,
      writable: true,
    });

    const html = renderToStaticMarkup(React.createElement(Lobby));

    expect(html).toContain('data-testid="popup-window-button"');
    expect(html).toContain('弹出独立窗口');
  });

  it('hides the pop-out button when already running in ?window=popup', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { location: { search: '?window=popup' } },
      configurable: true,
      writable: true,
    });

    const html = renderToStaticMarkup(React.createElement(Lobby));

    expect(html).not.toContain('data-testid="popup-window-button"');
    expect(html).not.toContain('弹出独立窗口');
  });
});
