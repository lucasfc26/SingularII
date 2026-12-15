/**
 * Vagas: internships, scholarships, research projects, scientific initiation…
 * API mode uses /api/opportunities; demo mode applies the same rules in localStorage.
 */
import type { ApplicationStatus, Opportunity, OpportunityApplication, User } from '@/types';
import { db, personRefOf } from './index';
import { ApiError, API_MODE, request } from './http';
import { emitChange } from './store';
import { session } from './session';
import { matches } from './query';
import { can, defaultFeatures, isAdminRole } from '@/utils/permissions';
import { acceptingApplications, APPLICATION_MESSAGE_MAX, APPLICATION_STATUS, OPPORTUNITY_KINDS, OPPORTUNITY_LEVELS } from '@/utils/opportunities';
import { sectionEnabled } from '@/utils/sections';
import { slugify, uid } from '@/utils/format';

/** What the panel form sends. */
export type OpportunityInput = Pick<Opportunity, 'title' | 'kind' | 'summary' | 'description' | 'organization' | 'levels' | 'tags' | 'modality' | 'location' | 'stipend' | 'workload' | 'applicationPrompt' | 'status'> & {
  vacancies?: number | null;
  deadline?: string | null;
  externalUrl?: string | null;
};

export interface OpportunityFilters {
  q?: string;
  kind?: string;
  level?: string;
  /** open: only vacancies taking applications */
  only?: 'open' | 'all';
}

const CHANGE = 'opportunities';
const me = () => session.get();
const requireUser = () => {
  const s = me();
  if (!s.userId) throw new ApiError('Entre na sua conta para continuar.', 401);
  return s as { userId: string; role: NonNullable<ReturnType<typeof me>['role']> };
};

/** Demo: grants of the signed-in role (the superadmin can change them in "Equipe e permissões"). */
async function demoCanManageOpportunities() {
  const role = me().role;
  if (!role) return false;
  if (role === 'superadmin') return true;
  const row = (await db.roleFeatures.list()).find((r) => r.id === role);
  return can(row ? row.features : defaultFeatures(role), 'opportunities:manage');
}
const demoManages = async (o: Pick<Opportunity, 'createdById'>) =>
  (await demoCanManageOpportunities()) && (isAdminRole(me().role) || (!!me().userId && o.createdById === me().userId));

/** Demo: the page is switched off for visitors (the team keeps the panel). */
async function demoAssertEnabled() {
  const role = me().role;
  if (role && role !== 'leitor') return;
  if (!sectionEnabled(await db.settings.get('settings'), 'opportunities')) throw new ApiError('Página não encontrada', 404);
}

function validate(i: Partial<OpportunityInput>) {
  if (i.title !== undefined && (i.title.trim().length < 3 || i.title.length > 160)) throw new ApiError('Informe um título de 3 a 160 caracteres.', 400);
  if (i.kind !== undefined && !OPPORTUNITY_KINDS.includes(i.kind)) throw new ApiError('Escolha o tipo da vaga.', 400);
  if (i.levels?.some((l) => !OPPORTUNITY_LEVELS.includes(l))) throw new ApiError('Nível inválido.', 400);
  if (i.tags && i.tags.length > 12) throw new ApiError('Use até 12 tags.', 400);
  if (i.summary && i.summary.length > 400) throw new ApiError('Use até 400 caracteres no resumo.', 400);
  if (i.vacancies != null && (!Number.isInteger(i.vacancies) || i.vacancies < 1)) throw new ApiError('Informe ao menos 1 vaga.', 400);
  if (i.externalUrl && !/^https?:\/\/\S+\.\S+/i.test(i.externalUrl)) throw new ApiError('O link do edital deve começar com https://', 400);
}

function applyFilters(items: Opportunity[], f: OpportunityFilters = {}) {
  return items.filter((o) =>
    (!f.kind || o.kind === f.kind)
    && (!f.level || o.levels.includes(f.level as never))
    && (f.only !== 'open' || o.accepting)
    && matches(f.q, o.title, o.summary, o.organization, o.tags, o.responsible?.name));
}

/** Open ones first (closest deadline first), then the closed ones (most recent first). */
const byRelevance = (a: Opportunity, b: Opportunity) => {
  if (!!a.accepting !== !!b.accepting) return a.accepting ? -1 : 1;
  if (a.accepting && a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
  if (a.accepting && (a.deadline || b.deadline)) return a.deadline ? -1 : 1;
  return b.createdAt.localeCompare(a.createdAt);
};

async function demoPresent(rows: Opportunity[]): Promise<Opportunity[]> {
  const [users, apps] = await Promise.all([db.users.list(), db.opportunityApplications.list()]);
  const out: Opportunity[] = [];
  for (const o of rows) {
    const u = users.find((x) => x.id === o.createdById);
    const managing = await demoManages(o);
    out.push({
      ...o,
      accepting: acceptingApplications(o),
      responsible: u && { id: u.id, name: u.name, hue: u.hue, avatar: u.avatar, position: u.position, affiliation: u.affiliation, handle: personRefOf(u).handle, tag: personRefOf(u).tag },
      ...(managing ? { canManage: true, applicationsCount: apps.filter((a) => a.opportunityId === o.id && a.status !== 'withdrawn').length } : { canManage: undefined, applicationsCount: undefined }),
    });
  }
  return out;
}

async function demoVisible() {
  const s = me();
  const all = await db.opportunities.list();
  if (isAdminRole(s.role)) return all;
  const manager = await demoCanManageOpportunities();
  return all.filter((o) => o.status !== 'draft' || (manager && o.createdById === s.userId));
}

async function demoUniqueSlug(title: string, exceptId?: string) {
  const all = await db.opportunities.list();
  const base = slugify(title).slice(0, 60) || 'vaga';
  for (let i = 0; ; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    const hit = all.find((o) => o.slug === slug);
    if (!hit || hit.id === exceptId) return slug;
  }
}

async function demoNotify(userId: string, kind: 'opportunity_application' | 'opportunity_status', title: string, body: string, link: string) {
  await db.notifications.create({ id: uid('ntf'), userId, actorId: me().userId, kind, title, body, link, readAt: null, createdAt: new Date().toISOString() });
  emitChange('notifications');
}

const clean = (i: Partial<OpportunityInput>): Partial<OpportunityInput> => ({
  ...i,
  ...(i.title !== undefined && { title: i.title.trim() }),
  ...(i.tags !== undefined && { tags: [...new Set(i.tags.map((t) => t.trim()).filter(Boolean))] }),
  ...(i.externalUrl !== undefined && { externalUrl: i.externalUrl?.trim() || null }),
});

export const opportunitiesService = {
  /** Vacancies visible to the signed-in person (drafts only for their author and admins). */
  async list(filters: OpportunityFilters = {}): Promise<Opportunity[]> {
    const rows = API_MODE ? await request<Opportunity[]>('/opportunities') : await (async () => {
      await demoAssertEnabled();
      return demoPresent(await demoVisible());
    })();
    return applyFilters(rows, filters).sort(byRelevance);
  },
  /** Vacancies the signed-in person manages (panel). */
  async managed(): Promise<Opportunity[]> {
    const rows = API_MODE ? await request<Opportunity[]>('/opportunities') : await demoPresent(await demoVisible());
    return rows.filter((o) => o.canManage).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async get(idOrSlug: string): Promise<Opportunity> {
    if (API_MODE) return request<Opportunity>(`/opportunities/${encodeURIComponent(idOrSlug)}`);
    await demoAssertEnabled();
    const o = (await demoVisible()).find((x) => x.id === idOrSlug || x.slug === idOrSlug);
    if (!o) throw new ApiError('Vaga não encontrada.', 404);
    return (await demoPresent([o]))[0]!;
  },
  async create(input: OpportunityInput): Promise<Opportunity> {
    validate(input);
    const body = clean(input);
    if (API_MODE) {
      const o = await request<Opportunity>('/opportunities', { method: 'POST', body });
      emitChange(CHANGE);
      return o;
    }
    const s = requireUser();
    if (!(await demoCanManageOpportunities())) throw new ApiError('Você não tem permissão para esta ação.', 403);
    const now = new Date().toISOString();
    const defaults: Omit<OpportunityInput, 'title' | 'kind'> = { summary: '', description: '', organization: '', levels: [], tags: [], modality: 'presencial', location: '', stipend: '', workload: '', applicationPrompt: '', status: 'open' };
    const o = await db.opportunities.create({
      ...defaults, ...(body as OpportunityInput), id: uid('opp'), slug: await demoUniqueSlug(input.title), createdById: s.userId, createdAt: now, updatedAt: now,
    });
    emitChange(CHANGE);
    return (await demoPresent([o]))[0]!;
  },
  async update(id: string, patch: Partial<OpportunityInput>): Promise<Opportunity> {
    validate(patch);
    const body = clean(patch);
    if (API_MODE) {
      const o = await request<Opportunity>(`/opportunities/${id}`, { method: 'PATCH', body });
      emitChange(CHANGE);
      return o;
    }
    requireUser();
    const cur = await db.opportunities.get(id);
    if (!(await demoManages(cur))) throw new ApiError('Você só pode alterar vagas criadas por você.', 403);
    const slug = body.title && body.title !== cur.title ? await demoUniqueSlug(body.title, id) : cur.slug;
    const o = await db.opportunities.update(id, { ...(body as Partial<Opportunity>), slug, updatedAt: new Date().toISOString() });
    emitChange(CHANGE);
    return (await demoPresent([o]))[0]!;
  },
  async remove(id: string) {
    if (API_MODE) {
      await request<void>(`/opportunities/${id}`, { method: 'DELETE' });
      emitChange(CHANGE);
      return;
    }
    const cur = await db.opportunities.get(id);
    if (!(await demoManages(cur))) throw new ApiError('Você só pode excluir vagas criadas por você.', 403);
    await db.opportunities.remove(id);
    for (const a of (await db.opportunityApplications.list()).filter((x) => x.opportunityId === id)) await db.opportunityApplications.remove(a.id);
    emitChange(CHANGE);
  },

  /* ------------------------------------------------------------ applications */
  /** A signed-in person applies with a message to the person responsible. */
  async apply(opportunityId: string, message: string): Promise<OpportunityApplication> {
    const text = message.trim();
    if (text.length > APPLICATION_MESSAGE_MAX) throw new ApiError(`Use até ${APPLICATION_MESSAGE_MAX} caracteres na mensagem.`, 400);
    if (API_MODE) {
      const a = await request<OpportunityApplication>(`/opportunities/${opportunityId}/applications`, { method: 'POST', body: { message: text } });
      emitChange(CHANGE);
      return a;
    }
    const s = requireUser();
    await demoAssertEnabled();
    const o = (await db.opportunities.list()).find((x) => x.id === opportunityId && x.status !== 'draft');
    if (!o) throw new ApiError('Vaga não encontrada.', 404);
    if (!acceptingApplications(o)) throw new ApiError('As inscrições para esta vaga estão encerradas.', 409);
    if (o.createdById === s.userId) throw new ApiError('Você é o responsável por esta vaga.', 409);
    const user: User = await db.users.get(s.userId);
    const existing = (await db.opportunityApplications.list()).find((a) => a.opportunityId === o.id && a.userId === s.userId);
    if (existing && existing.status !== 'withdrawn') throw new ApiError('Você já se inscreveu nesta vaga.', 409);
    const now = new Date().toISOString();
    const fields = { name: user.name, email: user.email, message: text, status: 'pending' as const, createdAt: now, updatedAt: now };
    const app = existing
      ? await db.opportunityApplications.update(existing.id, fields)
      : await db.opportunityApplications.create({ id: uid('app'), opportunityId: o.id, userId: s.userId, ...fields });
    if (o.createdById) await demoNotify(o.createdById, 'opportunity_application', `${user.name} se inscreveu na sua vaga`, `${o.title}${text ? `: “${text.slice(0, 140)}${text.length > 140 ? '…' : ''}”` : ''}`, '/admin/vagas');
    emitChange(CHANGE);
    return app;
  },
  /** The signed-in person's applications. */
  async mine(): Promise<OpportunityApplication[]> {
    if (API_MODE) return request<OpportunityApplication[]>('/opportunities/applications/mine');
    const s = me();
    if (!s.userId) return [];
    const [apps, opps] = await Promise.all([db.opportunityApplications.list(), db.opportunities.list()]);
    return apps
      .filter((a) => a.userId === s.userId)
      .flatMap((a) => {
        const o = opps.find((x) => x.id === a.opportunityId);
        return o ? [{ ...a, opportunity: { id: o.id, slug: o.slug, title: o.title, kind: o.kind, status: o.status, deadline: o.deadline, organization: o.organization } }] : [];
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async withdraw(applicationId: string) {
    if (API_MODE) {
      await request(`/opportunities/applications/${applicationId}/withdraw`, { method: 'POST' });
      emitChange(CHANGE);
      return;
    }
    const s = requireUser();
    const a = await db.opportunityApplications.get(applicationId);
    if (a.userId !== s.userId) throw new ApiError('Não encontrado', 404);
    await db.opportunityApplications.update(a.id, { status: 'withdrawn', updatedAt: new Date().toISOString() });
    emitChange(CHANGE);
  },
  /** Applications of one vacancy (its author or an admin). */
  async applications(opportunityId: string): Promise<OpportunityApplication[]> {
    if (API_MODE) return request<OpportunityApplication[]>(`/opportunities/${opportunityId}/applications`);
    const o = await db.opportunities.get(opportunityId);
    if (!(await demoManages(o))) throw new ApiError('Só a pessoa responsável pela vaga (ou um administrador) vê as inscrições.', 403);
    const users = await db.users.list();
    return (await db.opportunityApplications.list())
      .filter((a) => a.opportunityId === opportunityId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((a) => {
        const u = users.find((x) => x.id === a.userId);
        return { ...a, user: u && { id: u.id, name: u.name, hue: u.hue, avatar: u.avatar, email: u.email, position: u.position, affiliation: u.affiliation, handle: personRefOf(u).handle, tag: personRefOf(u).tag } };
      });
  },
  /** The person responsible moves an application along (the applicant is notified). */
  async setStatus(applicationId: string, status: Exclude<ApplicationStatus, 'withdrawn'>) {
    if (API_MODE) {
      const a = await request<OpportunityApplication>(`/opportunities/applications/${applicationId}`, { method: 'PATCH', body: { status } });
      emitChange(CHANGE);
      return a;
    }
    const a = await db.opportunityApplications.get(applicationId);
    const o = await db.opportunities.get(a.opportunityId);
    if (!(await demoManages(o))) throw new ApiError('Só a pessoa responsável pela vaga (ou um administrador) avalia as inscrições.', 403);
    if (a.status === 'withdrawn') throw new ApiError('O candidato cancelou esta inscrição.', 409);
    const updated = await db.opportunityApplications.update(a.id, { status, updatedAt: new Date().toISOString() });
    if (status !== a.status && a.userId !== me().userId) await demoNotify(a.userId, 'opportunity_status', `Sua inscrição: ${APPLICATION_STATUS[status].label}`, o.title, `/vagas/${o.slug}`);
    emitChange(CHANGE);
    return updated;
  },
};
