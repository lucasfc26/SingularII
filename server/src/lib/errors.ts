import type { NextFunction, Request, Response, RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const forbidden = (msg = 'Você não tem permissão para esta ação.') => new HttpError(403, msg);
export const notFound = (msg = 'Não encontrado') => new HttpError(404, msg);

/** Wrap async handlers so rejections reach the error middleware. */
export const ah =
  <R extends Request = Request>(fn: (req: R, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req as R, res, next).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ error: 'Dados inválidos', issues: err.issues });
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'Já existe um registro com estes dados (campo único duplicado).' });
    if (err.code === 'P2025') return res.status(404).json({ error: 'Não encontrado' });
  }
  if (err instanceof Prisma.PrismaClientValidationError) return res.status(400).json({ error: 'Dados inválidos para este recurso.' });
  if (err instanceof SyntaxError) return res.status(400).json({ error: 'JSON inválido' });
  console.error(err);
  return res.status(500).json({ error: 'Erro interno do servidor' });
}
