// Minimal MV3 background service worker for SideHoldem side panel & popup focus control.
if (typeof chrome !== 'undefined' && chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Ignore errors in environments where sidePanel behavior cannot be configured.
  });
}

function getRuntimeLastErrorMessage(fallback) {
  try {
    const lastError = typeof chrome !== 'undefined' ? chrome.runtime?.lastError : undefined;
    if (!lastError) return null;
    if (typeof lastError.message === 'string' && lastError.message.trim()) {
      return lastError.message;
    }
  } catch {
    // Reading an error or its message can fail if it uses a getter.
  }
  return fallback;
}

function reinforcePopupFocus(windowId, bounds) {
  if (typeof windowId !== 'number' || !Number.isFinite(windowId)) return;
  if (typeof chrome === 'undefined' || typeof chrome.windows?.update !== 'function') return;

  const applyFocus = () => {
    try {
      const updateOptions = {
        focused: true,
        state: 'normal',
      };
      if (bounds && typeof bounds.left === 'number' && Number.isFinite(bounds.left)) {
        updateOptions.left = Math.round(bounds.left);
      }
      if (bounds && typeof bounds.top === 'number' && Number.isFinite(bounds.top)) {
        updateOptions.top = Math.round(bounds.top);
      }

      const maybePromise = chrome.windows.update(windowId, updateOptions, () => {
        // Consume lastError so closing the popup early never logs an unchecked warning.
        void chrome.runtime?.lastError;
      });
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          // Ignore errors if the user already closed the popup window.
        });
      }
    } catch {
      // Ignore errors if the popup window was closed before reinforcement ran.
    }
  };

  setTimeout(applyFocus, 120);
  setTimeout(applyFocus, 280);
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.addListener) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'SIDEHOLDEM_OPEN_POPUP') {
      return false;
    }

    if (!chrome.windows?.create) {
      sendResponse({ ok: false, error: 'windows.create unavailable' });
      return false;
    }

    const extensionOrigin =
      typeof chrome.runtime.getURL === 'function' ? chrome.runtime.getURL('') : '';
    const isValidUrl =
      typeof extensionOrigin === 'string' &&
      extensionOrigin.length > 0 &&
      typeof message.url === 'string' &&
      message.url.length > 0 &&
      message.url.startsWith(extensionOrigin);

    const rawBounds = message.bounds;
    const isValidBounds =
      rawBounds !== null &&
      typeof rawBounds === 'object' &&
      !Array.isArray(rawBounds) &&
      typeof rawBounds.width === 'number' &&
      Number.isFinite(rawBounds.width) &&
      Math.round(rawBounds.width) >= 1 && // CHANGED: Validate the rounded width.
      typeof rawBounds.height === 'number' &&
      Number.isFinite(rawBounds.height) &&
      Math.round(rawBounds.height) >= 1 && // CHANGED: Validate the rounded height.
      typeof rawBounds.left === 'number' &&
      Number.isFinite(rawBounds.left) &&
      typeof rawBounds.top === 'number' &&
      Number.isFinite(rawBounds.top);

    if (!isValidUrl || !isValidBounds) {
      sendResponse({ ok: false, error: 'invalid_payload' });
      return false;
    }

    const url = message.url;
    const width = Math.round(rawBounds.width);
    const height = Math.round(rawBounds.height);
    const left = Math.round(rawBounds.left);
    const top = Math.round(rawBounds.top);

    const createData = {
      url,
      type: 'popup',
      state: 'normal',
      width,
      height,
      left,
      top,
      focused: true,
    };

    let settled = false;
    const finish = (response) => {
      if (settled) return;
      settled = true;
      sendResponse(response);
    };

    const handleCreated = (createdWindow) => {
      const lastErrorMessage = getRuntimeLastErrorMessage('Failed to create standalone window');
      if (lastErrorMessage) {
        finish({ ok: false, error: lastErrorMessage });
        return;
      }
      if (!createdWindow) {
        finish({ ok: false, error: 'Failed to create standalone window' });
        return;
      }
      const windowId =
        typeof createdWindow.id === 'number' && Number.isFinite(createdWindow.id)
          ? createdWindow.id
          : undefined;
      if (windowId !== undefined) {
        reinforcePopupFocus(windowId, { left, top });
      }
      finish({ ok: true, windowId });
    };

    const handleError = (err) => {
      const lastErrorMessage = getRuntimeLastErrorMessage('Failed to create standalone window');
      const fallbackMessage =
        err instanceof Error && err.message.trim()
          ? err.message
          : typeof err === 'string' && err.trim()
            ? err
            : 'Failed to create standalone window';
      finish({ ok: false, error: lastErrorMessage || fallbackMessage });
    };

    try {
      const maybePromise = chrome.windows.create(createData, handleCreated);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(handleCreated, handleError);
      }
    } catch (err) {
      handleError(err);
    }

    return true;
  });
}
