import type { Request, RequestHandler } from 'express';
import { env } from '../env.js';
import { HttpError } from './errors.js';

/** Fixed-window counter: at most `max` hits per `windowMs` for each key. */
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (key: string) => {
    const t = now();
    const h = hits.get(key);
    if (!h || h.reset <= t) {
      hits.set(key, { count: 1, reset: t + windowMs });
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
      return { ok: true, retryAfter: 0 };
    }
    h.count++;
    return { ok: h.count <= max, retryAfter: Math.ceil((h.reset - t) / 1000) };
  };
}

/** Per-IP limit for sensitive auth endpoints (login, códigos, senhas). Off in tests. */
export function rateLimit(max: number, windowMs = 15 * 60_000): RequestHandler {
  const hit = createLimiter(max, windowMs);
  return (req: Request, _res, next) => {
    if (env.nodeEnv === 'test') return next();
    const r = hit(`${req.ip}|${req.baseUrl}${req.path}`);
    if (!r.ok) return next(new HttpError(429, `Muitas tentativas. Tente de novo em ${Math.ceil(r.retryAfter / 60)} min.`));
    next();
  };
}
