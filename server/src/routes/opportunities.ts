/**
 * Vagas: internships, scholarships, research projects, scientific initiation…
 * The team publishes them; signed-in people apply with a message to the person
 * responsible, who follows the applications in the panel.
 */
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Opportunity, OpportunityApplication } from '@prisma/client';
import { prisma } from '../db.js';
import { ah, forbidden, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm, type AuthUser } from '../lib/auth.js';
import { can, canManage, isAdmin, isStaff } from '../lib/permissions.js';
import { clean } from '../lib/serialize.js';
import { getSettings } from '../lib/settings.js';
import { createLimiter } from '../lib/rateLimit.js';
import { slugify } from './content.js';

export const OPPORTUNITY_KINDS = ['estagio', 'bolsa', 'projeto', 'iniciacao_cientifica', 'monitoria', 'outro'] as const;
export const OPPORTUNITY_LEVELS = ['ensino_medio', 'graduacao', 'mestrado', 'doutorado', 'pos_doutorado'] as const;
export const APPLICATION_STATUSES = ['pending', 'reviewing', 'accepted', 'rejected', 'withdrawn'] as const;
const MESSAGE_MAX = 3000;

/** Applications are accepted while the vacancy is open and the deadline has not passed. */
export const acceptingApplications = (o: Pick<Opportunity, 'status' | 'deadline'>, now = new Date()) =>
  o.status === 'open' && (!o.deadline || o.deadline >= now);

const optionalText = (max: number) => z.string().trim().max(max, `Use até ${max} caracteres.`);
const input = z.object({
  title: z.string().trim().min(3, 'Informe o título da vaga.').max(160, 'Use até 160 caracteres no título.'),
  kind: z.enum(OPPORTUNITY_KINDS, { errorMap: () => ({ message: 'Escolha o tipo da vaga.' }) }),
  summary: optionalText(400).default(''),
  description: optionalText(12000).default(''),
  organization: optionalText(160).default(''),
  levels: z.array(z.enum(OPPORTUNITY_LEVELS)).max(OPPORTUNITY_LEVELS.length).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(12, 'Use até 12 tags.').default([]),
  modality: z.enum(['presencial', 'remoto', 'hibrido']).default('presencial'),
  location: optionalText(160).default(''),
  stipend: optionalText(120).default(''),
  workload: optionalText(120).default(''),
  vacancies: z.number().int().min(1, 'Informe ao menos 1 vaga.').max(1000).nullable().optional(),
  deadline: z.coerce.date().nullable().optional(),
  externalUrl: z.string().trim().max(500).refine((v) => !v || /^https?:\/\/\S+\.\S+/i.test(v), 'O link do edital deve começar com https://').nullable().optional(),
  applicationPrompt: optionalText(300).default(''),
  status: z.enum(['draft', 'open', 'closed']).default('open'),
});

type Row = Opportunity & { _count?: { applications: number } };
const responsibleSelect = { id: true, name: true, hue: true, avatar: true, handle: true, tag: true, position: true, affiliation: true } as const;

/** Who may see and manage a vacancy's applications: its author, or an admin. */
const manages = (user: AuthUser | undefined, o: Pick<Opportunity, 'createdById'>) => !!user && can(user.role, 'opportunities:manage') && canManage(user, o);

async function present(rows: Row[], user?: AuthUser) {
  const ids = [...new Set(rows.map((r) => r.createdById).filter((x): x is string => !!x))];
  const people = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: responsibleSelect })).map((u) => [u.id, clean(u)]));
  const now = new Date();
  return rows.map(({ _count, ...o }) => ({
    ...clean(o as unknown as Record<string, unknown>),
    accepting: acceptingApplications(o, now),
    responsible: o.createdById ? people.get(o.createdById) : undefined,
    // only whoever manages the vacancy sees how many applied
    ...(manages(user, o) && { applicationsCount: _count?.applications ?? 0, canManage: true }),
  }));
}

/** Who sees what: drafts only for their author (and admins). */
const visibleWhere = (user?: AuthUser) => {
  if (user && isAdmin(user.role)) return {};
  if (user && can(user.role, 'opportunities:manage')) return { OR: [{ status: { not: 'draft' } }, { createdById: user.id }] };
  return { status: { not: 'draft' } };
};

async function uniqueSlug(title: string, exceptId?: string) {
  const base = slugify(title) || 'vaga';
  for (let i = 0; ; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    const hit = await prisma.opportunity.findUnique({ where: { slug }, select: { id: true } });
    if (!hit || hit.id === exceptId) return slug;
  }
}

async function findOpportunity(idOrSlug: string) {
  return prisma.opportunity.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] }, include: { _count: { select: { applications: { where: { status: { not: 'withdrawn' } } } } } } });
}

const notify = (userId: string, actorId: string, kind: string, title: string, body: string, link: string) =>
  prisma.notification.create({ data: { userId, actorId, kind, title, body, link } }).catch((e) => console.error('[vagas] notificação não criada:', (e as Error).message));

const STATUS_LABEL: Record<string, string> = { pending: 'Recebida', reviewing: 'Em análise', accepted: 'Aprovada', rejected: 'Não selecionada', withdrawn: 'Cancelada' };

export const opportunitiesRouter = Router();

/** The page is switched off by the superadmin: it does not exist for visitors (the team keeps the panel). */
opportunitiesRouter.use(ah(async (req: Request, _res: Response, next: NextFunction) => {
  const s = await getSettings();
  if (s && !s.opportunitiesEnabled && !isStaff(req.user?.role)) throw notFound('Página não encontrada');
  next();
}));

opportunitiesRouter.get('/', ah(async (req, res) => {
  const rows = await prisma.opportunity.findMany({
    where: visibleWhere(req.user),
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { applications: { where: { status: { not: 'withdrawn' } } } } } },
  });
  res.json(await present(rows, req.user));
}));

/** The signed-in person's applications, with the vacancy they belong to. */
opportunitiesRouter.get('/applications/mine', ah(async (req, res) => {
  const user = requireAuth(req);
  const rows = await prisma.opportunityApplication.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    include: { opportunity: { select: { id: true, slug: true, title: true, kind: true, status: true, deadline: true, organization: true } } },
  });
  res.json(rows.map((r) => clean({ ...r, opportunity: clean(r.opportunity) } as unknown as Record<string, unknown>)));
}));

/** The person responsible moves an application along (the applicant is notified). */
opportunitiesRouter.patch('/applications/:id', ah(async (req, res) => {
  const user = requirePerm(req, 'opportunities:manage');
  const { status } = z.object({ status: z.enum(['pending', 'reviewing', 'accepted', 'rejected']) }).parse(req.body);
  const app = await prisma.opportunityApplication.findUnique({ where: { id: req.params.id }, include: { opportunity: true } });
  if (!app) throw notFound();
  if (!manages(user, app.opportunity)) throw forbidden('Só a pessoa responsável pela vaga (ou um administrador) avalia as inscrições.');
  if (app.status === 'withdrawn') throw new HttpError(409, 'O candidato cancelou esta inscrição.');
  const updated = await prisma.opportunityApplication.update({ where: { id: app.id }, data: { status } });
  if (status !== app.status && app.userId !== user.id) {
    await notify(app.userId, user.id, 'opportunity_status', `Sua inscrição: ${STATUS_LABEL[status]}`, app.opportunity.title, `/vagas/${app.opportunity.slug}`);
  }
  res.json(clean(updated));
}));

/** The applicant cancels their own application. */
opportunitiesRouter.post('/applications/:id/withdraw', ah(async (req, res) => {
  const user = requireAuth(req);
  const app = await prisma.opportunityApplication.findUnique({ where: { id: req.params.id } });
  if (!app || app.userId !== user.id) throw notFound();
  res.json(clean(await prisma.opportunityApplication.update({ where: { id: app.id }, data: { status: 'withdrawn' } })));
}));

opportunitiesRouter.get('/:id', ah(async (req, res) => {
  const o = await findOpportunity(req.params.id);
  if (!o) throw notFound('Vaga não encontrada.');
  const visible = o.status !== 'draft' || (!!req.user && (isAdmin(req.user.role) || (o.createdById === req.user.id && can(req.user.role, 'opportunities:manage'))));
  if (!visible) throw notFound('Vaga não encontrada.');
  res.json((await present([o], req.user))[0]);
}));

opportunitiesRouter.post('/', ah(async (req, res) => {
  const user = requirePerm(req, 'opportunities:manage');
  const data = input.parse(req.body);
  const row = await prisma.opportunity.create({ data: { ...data, slug: await uniqueSlug(data.title), createdById: user.id } });
  res.status(201).json((await present([row], user))[0]);
}));

opportunitiesRouter.patch('/:id', ah(async (req, res) => {
  const user = requirePerm(req, 'opportunities:manage');
  const o = await prisma.opportunity.findUnique({ where: { id: req.params.id } });
  if (!o) throw notFound();
  if (!canManage(user, o)) throw forbidden('Você só pode alterar vagas criadas por você.');
  // undefined = keep; the partial schema must not fill in defaults
  const data = input.partial().parse(req.body);
  for (const k of Object.keys(data) as (keyof typeof data)[]) if (!(k in (req.body ?? {}))) delete data[k];
  const row = await prisma.opportunity.update({
    where: { id: o.id },
    data: { ...data, ...(data.title && data.title !== o.title && { slug: await uniqueSlug(data.title, o.id) }) },
    include: { _count: { select: { applications: { where: { status: { not: 'withdrawn' } } } } } },
  });
  res.json((await present([row], user))[0]);
}));

opportunitiesRouter.delete('/:id', ah(async (req, res) => {
  const user = requirePerm(req, 'opportunities:manage');
  const o = await prisma.opportunity.findUnique({ where: { id: req.params.id } });
  if (!o) throw notFound();
  if (!canManage(user, o)) throw forbidden('Você só pode excluir vagas criadas por você.');
  await prisma.opportunity.delete({ where: { id: o.id } });
  res.status(204).end();
}));

/** Applications of one vacancy (its author or an admin). */
opportunitiesRouter.get('/:id/applications', ah(async (req, res) => {
  const user = requirePerm(req, 'opportunities:manage');
  const o = await prisma.opportunity.findUnique({ where: { id: req.params.id } });
  if (!o) throw notFound();
  if (!manages(user, o)) throw forbidden('Só a pessoa responsável pela vaga (ou um administrador) vê as inscrições.');
  const rows = await prisma.opportunityApplication.findMany({ where: { opportunityId: o.id }, orderBy: { createdAt: 'asc' } });
  const people = new Map((await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { ...responsibleSelect, email: true } })).map((u) => [u.id, clean(u)]));
  res.json(rows.map((r) => ({ ...clean(r), user: people.get(r.userId) })));
}));

const applyLimiter = createLimiter(20, 60 * 60_000);

/** A signed-in person applies (or re-applies after cancelling) with a message to the person responsible. */
opportunitiesRouter.post('/:id/applications', ah(async (req, res) => {
  const user = requireAuth(req);
  if (!applyLimiter(`apply:${user.id}`).ok) throw new HttpError(429, 'Muitas inscrições em pouco tempo. Tente de novo mais tarde.');
  const { message } = z.object({ message: z.string().trim().max(MESSAGE_MAX, `Use até ${MESSAGE_MAX} caracteres na mensagem.`).default('') }).parse(req.body ?? {});
  const o = await prisma.opportunity.findUnique({ where: { id: req.params.id } });
  if (!o || o.status === 'draft') throw notFound('Vaga não encontrada.');
  if (!acceptingApplications(o)) throw new HttpError(409, 'As inscrições para esta vaga estão encerradas.');
  if (o.createdById === user.id) throw new HttpError(409, 'Você é o responsável por esta vaga.');
  const existing = await prisma.opportunityApplication.findUnique({ where: { opportunityId_userId: { opportunityId: o.id, userId: user.id } } });
  if (existing && existing.status !== 'withdrawn') throw new HttpError(409, 'Você já se inscreveu nesta vaga.');
  const data = { name: user.name, email: user.email, message, status: 'pending' };
  const app: OpportunityApplication = existing
    ? await prisma.opportunityApplication.update({ where: { id: existing.id }, data: { ...data, createdAt: new Date() } })
    : await prisma.opportunityApplication.create({ data: { ...data, opportunityId: o.id, userId: user.id } });
  if (o.createdById) {
    await notify(o.createdById, user.id, 'opportunity_application', `${user.name} se inscreveu na sua vaga`, `${o.title}${message ? `: “${message.slice(0, 140)}${message.length > 140 ? '…' : ''}”` : ''}`, '/admin/vagas');
  }
  res.status(201).json(clean(app));
}));
