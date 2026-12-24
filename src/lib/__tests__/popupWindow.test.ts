import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OPEN_POPUP_MESSAGE_TYPE,
  POPUP_WINDOW_HEIGHT,
  POPUP_WINDOW_WIDTH,
  buildPopupUrl,
  computeCenteredPopupBounds,
  dockBackToSidePanel,
  getSourceWindowId,
  isStandalonePopupWindow,
  openStandalonePopupWindow,
  refreshDockTargetWindowId,
  resetDockTargetCache,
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
  resetDockTargetCache();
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

  it('includes sourceWindowId when provided', () => {
    expect(buildPopupUrl('http://localhost:5173/index.html?foo=1#top', 99)).toBe(
      'http://localhost:5173/index.html?foo=1&window=popup&sourceWindowId=99#top'
    );
  });
});

describe('getSourceWindowId', () => {
  it('parses valid non-negative integer sourceWindowId and rejects invalid values', () => {
    expect(getSourceWindowId('?window=popup&sourceWindowId=42')).toBe(42);
    expect(getSourceWindowId('?window=popup&sourceWindowId=0')).toBe(0);
    expect(getSourceWindowId('?window=popup')).toBeNull();
    expect(getSourceWindowId('?window=popup&sourceWindowId=-1')).toBeNull();
    expect(getSourceWindowId('?window=popup&sourceWindowId=abc')).toBeNull();
    expect(getSourceWindowId('?window=popup&sourceWindowId=12.5')).toBeNull();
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

    expect(result).toEqual({ ok: true, windowId: 42 });
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith(
      {
        url: 'chrome-extension://abc/index.html?window=popup',
        type: 'popup',
        state: 'normal',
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

  it('sends SIDEHOLDEM_OPEN_POPUP with sourceWindowId to background worker and closes on ok', async () => {
    const closeSpy = vi.fn();
    const getCurrentSpy = vi.fn().mockResolvedValue({ id: 77 });
    const sendMessageSpy = vi.fn().mockResolvedValue({ ok: true, windowId: 123 });
    const createSpy = vi.fn();

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        location: { href: 'chrome-extension://abc/index.html' },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
          sendMessage: sendMessageSpy,
        },
        windows: {
          getCurrent: getCurrentSpy,
          create: createSpy,
        },
      },
    });

    const result = await openStandalonePopupWindow();

    expect(result).toEqual({ ok: true, windowId: 123 });
    expect(getCurrentSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).not.toHaveBeenCalled();
    expect(sendMessageSpy).toHaveBeenCalledWith(
      {
        type: OPEN_POPUP_MESSAGE_TYPE,
        url: 'chrome-extension://abc/index.html?window=popup&sourceWindowId=77',
        bounds: { left: 750, top: 160, width: 420, height: 760 },
      },
      expect.any(Function)
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('does NOT close side panel when background message returns ok:false or lastError', async () => {
    const closeSpy = vi.fn();
    const chromeMock = {
      runtime: {
        getURL: (path: string) => `chrome-extension://abc/${path}`,
        lastError: undefined as unknown,
        sendMessage: vi.fn((_msg, cb?: (response?: unknown) => void) => {
          cb?.({ ok: false, error: 'Background denied' });
        }),
      },
      windows: {
        getCurrent: vi.fn().mockResolvedValue({ id: 10 }),
      },
    };

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: chromeMock,
    });

    const failResponse = await openStandalonePopupWindow();
    expect(failResponse).toEqual({ ok: false, error: 'Background denied' });
    expect(closeSpy).not.toHaveBeenCalled();

    chromeMock.runtime.sendMessage = vi.fn((_msg, cb?: (response?: unknown) => void) => {
      chromeMock.runtime.lastError = { message: 123 };
      cb?.({ ok: true, windowId: 5 });
    });

    const badLastError = await openStandalonePopupWindow();
    expect(badLastError).toEqual({ ok: false, error: '无法创建独立窗口' });
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('falls back to direct chrome.windows.create when background receiver is absent', async () => {
    const closeSpy = vi.fn();
    const createSpy = vi.fn().mockResolvedValue({ id: 55 });
    const sendMessageSpy = vi
      .fn()
      .mockRejectedValue(new Error('Could not establish connection. Receiving end does not exist.'));

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
          sendMessage: sendMessageSpy,
        },
        windows: {
          getCurrent: vi.fn().mockResolvedValue({ id: 21 }),
          create: createSpy,
        },
      },
    });

    const result = await openStandalonePopupWindow();
    expect(result).toEqual({ ok: true, windowId: 55 });
    expect(sendMessageSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'chrome-extension://abc/index.html?window=popup&sourceWindowId=21',
        type: 'popup',
        state: 'normal',
        focused: true,
      }),
      expect.any(Function)
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('treats bare { ok: true } without a valid numeric windowId as failure and never closes side panel', async () => {
    const closeSpy = vi.fn();
    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
          sendMessage: vi.fn().mockResolvedValue({ ok: true }),
        },
        windows: {
          getCurrent: vi.fn().mockResolvedValue({ id: 10 }),
        },
      },
    });

    const bareOk = await openStandalonePopupWindow();
    expect(bareOk).toEqual({ ok: false, error: '无法创建独立窗口' });
    expect(closeSpy).not.toHaveBeenCalled();

    setGlobals({
      window: {
        screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
        close: closeSpy,
      },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
          sendMessage: vi.fn().mockResolvedValue({ ok: true, windowId: 'not-a-number' }),
        },
        windows: {
          getCurrent: vi.fn().mockResolvedValue({ id: 10 }),
        },
      },
    });

    const badId = await openStandalonePopupWindow();
    expect(badId).toEqual({ ok: false, error: '无法创建独立窗口' });
    expect(closeSpy).not.toHaveBeenCalled();
  });

  // CHANGED: A numeric string is invalid in a background success response.
  it('rejects a string windowId from the background and leaves the side panel open', async () => {
    const closeSpy = vi.fn();
    const createSpy = vi.fn();
    setGlobals({
      window: { close: closeSpy },
      chrome: {
        runtime: {
          getURL: (path: string) => `chrome-extension://abc/${path}`,
          sendMessage: vi.fn().mockResolvedValue({ ok: true, windowId: '123' }),
        },
        windows: { create: createSpy },
      },
    });

    await expect(openStandalonePopupWindow()).resolves.toEqual({
      ok: false,
      error: '无法创建独立窗口',
    });
    expect(closeSpy).not.toHaveBeenCalled();
    expect(createSpy).not.toHaveBeenCalled();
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

    expect(result).toEqual({ ok: true, windowId: 7 });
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

describe('dockBackToSidePanel', () => {
  it('invokes chrome.sidePanel.open synchronously before any microtask, focuses target, and closes popup on success', async () => {
    const events: string[] = [];
    const closeSpy = vi.fn(() => events.push('close'));
    const updateSpy = vi.fn().mockResolvedValue({});
    const openSpy = vi.fn(() => {
      events.push('sidePanel.open');
      return Promise.resolve();
    });

    setGlobals({
      window: {
        location: { search: '?window=popup&sourceWindowId=88' },
        close: closeSpy,
      },
      chrome: {
        sidePanel: { open: openSpy },
        windows: { update: updateSpy },
      },
    });

    const promise = dockBackToSidePanel();
    // Must happen synchronously before awaiting the promise.
    expect(events).toEqual(['sidePanel.open']);
    expect(openSpy).toHaveBeenCalledWith({ windowId: 88 });

    const result = await promise;
    expect(result).toEqual({ ok: true, windowId: 88 });
    expect(updateSpy).toHaveBeenCalledWith(88, { focused: true }, expect.any(Function));
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('uses cached normal window ID from refreshDockTargetWindowId when sourceWindowId is absent', async () => {
    const openSpy = vi.fn().mockResolvedValue(undefined);
    const closeSpy = vi.fn();

    setGlobals({
      window: {
        location: { search: '?window=popup' },
        close: closeSpy,
      },
      chrome: {
        sidePanel: { open: openSpy },
        windows: {
          getAll: vi.fn().mockResolvedValue([
            { id: 12, type: 'normal', focused: false },
            { id: 34, type: 'normal', focused: true },
          ]),
          update: vi.fn().mockResolvedValue({}),
        },
      },
    });

    await expect(refreshDockTargetWindowId()).resolves.toBe(34);

    const promise = dockBackToSidePanel();
    expect(openSpy).toHaveBeenCalledWith({ windowId: 34 });
    await expect(promise).resolves.toEqual({ ok: true, windowId: 34 });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('returns friendly error and does NOT close popup when sidePanel.open is missing', async () => {
    const closeSpy = vi.fn();
    setGlobals({
      window: {
        location: { search: '?window=popup&sourceWindowId=88' },
        close: closeSpy,
      },
      chrome: {},
    });

    const result = await dockBackToSidePanel();
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('returns friendly error and does NOT close popup when no normal window exists', async () => {
    const closeSpy = vi.fn();
    const openSpy = vi.fn();
    setGlobals({
      window: {
        location: { search: '?window=popup' },
        close: closeSpy,
      },
      chrome: {
        sidePanel: { open: openSpy },
        windows: { getAll: vi.fn().mockResolvedValue([]) },
      },
    });

    await expect(refreshDockTargetWindowId()).resolves.toBeNull();
    const result = await dockBackToSidePanel();
    expect(result.ok).toBe(false);
    expect(result.error).toContain('浏览器主窗口');
    expect(openSpy).not.toHaveBeenCalled();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('prefers live cached normal window when URL sourceWindowId is stale (closed)', async () => {
    const openSpy = vi.fn().mockResolvedValue(undefined);
    const closeSpy = vi.fn();

    setGlobals({
      window: {
        location: { search: '?window=popup&sourceWindowId=88' },
        close: closeSpy,
      },
      chrome: {
        sidePanel: { open: openSpy },
        windows: {
          getAll: vi.fn().mockResolvedValue([{ id: 99, type: 'normal', focused: false }]),
          update: vi.fn().mockResolvedValue({}),
        },
      },
    });

    await expect(refreshDockTargetWindowId()).resolves.toBe(99);
    const result = await dockBackToSidePanel();
    expect(openSpy).toHaveBeenCalledWith({ windowId: 99 });
    expect(result).toEqual({ ok: true, windowId: 99 });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('returns friendly localized error and does NOT close popup when sidePanel.open rejects or throws', async () => {
    const closeSpy = vi.fn();
    setGlobals({
      window: {
        location: { search: '?window=popup&sourceWindowId=88' },
        close: closeSpy,
      },
      chrome: {
        sidePanel: { open: vi.fn().mockRejectedValue(new Error('Internal Chrome error 42')) },
      },
    });

    const rejected = await dockBackToSidePanel();
    expect(rejected.ok).toBe(false);
    expect(rejected.error).toContain('浏览器主窗口');
    expect(rejected.error).not.toContain('Internal Chrome error 42');
    expect(closeSpy).not.toHaveBeenCalled();

    setGlobals({
      window: {
        location: { search: '?window=popup&sourceWindowId=88' },
        close: closeSpy,
      },
      chrome: {
        sidePanel: {
          open: vi.fn(() => {
            throw new Error('Raw internal sync error');
          }),
        },
      },
    });

    const thrown = await dockBackToSidePanel();
    expect(thrown.ok).toBe(false);
    expect(thrown.error).toContain('浏览器主窗口');
    expect(thrown.error).not.toContain('Raw internal sync error');
    expect(closeSpy).not.toHaveBeenCalled();
  });
});

describe('public/background.js SIDEHOLDEM_OPEN_POPUP validation', () => {
  function loadBackgroundListener() {
    const source = fs.readFileSync(path.resolve('public/background.js'), 'utf8');
    let listener:
      | ((message: unknown, sender: unknown, sendResponse: (res: unknown) => void) => boolean)
      | null = null;
    const createSpy = vi.fn((_opts, cb?: (win: unknown) => void) => {
      cb?.({ id: 321 });
    });
    const updateSpy = vi.fn();
    const chromeMock = {
      sidePanel: { setPanelBehavior: vi.fn().mockResolvedValue(undefined) },
      runtime: {
        getURL: (p: string) => `chrome-extension://ext-id/${p}`,
        lastError: undefined,
        onMessage: {
          addListener: (fn: typeof listener) => {
            listener = fn;
          },
        },
      },
      windows: {
        create: createSpy,
        update: updateSpy,
      },
    };
    const fakeSetTimeout = vi.fn();
    new Function('chrome', 'setTimeout', source)(chromeMock, fakeSetTimeout);
    return { listener: listener!, createSpy, updateSpy, fakeSetTimeout };
  }

  it('rejects malformed URL or bounds with invalid_payload and does not call windows.create', () => {
    const { listener, createSpy } = loadBackgroundListener();

    const invalidCases = [
      { type: OPEN_POPUP_MESSAGE_TYPE, url: 'https://evil.example/popup', bounds: { left: 0, top: 0, width: 420, height: 760 } },
      { type: OPEN_POPUP_MESSAGE_TYPE, url: '', bounds: { left: 0, top: 0, width: 420, height: 760 } },
      { type: OPEN_POPUP_MESSAGE_TYPE, url: 'chrome-extension://ext-id/index.html?window=popup', bounds: null },
      { type: OPEN_POPUP_MESSAGE_TYPE, url: 'chrome-extension://ext-id/index.html?window=popup', bounds: { left: 0, top: 0, width: 0, height: 760 } },
      // CHANGED: Reject positive dimensions that round down to zero.
      { type: OPEN_POPUP_MESSAGE_TYPE, url: 'chrome-extension://ext-id/index.html?window=popup', bounds: { left: 0, top: 0, width: 0.1, height: 760 } },
      { type: OPEN_POPUP_MESSAGE_TYPE, url: 'chrome-extension://ext-id/index.html?window=popup', bounds: { left: 0, top: 0, width: 420, height: 0.1 } },
      { type: OPEN_POPUP_MESSAGE_TYPE, url: 'chrome-extension://ext-id/index.html?window=popup', bounds: { left: Number.NaN, top: 0, width: 420, height: 760 } },
      { type: OPEN_POPUP_MESSAGE_TYPE, url: 'chrome-extension://ext-id/index.html?window=popup', bounds: [0, 0, 420, 760] },
    ];

    for (const msg of invalidCases) {
      const sendResponse = vi.fn();
      const keepOpen = listener(msg, {}, sendResponse);
      expect(keepOpen).toBe(false);
      expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: 'invalid_payload' });
    }
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('creates a normal focused popup and schedules 120ms/280ms reinforcement for valid payload', () => {
    const { listener, createSpy, fakeSetTimeout } = loadBackgroundListener();
    const sendResponse = vi.fn();

    const keepOpen = listener(
      {
        type: OPEN_POPUP_MESSAGE_TYPE,
        url: 'chrome-extension://ext-id/index.html?window=popup&sourceWindowId=42',
        bounds: { left: 750, top: 160, width: 420, height: 760 },
      },
      {},
      sendResponse
    );

    expect(keepOpen).toBe(true);
    expect(createSpy).toHaveBeenCalledWith(
      {
        url: 'chrome-extension://ext-id/index.html?window=popup&sourceWindowId=42',
        type: 'popup',
        state: 'normal',
        width: 420,
        height: 760,
        left: 750,
        top: 160,
        focused: true,
      },
      expect.any(Function)
    );
    expect(sendResponse).toHaveBeenCalledWith({ ok: true, windowId: 321 });
    expect(fakeSetTimeout).toHaveBeenCalledTimes(2);
    expect(fakeSetTimeout.mock.calls.map((c) => c[1])).toEqual([120, 280]);
  });
});
