import { t } from '../i18n';

export const POPUP_WINDOW_WIDTH = 420;
export const POPUP_WINDOW_HEIGHT = 760;
export const POPUP_QUERY_PARAM = 'window';
export const POPUP_QUERY_VALUE = 'popup';

export interface PopupWindowResult {
  ok: boolean;
  error?: string;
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

interface ChromeWindowsCreateOptions {
  url: string;
  type: 'popup';
  width: number;
  height: number;
  left: number;
  top: number;
  focused: boolean;
}

interface ChromeLike {
  runtime?: {
    getURL?: (path: string) => string;
    lastError?: unknown; // CHANGED
  };
  windows?: {
    create?: (
      createData: ChromeWindowsCreateOptions,
      callback?: (createdWindow?: unknown) => void
    ) => Promise<unknown> | void;
  };
}

function getChromeLike(): ChromeLike | null {
  const g = globalThis as unknown as { chrome?: ChromeLike };
  return g.chrome ?? null;
}

function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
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

export function buildPopupUrl(baseHref?: string): string {
  const fallback = `index.html?${POPUP_QUERY_PARAM}=${POPUP_QUERY_VALUE}`;
  try {
    const href = baseHref ?? (typeof window !== 'undefined' ? window.location?.href : '');
    if (!href) return fallback;
    const url = new URL(href);
    url.searchParams.set(POPUP_QUERY_PARAM, POPUP_QUERY_VALUE);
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

export async function openStandalonePopupWindow(): Promise<PopupWindowResult> {
  const bounds = computeCenteredPopupBounds();
  const chrome = getChromeLike();

  if (chrome?.windows?.create && chrome?.runtime?.getURL) {
    try {
      const url = chrome.runtime.getURL(`index.html?${POPUP_QUERY_PARAM}=${POPUP_QUERY_VALUE}`);
      const options: ChromeWindowsCreateOptions = {
        url,
        type: 'popup',
        width: bounds.width,
        height: bounds.height,
        left: bounds.left,
        top: bounds.top,
        focused: true,
      };

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const finish = (errorMessage?: string) => {
          if (settled) return;
          settled = true;
          if (errorMessage) {
            reject(new Error(errorMessage));
          } else {
            resolve();
          }
        };

        const getLastErrorMessage = (): string | null => {
          // CHANGED: Treat unreadable or malformed runtime errors as creation failures.
          try {
            const lastError = chrome.runtime?.lastError;
            if (!lastError) return null;
            const { message } = lastError as { message?: unknown };
            if (typeof message === 'string' && message.trim()) return message;
          } catch {
            // Reading an error or its message can fail if it uses a getter.
          }
          return t('popup.createFailed');
        };

        const validateCreatedWindow = (createdWindow: unknown): string | null => {
          const lastErrorMessage = getLastErrorMessage();
          if (lastErrorMessage) return lastErrorMessage;
          if (createdWindow == null) return t('popup.createFailed');
          return null;
        };

        try {
          const maybePromise = chrome.windows!.create!(options, (createdWindow) => {
            finish(validateCreatedWindow(createdWindow) ?? undefined);
          });

          if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
            (maybePromise as Promise<unknown>).then(
              (createdWindow) => {
                finish(validateCreatedWindow(createdWindow) ?? undefined);
              },
              (err: unknown) => {
                finish(getLastErrorMessage() ?? getErrorMessage(err, t('popup.createFailed'))); // CHANGED
              }
            );
          }
        } catch (err) {
          finish(getErrorMessage(err, t('popup.createFailed')));
        }
      });

      if (typeof window !== 'undefined' && typeof window.close === 'function') {
        window.close();
      }
      return { ok: true };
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
