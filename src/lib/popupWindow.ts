import { t } from '../i18n';

export const POPUP_WINDOW_WIDTH = 420;
export const POPUP_WINDOW_HEIGHT = 760;
export const POPUP_QUERY_PARAM = 'window';
export const POPUP_QUERY_VALUE = 'popup';
export const SOURCE_WINDOW_ID_PARAM = 'sourceWindowId';
export const OPEN_POPUP_MESSAGE_TYPE = 'SIDEHOLDEM_OPEN_POPUP';

export interface PopupWindowResult {
  ok: boolean;
  error?: string;
  windowId?: number;
}

export interface ScreenGeometry {
  availLeft?: number;
  availTop?: number;
  availWidth?: number;
  availHeight?: number;
  width?: number;
  height?: number;
}

export interface PopupWindowBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ChromeWindowInfo {
  id?: number;
  type?: string;
  focused?: boolean;
}

interface ChromeWindowsCreateOptions {
  url: string;
  type: 'popup';
  state?: 'normal';
  width: number;
  height: number;
  left: number;
  top: number;
  focused: boolean;
}

interface ChromeWindowsUpdateOptions {
  focused?: boolean;
  state?: 'normal';
  left?: number;
  top?: number;
}

interface OpenPopupMessageResponse {
  ok?: boolean;
  error?: unknown;
  windowId?: unknown;
}

interface ChromeLike {
  runtime?: {
    getURL?: (path: string) => string;
    lastError?: unknown;
    sendMessage?: (
      message: unknown,
      callback?: (response?: unknown) => void
    ) => Promise<unknown> | void;
  };
  windows?: {
    create?: (
      createData: ChromeWindowsCreateOptions,
      callback?: (createdWindow?: unknown) => void
    ) => Promise<unknown> | void;
    update?: (
      windowId: number,
      updateInfo: ChromeWindowsUpdateOptions,
      callback?: (updatedWindow?: unknown) => void
    ) => Promise<unknown> | void;
    getCurrent?: (callback?: (win?: unknown) => void) => Promise<unknown> | void;
    getLastFocused?: (callback?: (win?: unknown) => void) => Promise<unknown> | void;
    getAll?: (
      queryOptions?: { windowTypes?: string[] },
      callback?: (windows?: unknown) => void
    ) => Promise<unknown> | void;
  };
  sidePanel?: {
    open?: (options: { windowId: number }) => Promise<void> | void;
  };
}

let cachedDockTargetWindowId: number | null = null;
let cachedNormalWindowIds: Set<number> | null = null;

function getChromeLike(): ChromeLike | null {
  const g = globalThis as unknown as { chrome?: ChromeLike };
  return g.chrome ?? null;
}

function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseWindowId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number.parseInt(trimmed, 10);
      if (Number.isSafeInteger(parsed) && parsed >= 0) {
        return parsed;
      }
    }
  }
  return null;
}

export function resetDockTargetCache(): void {
  cachedDockTargetWindowId = null;
  cachedNormalWindowIds = null;
}

export function setCachedDockTargetWindowId(windowId: number | null): void {
  cachedDockTargetWindowId = parseWindowId(windowId);
}

export function computeCenteredPopupBounds(
  screenInfo?: ScreenGeometry,
  width: number = POPUP_WINDOW_WIDTH,
  height: number = POPUP_WINDOW_HEIGHT
): PopupWindowBounds {
  const source =
    screenInfo ??
    (typeof window !== 'undefined' && window.screen ? (window.screen as ScreenGeometry) : {});

  const availLeft = toFiniteNumber(source.availLeft, 0);
  const availTop = toFiniteNumber(source.availTop, 0);
  const availWidth = toFiniteNumber(source.availWidth, toFiniteNumber(source.width, width));
  const availHeight = toFiniteNumber(source.availHeight, toFiniteNumber(source.height, height));

  const maxLeft = availLeft + Math.max(0, availWidth - width);
  const maxTop = availTop + Math.max(0, availHeight - height);

  const rawLeft = availLeft + (availWidth - width) / 2;
  const rawTop = availTop + (availHeight - height) / 2;

  return {
    left: Math.round(Math.min(maxLeft, Math.max(availLeft, rawLeft))),
    top: Math.round(Math.min(maxTop, Math.max(availTop, rawTop))),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function isStandalonePopupWindow(search?: string): boolean {
  try {
    const rawSearch =
      search ?? (typeof window !== 'undefined' ? (window.location?.search ?? '') : '');
    const params = new URLSearchParams(rawSearch);
    return params.get(POPUP_QUERY_PARAM) === POPUP_QUERY_VALUE;
  } catch {
    return false;
  }
}

export function getSourceWindowId(search?: string): number | null {
  try {
    const rawSearch =
      search ?? (typeof window !== 'undefined' ? (window.location?.search ?? '') : '');
    const params = new URLSearchParams(rawSearch);
    return parseWindowId(params.get(SOURCE_WINDOW_ID_PARAM));
  } catch {
    return null;
  }
}

export function buildPopupUrl(baseHref?: string, sourceWindowId?: number | null): string {
  const validSourceId = parseWindowId(sourceWindowId);
  const query = new URLSearchParams({ [POPUP_QUERY_PARAM]: POPUP_QUERY_VALUE });
  if (validSourceId !== null) {
    query.set(SOURCE_WINDOW_ID_PARAM, String(validSourceId));
  }
  const fallback = `index.html?${query.toString()}`;
  try {
    const href = baseHref ?? (typeof window !== 'undefined' ? window.location?.href : '');
    if (!href) return fallback;
    const url = new URL(href);
    url.searchParams.set(POPUP_QUERY_PARAM, POPUP_QUERY_VALUE);
    if (validSourceId !== null) {
      url.searchParams.set(SOURCE_WINDOW_ID_PARAM, String(validSourceId));
    }
    return url.toString();
  } catch {
    return fallback;
  }
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  if (typeof error === 'string' && error.trim()) {
    return error;
  }
  return fallback;
}

function isAbsentReceiverError(message: string): boolean {
  return /receiving end does not exist|could not establish connection|message port closed/i.test(
    message
  );
}

function readLastErrorMessage(chrome: ChromeLike, fallback: string): string | null {
  // Treat unreadable or malformed runtime errors as failures.
  try {
    const lastError = chrome.runtime?.lastError;
    if (!lastError) return null;
    const { message } = lastError as { message?: unknown };
    if (typeof message === 'string' && message.trim()) return message;
  } catch {
    // Reading an error or its message can fail if it uses a getter.
  }
  return fallback;
}

function callChromeAsync<T>(
  chrome: ChromeLike,
  invoker: (callback: (result?: unknown) => void) => Promise<unknown> | void
): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    let settled = false;
    const finish = (value: T | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    try {
      const maybePromise = invoker((result) => {
        if (readLastErrorMessage(chrome, 'chrome error')) {
          finish(null);
          return;
        }
        finish((result as T) ?? null);
      });

      if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
        (maybePromise as Promise<unknown>).then(
          (result) => {
            if (readLastErrorMessage(chrome, 'chrome error')) {
              finish(null);
              return;
            }
            finish((result as T) ?? null);
          },
          () => finish(null)
        );
      }
    } catch {
      finish(null);
    }
  });
}

async function getCurrentBrowserWindowId(chrome: ChromeLike): Promise<number | null> {
  const getter = chrome.windows?.getCurrent ?? chrome.windows?.getLastFocused;
  if (typeof getter !== 'function') return null;

  const win = await callChromeAsync<ChromeWindowInfo>(chrome, (cb) =>
    getter.call(chrome.windows, cb)
  );
  return parseWindowId(win?.id);
}

export async function refreshDockTargetWindowId(): Promise<number | null> {
  const chrome = getChromeLike();
  if (typeof chrome?.windows?.getAll !== 'function') {
    return cachedDockTargetWindowId;
  }

  const windows = await callChromeAsync<ChromeWindowInfo[]>(chrome, (cb) =>
    chrome.windows!.getAll!({ windowTypes: ['normal'] }, cb)
  );

  if (!Array.isArray(windows) || windows.length === 0) {
    cachedNormalWindowIds = new Set();
    cachedDockTargetWindowId = null;
    return null;
  }

  const validWindows = windows.filter(
    (w): w is ChromeWindowInfo & { id: number } => parseWindowId(w?.id) !== null
  );
  if (validWindows.length === 0) {
    cachedNormalWindowIds = new Set();
    cachedDockTargetWindowId = null;
    return null;
  }

  cachedNormalWindowIds = new Set(validWindows.map((w) => w.id));
  const sourceId = getSourceWindowId();
  const liveSource = sourceId !== null ? validWindows.find((w) => w.id === sourceId) : undefined;
  const preferred = liveSource ?? validWindows.find((w) => w.focused) ?? validWindows[0];
  cachedDockTargetWindowId = parseWindowId(preferred.id);
  return cachedDockTargetWindowId;
}

function resolveDockTargetWindowIdSync(preferredWindowId?: number | null): number | null {
  const explicitId = parseWindowId(preferredWindowId);
  if (explicitId !== null) return explicitId;

  const queryId = getSourceWindowId();
  if (queryId !== null) {
    if (cachedNormalWindowIds !== null && !cachedNormalWindowIds.has(queryId)) {
      return cachedDockTargetWindowId;
    }
    return queryId;
  }

  return cachedDockTargetWindowId;
}

function sendOpenPopupMessage(
  chrome: ChromeLike,
  url: string,
  bounds: PopupWindowBounds
): Promise<PopupWindowResult> {
  return new Promise<PopupWindowResult>((resolve, reject) => {
    let settled = false;
    const finish = (result?: PopupWindowResult, errorMessage?: string) => {
      if (settled) return;
      settled = true;
      if (errorMessage) {
        reject(new Error(errorMessage));
      } else {
        resolve(result ?? { ok: true });
      }
    };

    const validateResponse = (response: unknown): void => {
      const lastErrorMessage = readLastErrorMessage(chrome, t('popup.createFailed'));
      if (lastErrorMessage) {
        finish(undefined, lastErrorMessage);
        return;
      }
      if (response == null || typeof response !== 'object') {
        finish(undefined, t('popup.createFailed'));
        return;
      }
      const typed = response as OpenPopupMessageResponse;
      if (typed.ok !== true) {
        finish(undefined, getErrorMessage(typed.error, t('popup.createFailed')));
        return;
      }
      // CHANGED: Background responses must contain a numeric window ID.
      const windowId = typed.windowId;
      if (
        typeof windowId !== 'number' ||
        !Number.isFinite(windowId) ||
        parseWindowId(windowId) === null
      ) {
        finish(undefined, t('popup.createFailed'));
        return;
      }
      finish({ ok: true, windowId });
    };

    try {
      const maybePromise = chrome.runtime!.sendMessage!(
        {
          type: OPEN_POPUP_MESSAGE_TYPE,
          url,
          bounds,
        },
        validateResponse
      );

      if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
        (maybePromise as Promise<unknown>).then(validateResponse, (err: unknown) => {
          finish(
            undefined,
            readLastErrorMessage(chrome, t('popup.createFailed')) ??
              getErrorMessage(err, t('popup.createFailed'))
          );
        });
      }
    } catch (err) {
      finish(undefined, getErrorMessage(err, t('popup.createFailed')));
    }
  });
}

function createPopupWindowDirect(
  chrome: ChromeLike,
  url: string,
  bounds: PopupWindowBounds
): Promise<PopupWindowResult> {
  const options: ChromeWindowsCreateOptions = {
    url,
    type: 'popup',
    state: 'normal',
    width: bounds.width,
    height: bounds.height,
    left: bounds.left,
    top: bounds.top,
    focused: true,
  };

  return new Promise<PopupWindowResult>((resolve, reject) => {
    let settled = false;
    const finish = (result?: PopupWindowResult, errorMessage?: string) => {
      if (settled) return;
      settled = true;
      if (errorMessage) {
        reject(new Error(errorMessage));
      } else {
        resolve(result ?? { ok: true });
      }
    };

    const validateCreatedWindow = (createdWindow: unknown): void => {
      const lastErrorMessage = readLastErrorMessage(chrome, t('popup.createFailed'));
      if (lastErrorMessage) {
        finish(undefined, lastErrorMessage);
        return;
      }
      if (createdWindow == null) {
        finish(undefined, t('popup.createFailed'));
        return;
      }
      const windowId = parseWindowId((createdWindow as ChromeWindowInfo)?.id);
      finish({ ok: true, ...(windowId !== null ? { windowId } : {}) });
    };

    try {
      const maybePromise = chrome.windows!.create!(options, validateCreatedWindow);

      if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
        (maybePromise as Promise<unknown>).then(validateCreatedWindow, (err: unknown) => {
          finish(
            undefined,
            readLastErrorMessage(chrome, t('popup.createFailed')) ??
              getErrorMessage(err, t('popup.createFailed'))
          );
        });
      }
    } catch (err) {
      finish(undefined, getErrorMessage(err, t('popup.createFailed')));
    }
  });
}

export async function openStandalonePopupWindow(): Promise<PopupWindowResult> {
  const bounds = computeCenteredPopupBounds();
  const chrome = getChromeLike();

  const canSendMessage =
    typeof chrome?.runtime?.sendMessage === 'function' &&
    typeof chrome?.runtime?.getURL === 'function';
  const canCreateDirect =
    typeof chrome?.windows?.create === 'function' && typeof chrome?.runtime?.getURL === 'function';

  if (canSendMessage || canCreateDirect) {
    try {
      const sourceWindowId = await getCurrentBrowserWindowId(chrome!);
      const query = new URLSearchParams({ [POPUP_QUERY_PARAM]: POPUP_QUERY_VALUE });
      if (sourceWindowId !== null) {
        query.set(SOURCE_WINDOW_ID_PARAM, String(sourceWindowId));
      }
      const url = chrome!.runtime!.getURL!(`index.html?${query.toString()}`);

      let result: PopupWindowResult;
      if (canSendMessage) {
        try {
          result = await sendOpenPopupMessage(chrome!, url, bounds);
        } catch (err) {
          const message = getErrorMessage(err, t('popup.openFailed'));
          if (canCreateDirect && isAbsentReceiverError(message)) {
            result = await createPopupWindowDirect(chrome!, url, bounds);
          } else {
            throw err;
          }
        }
      } else {
        result = await createPopupWindowDirect(chrome!, url, bounds);
      }

      if (typeof window !== 'undefined' && typeof window.close === 'function') {
        window.close();
      }
      return result;
    } catch (err) {
      return {
        ok: false,
        error: getErrorMessage(err, t('popup.openFailed')),
      };
    }
  }

  if (typeof window === 'undefined' || typeof window.open !== 'function') {
    return { ok: false, error: t('popup.unsupported') };
  }

  try {
    const popupUrl = buildPopupUrl();
    const features = `popup,width=${bounds.width},height=${bounds.height},left=${bounds.left},top=${bounds.top}`;
    const popup = window.open(popupUrl, 'sideholdem-popup', features);
    if (!popup) {
      return { ok: false, error: t('popup.blocked') };
    }
    try {
      popup.focus?.();
    } catch {
      // Ignore focus errors across restricted window contexts
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: getErrorMessage(err, t('popup.openFailed')),
    };
  }
}

export function dockBackToSidePanel(preferredWindowId?: number | null): Promise<PopupWindowResult> {
  const chrome = getChromeLike();
  const openSidePanel = chrome?.sidePanel?.open;
  if (typeof openSidePanel !== 'function') {
    return Promise.resolve({ ok: false, error: t('popup.dockUnsupported') });
  }

  const targetWindowId = resolveDockTargetWindowIdSync(preferredWindowId);
  if (targetWindowId === null) {
    return Promise.resolve({ ok: false, error: t('popup.dockNoWindow') });
  }

  let openResult: Promise<void> | void;
  try {
    // Must be called synchronously inside the click gesture for Chrome/Edge MV3.
    openResult = openSidePanel({ windowId: targetWindowId });
  } catch {
    return Promise.resolve({
      ok: false,
      error: t('popup.dockFailed'),
    });
  }

  const finishSuccess = (): PopupWindowResult => {
    try {
      if (typeof chrome?.windows?.update === 'function') {
        const maybeUpdate = chrome.windows.update(targetWindowId, { focused: true }, () => {
          void chrome.runtime?.lastError;
        });
        if (maybeUpdate && typeof (maybeUpdate as Promise<unknown>).catch === 'function') {
          (maybeUpdate as Promise<unknown>).catch(() => {
            // Best-effort focus only.
          });
        }
      }
    } catch {
      // Best-effort focus only.
    }
    if (typeof window !== 'undefined' && typeof window.close === 'function') {
      window.close();
    }
    return { ok: true, windowId: targetWindowId };
  };

  if (openResult && typeof (openResult as Promise<unknown>).then === 'function') {
    return (openResult as Promise<void>).then(
      () => finishSuccess(),
      () => ({
        ok: false,
        error: t('popup.dockFailed'),
      })
    );
  }

  return Promise.resolve(finishSuccess());
}
