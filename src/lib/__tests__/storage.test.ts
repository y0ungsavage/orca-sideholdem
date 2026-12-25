import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteStored, readStored, writeStored } from '../storage';

const originalOrcaDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'orca');
const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'localStorage'
);

afterEach(() => {
  vi.restoreAllMocks();
  if (originalOrcaDescriptor) {
    Object.defineProperty(globalThis, 'orca', originalOrcaDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'orca');
  }
  if (originalLocalStorageDescriptor) {
    Object.defineProperty(globalThis, 'localStorage', originalLocalStorageDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

describe('Orca storage adapter', () => {
  it('reads, writes, and deletes via window.orca.storage when available', async () => {
    const store = new Map<string, unknown>();
    const get = vi.fn(async (key: string) => (store.has(key) ? store.get(key) : null));
    const set = vi.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    });
    const del = vi.fn(async (key: string) => {
      store.delete(key);
    });

    Object.defineProperty(globalThis, 'orca', {
      value: { storage: { get, set, delete: del } },
      configurable: true,
      writable: true,
    });

    expect(await readStored('missing')).toBeNull();

    await writeStored('k1', { a: 1, b: 'ok' });
    expect(set).toHaveBeenCalledWith('k1', { a: 1, b: 'ok' });
    expect(await readStored<{ a: number; b: string }>('k1')).toEqual({ a: 1, b: 'ok' });

    await deleteStored('k1');
    expect(del).toHaveBeenCalledWith('k1');
    expect(await readStored('k1')).toBeNull();
  });

  it('falls back to localStorage when window.orca.storage is absent', async () => {
    Reflect.deleteProperty(globalThis, 'orca');
    const ls = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => ls.get(k) ?? null,
        setItem: (k: string, v: string) => {
          ls.set(k, v);
        },
        removeItem: (k: string) => {
          ls.delete(k);
        },
      },
      configurable: true,
      writable: true,
    });

    await writeStored('fallback_key', { count: 42 });
    expect(ls.get('fallback_key')).toBe('{"count":42}');
    expect(await readStored<{ count: number }>('fallback_key')).toEqual({ count: 42 });

    await deleteStored('fallback_key');
    expect(await readStored('fallback_key')).toBeNull();
  });

  it('falls back to localStorage if window.orca.storage throws', async () => {
    const ls = new Map<string, string>();
    Object.defineProperty(globalThis, 'orca', {
      value: {
        storage: {
          get: async () => {
            throw new Error('storage unavailable');
          },
          set: async () => {
            throw new Error('storage unavailable');
          },
          delete: async () => {
            throw new Error('storage unavailable');
          },
        },
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => ls.get(k) ?? null,
        setItem: (k: string, v: string) => {
          ls.set(k, v);
        },
        removeItem: (k: string) => {
          ls.delete(k);
        },
      },
      configurable: true,
      writable: true,
    });

    await writeStored('err_key', 'saved');
    expect(await readStored<string>('err_key')).toBe('saved');
    await deleteStored('err_key');
    expect(await readStored<string>('err_key')).toBeNull();
  });
});
