import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../env.js';
import { prisma } from '../db.js';
import { HttpError, forbidden } from './errors.js';
import { can, type Permission } from './permissions.js';

export interface AuthUser {
  id: string;
  role: string;
  email: string;
  name: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export const signToken = (u: { id: string; role: string }) =>
  jwt.sign({ sub: u.id, role: u.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] });

/** Attaches req.user when a valid Bearer token is present (never rejects). */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return next();
  try {
    const payload = jwt.verify(h.slice(7), env.jwtSecret) as { sub: string };
    const u = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true, email: true, name: true, status: true } });
    if (u && u.status !== 'suspended') req.user = { id: u.id, role: u.role, email: u.email, name: u.name };
  } catch {
    /* invalid/expired token → anonymous */
  }
  next();
}

export function requireAuth(req: Request) {
  if (!req.user) throw new HttpError(401, 'Entre na sua conta para continuar.');
  return req.user;
}

export function requirePerm(req: Request, p: Permission) {
  const u = requireAuth(req);
  if (!can(u.role, p)) throw forbidden();
  return u;
}
