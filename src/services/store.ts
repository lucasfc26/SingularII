import { delay, ApiError, API_MODE, MUTATION_EVENT, request, tokenStore } from './http';

const PREFIX = 'horizonte:v8:'; // v8: authors/speakers became accounts
export const CHANGE_EVENT = 'horizonte:change';

export function emitChange(collection: string) {
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: collection }));
}

function read<T>(key: string, seed: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* ignore corrupt storage */
  }
  return seed;
}

function write<T>(key: string, value: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (e) {
    throw new ApiError('Armazenamento local cheio. Remova arquivos grandes da biblioteca de mídia.', 507);
  }
}

/**
 * Short-lived memory cache for API lists (like TanStack Query's
 * stale-time + request de-duplication): sections that ask for the same list
 * at the same time share one request, and moving between pages reuses it.
 * Any change event clears every list, and a login/logout (different token)
 * never reuses lists fetched by someone else.
 */
const FRESH_MS = 60_000;
const listCache = new Map<string, { at: number; token: string | null; promise: Promise<unknown[]> }>();
export function invalidateRemoteCaches() {
  listCache.clear();
}
if (typeof window !== 'undefined') {
  window.addEventListener(CHANGE_EVENT, invalidateRemoteCaches);
  window.addEventListener(MUTATION_EVENT, invalidateRemoteCaches);
}

/** Collection backed by the REST API (`/api/<name>`), same shape as the local one. */
function createRemoteCollection<T extends { id: string }>(name: string) {
  let cache: T[] = [];
  const base = `/${name}`;
  const fetchList = (): Promise<T[]> => {
    const token = tokenStore.get();
    const hit = listCache.get(name);
    if (hit && hit.token === token && Date.now() - hit.at < FRESH_MS) return hit.promise as Promise<T[]>;
    const promise = request<T[]>(base).then((rows) => (cache = rows));
    listCache.set(name, { at: Date.now(), token, promise });
    // a failed request is not cached
    promise.catch(() => listCache.get(name)?.promise === promise && listCache.delete(name));
    return promise;
  };
  return {
    name,
    snapshot: () => structuredClone(cache),
    async list() {
      return structuredClone(await fetchList());
    },
    get: (id: string) => request<T>(`${base}/${encodeURIComponent(id)}`),
    async find(pred: (x: T) => boolean) {
      const item = (await fetchList()).find(pred);
      if (!item) throw new ApiError('Não encontrado', 404);
      return structuredClone(item);
    },
    async create(item: T) {
      const created = await request<T>(base, { method: 'POST', body: item });
      emitChange(name);
      return created;
    },
    async update(id: string, patch: Partial<T>) {
      // JSON drops `undefined`: send null so the server clears the field
      const body = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? null : v]));
      const updated = await request<T>(`${base}/${encodeURIComponent(id)}`, { method: 'PATCH', body });
      emitChange(name);
      return updated;
    },
    async remove(id: string) {
      await request<void>(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      emitChange(name);
    },
    async replaceAll(_items: T[]) {
      throw new ApiError('Operação disponível apenas no modo demonstração.', 400);
    },
  };
}

/** A persisted collection: REST in API mode, localStorage in demo mode. */
export function createCollection<T extends { id: string }>(name: string, seed: T[]) {
  return API_MODE ? createRemoteCollection<T>(name) : createLocalCollection<T>(name, seed);
}

/** A localStorage collection with async, network-like semantics. */
function createLocalCollection<T extends { id: string }>(name: string, seed: T[]) {
  let cache: T[] | null = null;
  const all = () => (cache ??= read<T[]>(name, seed));
  const commit = (next: T[]) => {
    cache = next;
    write(name, next);
    emitChange(name);
  };
  const clone = <V,>(v: V): V => structuredClone(v);

  return {
    name,
    /** Synchronous snapshot — for derived, non-UI computations only. */
    snapshot: () => clone(all()),
    async list() {
      await delay();
      return clone(all());
    },
    async get(id: string) {
      await delay(120, 300);
      const item = all().find((x) => x.id === id);
      if (!item) throw new ApiError('Não encontrado', 404);
      return clone(item);
    },
    async find(pred: (x: T) => boolean) {
      await delay(120, 320);
      const item = all().find(pred);
      if (!item) throw new ApiError('Não encontrado', 404);
      return clone(item);
    },
    async create(item: T) {
      await delay(250, 600);
      commit([item, ...all()]);
      return clone(item);
    },
    async update(id: string, patch: Partial<T>) {
      await delay(200, 500);
      let updated: T | undefined;
      commit(all().map((x) => (x.id === id ? (updated = { ...x, ...patch }) : x)));
      if (!updated) throw new ApiError('Não encontrado', 404);
      return clone(updated);
    },
    async remove(id: string) {
      await delay(200, 450);
      commit(all().filter((x) => x.id !== id));
    },
    async replaceAll(items: T[]) {
      commit(items);
    },
  };
}

export function resetAllData() {
  Object.keys(localStorage)
    .filter((k) => k.startsWith(PREFIX))
    .forEach((k) => localStorage.removeItem(k));
}
