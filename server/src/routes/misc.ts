import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { ah, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm } from '../lib/auth.js';
import { clean, pickFields } from '../lib/serialize.js';
import { getSettings, invalidateSettings } from '../lib/settings.js';
import { liveWhere } from '../lib/domain.js';
import { rateLimit } from '../lib/rateLimit.js';
import { newsletterMail, newsletterWelcomeMail, preview, sendMail, type NewsletterItem } from '../lib/mailer.js';

/* ================================================================ settings */
export const settingsRouter = Router();
const EMAIL_FIELDS = ['contactEmail', 'editorialEmail', 'eventsEmail', 'pressEmail', 'privacyEmail'] as const;
/** Switches of the main pages: only the superadmin turns them on or off. */
export const PAGE_FIELDS = ['articlesEnabled', 'newsEnabled', 'eventsEnabled', 'liveEnabled', 'opportunitiesEnabled', 'coursesEnabled'] as const;

const getSettingsRoute = ah(async (_req, res) => {
  res.json(clean((await getSettings()) ?? {}));
});
const patchSettings = ah(async (req, res) => {
  const user = requirePerm(req, 'settings:manage');
  const data = pickFields('Settings', req.body, ['id', 'seedVersion']);
  const current = await getSettings();
  // the admin form sends every field back: only a real change of a page switch is refused
  const pageChanges = PAGE_FIELDS.filter((k) => k in data && data[k] !== (current?.[k] ?? true));
  if (pageChanges.length && user.role !== 'superadmin') throw new HttpError(403, 'Apenas o superadministrador habilita ou desabilita páginas do site.');
  for (const k of PAGE_FIELDS) if (k in data && typeof data[k] !== 'boolean') delete data[k];
  for (const k of EMAIL_FIELDS) {
    if (!(k in data) || data[k] === '') continue;
    const r = z.string().trim().toLowerCase().email().safeParse(data[k]);
    if (!r.success) throw new HttpError(400, `E-mail inválido: ${String(data[k])}`);
    data[k] = r.data;
  }
  if ('contactEmail' in data && !data.contactEmail) throw new HttpError(400, 'Informe o e-mail de contato principal.');
  if ('maintenanceMessage' in data && String(data.maintenanceMessage).length > 500) throw new HttpError(400, 'A mensagem de manutenção pode ter até 500 caracteres.');
  const s = await prisma.settings.upsert({ where: { id: 'settings' }, update: data, create: { name: 'SingularII', tagline: '', contactEmail: '', ...data } as never });
  invalidateSettings();
  res.json(clean(s));
});
// accept both /settings and /settings/settings (the frontend collection uses the id)
settingsRouter.get('/', getSettingsRoute);
settingsRouter.get('/:id', getSettingsRoute);
settingsRouter.patch('/', patchSettings);
settingsRouter.patch('/:id', patchSettings);

/* ================================================================ newsletter */
export const newsletterRouter = Router();
const unsubscribeUrl = (token: string) => `${env.appUrl}/newsletter/cancelar?token=${encodeURIComponent(token)}`;
const GENERIC_SUBSCRIBED = 'Inscrição confirmada! Enviamos um e-mail de boas-vindas.';

newsletterRouter.post('/', rateLimit(10, 15 * 60_000), ah(async (req, res) => {
  const { email } = z.object({ email: z.string().trim().email('Digite um e-mail válido.') }).parse(req.body);
  const settings = await getSettings();
  if (settings && !settings.newsletterEnabled) throw new HttpError(403, 'A newsletter está temporariamente desativada.');
  const norm = email.toLowerCase();
  const existing = await prisma.subscriber.findUnique({ where: { email: norm } });
  if (existing && !existing.unsubscribedAt) throw new HttpError(409, 'Este e-mail já está inscrito na newsletter.');
  const sub = existing
    ? await prisma.subscriber.update({ where: { id: existing.id }, data: { unsubscribedAt: null, createdAt: new Date() } })
    : await prisma.subscriber.create({ data: { email: norm } });
  const mail = newsletterWelcomeMail(norm, unsubscribeUrl(sub.unsubscribeToken), settings?.name);
  await sendMail(mail).catch((e) => console.error('[newsletter] boas-vindas não enviada:', (e as Error).message));
  res.status(201).json({ id: sub.id, email: sub.email, createdAt: sub.createdAt, message: GENERIC_SUBSCRIBED, preview: preview(mail) });
}));

/** Link "cancelar inscrição" in every e-mail. */
newsletterRouter.post('/unsubscribe', ah(async (req, res) => {
  const { token } = z.object({ token: z.string().min(10).max(100) }).parse(req.body);
  const sub = await prisma.subscriber.findUnique({ where: { unsubscribeToken: token } });
  if (!sub) throw new HttpError(404, 'Link de cancelamento inválido ou expirado.');
  if (!sub.unsubscribedAt) await prisma.subscriber.update({ where: { id: sub.id }, data: { unsubscribedAt: new Date() } });
  res.json({ ok: true, email: sub.email });
}));

/* ---------- editions (campaigns) */
const itemRef = z.object({ kind: z.enum(['article', 'news', 'event']), id: z.string().min(1) });
const campaignInput = z.object({
  subject: z.string().trim().min(3, 'Informe o assunto.').max(150),
  intro: z.string().max(5000).default(''),
  items: z.array(itemRef).max(20).default([]),
});

/** Turn the selected references into e-mail cards (skipping what is no longer public). */
async function resolveItems(refs: z.infer<typeof itemRef>[]): Promise<NewsletterItem[]> {
  const ids = (k: string) => refs.filter((r) => r.kind === k).map((r) => r.id);
  const [a, n, e] = await Promise.all([
    prisma.article.findMany({ where: { id: { in: ids('article') }, ...liveWhere() }, select: { id: true, slug: true, title: true, excerpt: true, readingTime: true } }),
    prisma.news.findMany({ where: { id: { in: ids('news') }, ...liveWhere() }, select: { id: true, slug: true, title: true, excerpt: true } }),
    prisma.event.findMany({ where: { id: { in: ids('event') } }, select: { id: true, slug: true, title: true, summary: true, startsAt: true } }),
  ]);
  const map = new Map<string, NewsletterItem>([
    ...a.map((x) => [`article:${x.id}`, { kind: 'article', title: x.title, summary: x.excerpt, url: `${env.appUrl}/artigos/${x.slug}`, meta: x.readingTime ? `${x.readingTime} min de leitura` : undefined }] as const),
    ...n.map((x) => [`news:${x.id}`, { kind: 'news', title: x.title, summary: x.excerpt, url: `${env.appUrl}/noticias/${x.slug}` }] as const),
    ...e.map((x) => [`event:${x.id}`, { kind: 'event', title: x.title, summary: x.summary, url: `${env.appUrl}/eventos/${x.slug}`, meta: x.startsAt.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', timeZone: 'America/Fortaleza' }) }] as const),
  ] as [string, NewsletterItem][]);
  return refs.map((r) => map.get(`${r.kind}:${r.id}`)).filter((x): x is NewsletterItem => !!x);
}

newsletterRouter.get('/campaigns', ah(async (req, res) => {
  requirePerm(req, 'newsletter:send');
  res.json((await prisma.newsletterCampaign.findMany({ orderBy: { createdAt: 'desc' } })).map(clean));
}));

newsletterRouter.post('/campaigns', ah(async (req, res) => {
  const user = requirePerm(req, 'newsletter:send');
  const input = campaignInput.parse(req.body);
  res.status(201).json(clean(await prisma.newsletterCampaign.create({ data: { ...input, createdById: user.id } })));
}));

newsletterRouter.patch('/campaigns/:id', ah(async (req, res) => {
  requirePerm(req, 'newsletter:send');
  const c = await prisma.newsletterCampaign.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound();
  if (c.status !== 'draft') throw new HttpError(409, 'Edições já enviadas não podem ser alteradas.');
  const input = campaignInput.partial().parse(req.body);
  res.json(clean(await prisma.newsletterCampaign.update({ where: { id: c.id }, data: input })));
}));

newsletterRouter.delete('/campaigns/:id', ah(async (req, res) => {
  requirePerm(req, 'newsletter:send');
  const c = await prisma.newsletterCampaign.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound();
  if (c.status === 'sending') throw new HttpError(409, 'Aguarde o fim do envio.');
  await prisma.newsletterCampaign.delete({ where: { id: c.id } });
  res.status(204).end();
}));

/** Rendered e-mail, for the preview in the panel. */
newsletterRouter.get('/campaigns/:id/preview', ah(async (req, res) => {
  requirePerm(req, 'newsletter:send');
  const c = await prisma.newsletterCampaign.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound();
  const settings = await getSettings();
  const mail = newsletterMail({ to: 'assinante@exemplo.com', subject: c.subject, intro: c.intro, items: await resolveItems(c.items as never), unsubscribeUrl: unsubscribeUrl('exemplo'), site: settings?.name });
  res.json({ subject: mail.subject, html: mail.html, text: mail.text });
}));

/** Test send to the person writing it. */
newsletterRouter.post('/campaigns/:id/test', ah(async (req, res) => {
  const user = requirePerm(req, 'newsletter:send');
  const c = await prisma.newsletterCampaign.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound();
  const settings = await getSettings();
  const mail = newsletterMail({ to: user.email, subject: `[Teste] ${c.subject}`, intro: c.intro, items: await resolveItems(c.items as never), unsubscribeUrl: unsubscribeUrl('teste'), site: settings?.name });
  await sendMail(mail);
  res.json({ ok: true, message: `Teste enviado para ${user.email}.`, preview: preview(mail) });
}));

/** Send to every active subscriber (runs in the background; the panel follows the counters). */
newsletterRouter.post('/campaigns/:id/send', ah(async (req, res) => {
  requirePerm(req, 'newsletter:send');
  const settings = await getSettings();
  if (settings && !settings.newsletterEnabled) throw new HttpError(403, 'Ative a newsletter em Configurações antes de enviar.');
  // atomic draft → sending: a double click cannot send twice
  const { count } = await prisma.newsletterCampaign.updateMany({ where: { id: req.params.id, status: 'draft' }, data: { status: 'sending', sentCount: 0, failedCount: 0 } });
  if (!count) throw new HttpError(409, 'Esta edição já foi enviada ou está sendo enviada.');
  const c = (await prisma.newsletterCampaign.findUnique({ where: { id: req.params.id } }))!;
  const subs = await prisma.subscriber.findMany({ where: { unsubscribedAt: null }, select: { email: true, unsubscribeToken: true } });
  await prisma.newsletterCampaign.update({ where: { id: c.id }, data: { recipients: subs.length } });
  const items = await resolveItems(c.items as never);
  const job = deliver(c.id, c.subject, c.intro, items, subs, settings?.name);
  if (env.nodeEnv === 'test') await job; // deterministic in the tests
  res.status(202).json({ ok: true, recipients: subs.length, message: `Enviando para ${subs.length} inscrito(s).` });
}));

async function deliver(id: string, subject: string, intro: string, items: NewsletterItem[], subs: { email: string; unsubscribeToken: string }[], site?: string) {
  let sent = 0;
  let failed = 0;
  for (const [i, s] of subs.entries()) {
    try {
      await sendMail(newsletterMail({ to: s.email, subject, intro, items, unsubscribeUrl: unsubscribeUrl(s.unsubscribeToken), site }));
      sent++;
    } catch (e) {
      failed++;
      console.error(`[newsletter] falha para ${s.email}:`, (e as Error).message);
    }
    if (i % 20 === 19) await prisma.newsletterCampaign.update({ where: { id }, data: { sentCount: sent, failedCount: failed } });
  }
  await prisma.newsletterCampaign.update({ where: { id }, data: { status: sent === 0 && failed > 0 ? 'failed' : 'sent', sentCount: sent, failedCount: failed, sentAt: new Date() } });
}

/* ================================================================ subscribers */
export const subscribersRouter = Router();
subscribersRouter.get('/', ah(async (req, res) => {
  requirePerm(req, 'users:view');
  res.json((await prisma.subscriber.findMany({ orderBy: { createdAt: 'desc' } })).map(({ unsubscribeToken: _t, ...s }) => clean(s)));
}));
subscribersRouter.delete('/:id', ah(async (req, res) => {
  requirePerm(req, 'newsletter:send');
  await prisma.subscriber.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));
// the signed-in person's own subscription (profile page)
subscribersRouter.get('/me', ah(async (req, res) => {
  const user = requireAuth(req);
  const s = await prisma.subscriber.findUnique({ where: { email: user.email } });
  res.json({ subscribed: !!s && !s.unsubscribedAt });
}));
