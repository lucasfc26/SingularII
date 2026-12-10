/** Minimal browser globals for the demo (localStorage) data layer. */
class MemoryStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
}
const g = globalThis as Record<string, unknown>;
g.localStorage ??= new MemoryStorage();
if (!g.window) {
  const target = new EventTarget();
  g.window = Object.assign(target, { location: { origin: 'http://localhost:5173', host: 'localhost:5173' } });
}
g.CustomEvent ??= class<T> extends Event {
  detail: T;
  constructor(type: string, init?: { detail: T }) {
    super(type);
    this.detail = init?.detail as T;
  }
};
