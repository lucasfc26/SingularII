import { Router, type Request } from 'express';
import type { Prisma } from '@prisma/client';
import { ah, forbidden, notFound } from './errors.js';
import { requirePerm, type AuthUser } from './auth.js';
import { canManage, type Permission } from './permissions.js';
import { clean, pickFields } from './serialize.js';

// Minimal structural type for a Prisma model delegate.
interface Delegate {
  findMany(args?: unknown): Promise<Record<string, unknown>[]>;
  findUnique(args: unknown): Promise<Record<string, unknown> | null>;
  create(args: unknown): Promise<Record<string, unknown>>;
  update(args: unknown): Promise<Record<string, unknown>>;
  delete(args: unknown): Promise<unknown>;
}

export interface ResourceConfig {
  model: Prisma.ModelName;
  delegate: Delegate;
  /** Extra `where` for list/get depending on who asks (visibility). */
  visibleWhere?: (user: AuthUser | undefined) => Record<string, unknown> | undefined;
  orderBy?: Record<string, 'asc' | 'desc'> | Record<string, 'asc' | 'desc'>[];
  perms: { create: Permission; update: Permission; remove: Permission };
  /** Non-admins can only update/delete what they created. */
  owned?: boolean;
  /** Fields the client can never write. */
  protect?: string[];
  /** Validate/adjust the payload before writing (throw to reject). */
  beforeWrite?: (data: Record<string, unknown>, ctx: { req: Request; user: AuthUser; existing?: Record<string, unknown> }) => void | Promise<void>;
  /** Shape a row before sending it (e.g. hide secrets). */
  present?: (row: Record<string, unknown>, user: AuthUser | undefined) => Record<string, unknown>;
  /** Throw to refuse a delete (e.g. the row is still referenced). */
  beforeRemove?: (row: Record<string, unknown>) => Promise<void>;
  afterRemove?: (row: Record<string, unknown>) => Promise<void>;
}

/** REST CRUD: GET / · GET /:id · POST / · PATCH /:id · DELETE /:id */
export function resource(cfg: ResourceConfig) {
  const r = Router();
  const out = (row: Record<string, unknown>, user?: AuthUser) => clean(cfg.present ? cfg.present(row, user) : row);

  r.get('/', ah(async (req, res) => {
    const rows = await cfg.delegate.findMany({ where: cfg.visibleWhere?.(req.user), orderBy: cfg.orderBy });
    res.json(rows.map((x) => out(x, req.user)));
  }));

  r.get('/:id', ah(async (req, res) => {
    const visible = cfg.visibleWhere?.(req.user);
    const rows = await cfg.delegate.findMany({ where: visible ? { AND: [{ id: req.params.id }, visible] } : { id: req.params.id }, take: 1 });
    if (!rows[0]) throw notFound();
    res.json(out(rows[0], req.user));
  }));

  r.post('/', ah(async (req, res) => {
    const user = requirePerm(req, cfg.perms.create);
    const data = pickFields(cfg.model, req.body, cfg.protect);
    if (cfg.owned) data.createdById = user.id;
    await cfg.beforeWrite?.(data, { req, user });
    const row = await cfg.delegate.create({ data });
    res.status(201).json(out(row, user));
  }));

  r.patch('/:id', ah(async (req, res) => {
    const user = requirePerm(req, cfg.perms.update);
    const existing = await cfg.delegate.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound();
    if (cfg.owned && !canManage(user, existing as { createdById?: string | null })) throw forbidden('Você só pode alterar conteúdos criados por você.');
    const data = pickFields(cfg.model, req.body, [...(cfg.protect ?? []), 'id', ...(cfg.owned ? ['createdById'] : [])]);
    await cfg.beforeWrite?.(data, { req, user, existing });
    const row = await cfg.delegate.update({ where: { id: req.params.id }, data });
    res.json(out(row, user));
  }));

  r.delete('/:id', ah(async (req, res) => {
    const user = requirePerm(req, cfg.perms.remove);
    const existing = await cfg.delegate.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound();
    if (cfg.owned && !canManage(user, existing as { createdById?: string | null })) throw forbidden('Você só pode excluir conteúdos criados por você.');
    await cfg.beforeRemove?.(existing);
    await cfg.delegate.delete({ where: { id: req.params.id } });
    await cfg.afterRemove?.(existing);
    res.status(204).end();
  }));

  return r;
}
