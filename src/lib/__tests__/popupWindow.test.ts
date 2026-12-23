import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  POPUP_WINDOW_HEIGHT,
  POPUP_WINDOW_WIDTH,
  buildPopupUrl,
  computeCenteredPopupBounds,
  isStandalonePopupWindow,
  openStandalonePopupWindow,
} from '../popupWindow';

type GlobalOverrides = {
  window?: unknown;
  chrome?: unknown;
};

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
const originalChromeDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'chrome');

function setGlobals(overrides: GlobalOverrides) {
  if ('window' in overrides) {
    Object.defineProperty(globalThis, 'window', {
      value: overrides.window,
      configurable: true,
      writable: true,
    });
  }
  if ('chrome' in overrides) {
    Object.defineProperty(globalThis, 'chrome', {
      value: overrides.chrome,
      configurable: true,
      writable: true,
    });
  }
}

function restoreGlobals() {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'window');
  }
  if (originalChromeDescriptor) {
    Object.defineProperty(globalThis, 'chrome', originalChromeDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'chrome');
  }
}

afterEach(() => {
  restoreGlobals();
  vi.restoreAllMocks();
});

describe('computeCenteredPopupBounds', () => {
  it('centers 420x760 popup on a standard 1920x1080 display', () => {
    const bounds = computeCenteredPopupBounds({
      availLeft: 0,
      availTop: 0,
      availWidth: 1920,
      availHeight: 1080,
    });

    expect(bounds).toEqual({
      left: 750,
      top: 160,
      width: POPUP_WINDOW_WIDTH,
      height: POPUP_WINDOW_HEIGHT,
    });
  });

  it('clamps popup coordinates within a smaller 800x600 screen', () => {
    const bounds = computeCenteredPopupBounds({
      availLeft: 0,
      availTop: 0,
      availWidth: 800,
      availHeight: 600,
    });

    expect(bounds).toEqual({
      left: 190,
      top: 0,
      width: 420,
      height: 760,
    });
  });

  it('handles negative and positive multi-monitor availLeft/availTop offsets', () => {
    const leftMonitor = computeCenteredPopupBounds({
      availLeft: -1920,
      availTop: 40,
      availWidth: 1920,
      availHeight: 1040,
    });
    expect(leftMonitor).toEqual({
      left: -1170,
      top: 180,
      width: 420,
      height: 760,
    });

    const rightMonitor = computeCenteredPopupBounds({
      availLeft: 1920,
      availTop: -120,
      availWidth: 1920,
      availHeight: 1080,
    });
    expect(rightMonitor).toEqual({
      left: 2670,
      top: 40,
      width: 420,
      height: 760,
    });
  });

  it('returns rounded integer coordinates for odd screen dimensions', () => {
    const bounds = computeCenteredPopupBounds({
      availLeft: 1,
      availTop: 3,
      availWidth: 1365,
      availHeight: 767,
    });

    expect(Number.isInteger(bounds.left)).toBe(true);
    expect(Number.isInteger(bounds.top)).toBe(true);
    expect(bounds.left).toBe(474);
    expect(bounds.top).toBe(7);
  });
});

describe('isStandalonePopupWindow', () => {
  it('returns true only when query parameter window=popup is present', () => {
    expect(isStandalonePopupWindow('?window=popup')).toBe(true);
    expect(isStandalonePopupWindow('?foo=bar&window=popup')).toBe(true);
    expect(isStandalonePopupWindow('')).toBe(false);
    expect(isStandalonePopupWindow('?window=panel')).toBe(false);
    expect(isStandalonePopupWindow('?other=popup')).toBe(false);
  });

  it('reads window.location.search safely and handles missing window', () => {
    setGlobals({ window: undefined });
    expect(isStandalonePopupWindow()).toBe(false);

    setGlobals({ window: { location: { search: '?window=popup' } } });
    expect(isStandalonePopupWindow()).toBe(true);

    setGlobals({ window: { location: { search: '?view=sidepanel' } } });
    expect(isStandalonePopupWindow()).toBe(false);
  });
});

describe('buildPopupUrl', () => {
  it('preserves existing URL and sets window=popup', () => {
    expect(buildPopupUrl('http://localhost:5173/index.html?foo=1#top')).toBe(
      'http://localhost:5173/index.html?foo=1&window=popup#top'
    );
  });
});

describe('openStandalonePopupWindow', () => {
  it('uses chrome.windows.create (promise style) and closes side panel on success', async () => {
    const closeSpy = vi.fn();
    const createSpy = vi.fn().mockResolvedValue({ id: 42 });

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        location: { href: 'chrome-extension://abc/index.html' },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
        },
        windows: {
          create: createSpy,
        },
      },
    });

    const result = await openStandalonePopupWindow();

    expect(result).toEqual({ ok: true });
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith(
      {
        url: 'chrome-extension://abc/index.html?window=popup',
        type: 'popup',
        width: 420,
        height: 760,
        left: 750,
        top: 160,
        focused: true,
      },
      expect.any(Function)
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('supports callback-style chrome.windows.create and closes side panel on success', async () => {
    const closeSpy = vi.fn();
    const createSpy = vi.fn((_opts, cb?: (createdWindow?: unknown) => void) => {
      cb?.({ id: 7 });
    });

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://edge/${path}`,
          lastError: undefined,
        },
        windows: {
          create: createSpy,
        },
      },
    });

    const result = await openStandalonePopupWindow();

    expect(result).toEqual({ ok: true });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('does NOT close side panel when chrome.windows.create rejects', async () => {
    const closeSpy = vi.fn();
    const createSpy = vi.fn().mockRejectedValue(new Error('Window creation denied'));

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
        },
        windows: {
          create: createSpy,
        },
      },
    });

    const result = await openStandalonePopupWindow();

    expect(result).toEqual({ ok: false, error: 'Window creation denied' });
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('does NOT close side panel when chrome.runtime.lastError is set in callback', async () => {
    const closeSpy = vi.fn();
    const chromeMock = {
      runtime: {
        getURL: (path: string) => `chrome-extension://abc/${path}`,
        lastError: undefined as { message?: string } | undefined,
      },
      windows: {
        create: vi.fn((_opts, cb?: () => void) => {
          chromeMock.runtime.lastError = { message: 'No current window' };
          cb?.();
        }),
      },
    };

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: chromeMock,
    });

    const result = await openStandalonePopupWindow();

    expect(result).toEqual({ ok: false, error: 'No current window' });
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('does NOT close side panel when chrome.runtime.lastError is a truthy object without a message', async () => {
    const closeSpy = vi.fn();
    const chromeMock = {
      runtime: {
        getURL: (path: string) => `chrome-extension://abc/${path}`,
        lastError: undefined as { message?: string } | undefined,
      },
      windows: {
        create: vi.fn((_opts, cb?: (createdWindow?: unknown) => void) => {
          chromeMock.runtime.lastError = {};
          cb?.({ id: 9 });
        }),
      },
    };

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: chromeMock,
    });

    const result = await openStandalonePopupWindow();

    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  // CHANGED: Reproduce malformed lastError during asynchronous window creation.
  it.each(['callback', 'promise'])('fails safely for a non-string lastError message (%s)', async (style) => {
    const closeSpy = vi.fn();
    const create = vi.fn((_opts, callback: (createdWindow: unknown) => void) => {
      const createdWindow = { id: 9 };
      if (style === 'promise') return Promise.resolve(createdWindow);
      queueMicrotask(() => callback(createdWindow));
    });

    setGlobals({
      window: { close: closeSpy },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
          lastError: { message: 42 },
        },
        windows: { create },
      },
    });

    await expect(openStandalonePopupWindow()).resolves.toEqual({
      ok: false,
      error: '无法创建独立窗口',
    });
    expect(closeSpy).not.toHaveBeenCalled();
  }, 1000);

  it('does NOT close side panel when chrome.windows.create resolves or calls back with null/undefined createdWindow', async () => {
    const closeSpy = vi.fn();

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
        },
        windows: {
          create: vi.fn().mockResolvedValue(undefined),
        },
      },
    });

    const promiseResult = await openStandalonePopupWindow();
    expect(promiseResult.ok).toBe(false);
    expect(promiseResult.error).toBeTruthy();
    expect(closeSpy).not.toHaveBeenCalled();

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
        },
        windows: {
          create: vi.fn((_opts, cb?: (createdWindow?: unknown) => void) => {
            cb?.(null);
          }),
        },
      },
    });

    const callbackResult = await openStandalonePopupWindow();
    expect(callbackResult.ok).toBe(false);
    expect(callbackResult.error).toBeTruthy();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('falls back to window.open when chrome.windows is absent', async () => {
    const focusSpy = vi.fn();
    const closeSpy = vi.fn();
    const openSpy = vi.fn().mockReturnValue({ focus: focusSpy });

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        location: { href: 'http://localhost:5173/' },
        open: openSpy,
        close: closeSpy,
      },
      chrome: undefined,
    });

    const result = await openStandalonePopupWindow();

    expect(result).toEqual({ ok: true });
    expect(openSpy).toHaveBeenCalledWith(
      'http://localhost:5173/?window=popup',
      'sideholdem-popup',
      'popup,width=420,height=760,left=750,top=160'
    );
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('returns error without throwing when window.open is blocked', async () => {
    const openSpy = vi.fn().mockReturnValue(null);

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        location: { href: 'http://localhost:5173/' },
        open: openSpy,
      },
      chrome: undefined,
    });

    const result = await openStandalonePopupWindow();

    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });
});
