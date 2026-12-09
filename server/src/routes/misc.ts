import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah, HttpError } from '../lib/errors.js';
import { requirePerm } from '../lib/auth.js';
import { clean, pickFields } from '../lib/serialize.js';

export const settingsRouter = Router();
const getSettings = ah(async (_req, res) => {
  const s = await prisma.settings.findUnique({ where: { id: 'settings' } });
  res.json(clean(s ?? {}));
});
const patchSettings = ah(async (req, res) => {
  requirePerm(req, 'settings:manage');
  const data = pickFields('Settings', req.body, ['id']);
  const s = await prisma.settings.upsert({ where: { id: 'settings' }, update: data, create: { name: 'SingularII', tagline: '', contactEmail: '', ...data } as never });
  res.json(clean(s));
});
// accept both /settings and /settings/settings (the frontend collection uses the id)
settingsRouter.get('/', getSettings);
settingsRouter.get('/:id', getSettings);
settingsRouter.patch('/', patchSettings);
settingsRouter.patch('/:id', patchSettings);

export const newsletterRouter = Router();
newsletterRouter.post('/', ah(async (req, res) => {
  const { email } = z.object({ email: z.string().trim().email('Digite um e-mail válido.') }).parse(req.body);
  const settings = await prisma.settings.findUnique({ where: { id: 'settings' } });
  if (settings && !settings.newsletterEnabled) throw new HttpError(403, 'A newsletter está temporariamente desativada.');
  const norm = email.toLowerCase();
  if (await prisma.subscriber.findUnique({ where: { email: norm } })) throw new HttpError(409, 'Este e-mail já está inscrito na newsletter.');
  res.status(201).json(clean(await prisma.subscriber.create({ data: { email: norm } })));
}));

export const subscribersRouter = Router();
subscribersRouter.get('/', ah(async (req, res) => {
  requirePerm(req, 'users:view');
  res.json((await prisma.subscriber.findMany({ orderBy: { createdAt: 'desc' } })).map(clean));
}));
