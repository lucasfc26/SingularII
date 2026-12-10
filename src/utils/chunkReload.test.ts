import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isChunkError, reloadOnce, retryImport } from './chunkReload';

// the tests run in Node: stand-ins for the browser's sessionStorage and location
const reload = vi.fn();
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  reload.mockReset();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  vi.stubGlobal('window', { location: { reload } });
});
afterEach(() => vi.unstubAllGlobals());

describe('recovering from a new version (missing page files)', () => {
  it('recognizes chunk errors from Chrome, Firefox and Safari', () => {
    expect(isChunkError(new TypeError('Failed to fetch dynamically imported module: http://x/assets/AdminTicker-Cp5S1vui.js'))).toBe(true);
    expect(isChunkError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkError(new Error('Cannot read properties of undefined'))).toBe(false);
  });
  it('reloads once, then gives up instead of looping', () => {
    expect(reloadOnce()).toBe(true);
    expect(reloadOnce()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('a failed page import reloads; other errors are rethrown', async () => {
    const ok = await retryImport(() => Promise.resolve('page'))();
    expect(ok).toBe('page');
    const pending = retryImport(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: x')))();
    await Promise.resolve();
    await Promise.resolve();
    expect(reload).toHaveBeenCalledTimes(1);
    void pending; // never settles: the page is reloading
    await expect(retryImport(() => Promise.reject(new Error('bug')))()).rejects.toThrow('bug');
  });
});
