import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, setLocale } from '../../i18n';
import { Lobby } from '../Lobby';

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');

afterEach(() => {
  setLocale(DEFAULT_LOCALE, { persist: false });
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'window');
  }
});

describe('Lobby standalone popup window button', () => {
  it('renders the pop-out button in the default side panel view (zh-CN and en)', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { location: { search: '' } },
      configurable: true,
      writable: true,
    });

    setLocale('zh-CN', { persist: false });
    const zhHtml = renderToStaticMarkup(React.createElement(Lobby));
    expect(zhHtml).toContain('data-testid="popup-window-button"');
    expect(zhHtml).toContain('弹出独立窗口');
    expect(zhHtml).not.toContain('data-testid="dock-back-button"');

    setLocale('en', { persist: false });
    const enHtml = renderToStaticMarkup(React.createElement(Lobby));
    expect(enHtml).toContain('data-testid="popup-window-button"');
    expect(enHtml).toContain('Pop Out Window');
    expect(enHtml).not.toContain('data-testid="dock-back-button"');
  });

  it('renders the dock-back button when running in ?window=popup (zh-CN and en)', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { location: { search: '?window=popup&sourceWindowId=42' } },
      configurable: true,
      writable: true,
    });

    setLocale('zh-CN', { persist: false });
    const zhHtml = renderToStaticMarkup(React.createElement(Lobby));
    expect(zhHtml).toContain('data-testid="dock-back-button"');
    expect(zhHtml).toContain('回到侧边栏');
    expect(zhHtml).not.toContain('data-testid="popup-window-button"');
    expect(zhHtml).not.toContain('弹出独立窗口');

    setLocale('en', { persist: false });
    const enHtml = renderToStaticMarkup(React.createElement(Lobby));
    expect(enHtml).toContain('data-testid="dock-back-button"');
    expect(enHtml).toContain('Dock to Side Panel');
    expect(enHtml).not.toContain('data-testid="popup-window-button"');
    expect(enHtml).not.toContain('Pop Out Window');
  });
});
