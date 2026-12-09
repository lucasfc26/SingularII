import { delay, ApiError, API_MODE, request } from './http';

const PREFIX = 'horizonte:v6:';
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

/** Collection backed by the REST API (`/api/<name>`), same shape as the local one. */
function createRemoteCollection<T extends { id: string }>(name: string) {
  let cache: T[] = [];
  const base = `/${name}`;
  return {
    name,
    snapshot: () => structuredClone(cache),
    async list() {
      cache = await request<T[]>(base);
      return structuredClone(cache);
    },
    get: (id: string) => request<T>(`${base}/${encodeURIComponent(id)}`),
    async find(pred: (x: T) => boolean) {
      const item = (await this.list()).find(pred);
      if (!item) throw new ApiError('Não encontrado', 404);
      return item;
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
