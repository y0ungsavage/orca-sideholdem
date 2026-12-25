type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface OrcaStorageLike {
  get: (key: string) => Promise<JsonValue | null>;
  set: (key: string, value: JsonValue) => Promise<void>;
  delete: (key: string) => Promise<void>;
}

function getOrcaStorage(): OrcaStorageLike | null {
  const g = globalThis as unknown as {
    orca?: {
      storage?: OrcaStorageLike;
    };
    window?: {
      orca?: {
        storage?: OrcaStorageLike;
      };
    };
  };
  const storage = g.window?.orca?.storage ?? g.orca?.storage ?? null;
  if (
    storage &&
    typeof storage.get === 'function' &&
    typeof storage.set === 'function' &&
    typeof storage.delete === 'function'
  ) {
    return storage;
  }
  return null;
}

export async function readStored<T = unknown>(key: string): Promise<T | null> {
  try {
    const orcaStorage = getOrcaStorage();
    if (orcaStorage) {
      const raw = await orcaStorage.get(key);
      return raw !== null && raw !== undefined ? (raw as T) : null;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        return JSON.parse(raw) as T;
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return null;
}

export async function writeStored(key: string, value: unknown): Promise<void> {
  try {
    const orcaStorage = getOrcaStorage();
    if (orcaStorage) {
      await orcaStorage.set(key, value as JsonValue);
      return;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage write failures
  }
}

export async function deleteStored(key: string): Promise<void> {
  try {
    const orcaStorage = getOrcaStorage();
    if (orcaStorage) {
      await orcaStorage.delete(key);
      return;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage delete failures
  }
}
