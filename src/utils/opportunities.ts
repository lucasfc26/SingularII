import type { ApplicationStatus, Opportunity, OpportunityKind, OpportunityLevel, OpportunityModality } from '@/types';

export const OPPORTUNITY_KIND_LABEL: Record<OpportunityKind, string> = {
  estagio: 'Estágio',
  bolsa: 'Bolsa',
  projeto: 'Projeto de pesquisa',
  iniciacao_cientifica: 'Iniciação científica',
  monitoria: 'Monitoria',
  outro: 'Outra oportunidade',
};

/** Academic level sought (the tags shown on each vacancy). */
export const OPPORTUNITY_LEVEL_LABEL: Record<OpportunityLevel, string> = {
  ensino_medio: 'Ensino médio',
  graduacao: 'Graduação',
  mestrado: 'Mestrado',
  doutorado: 'Doutorado',
  pos_doutorado: 'Pós-doutorado',
};
export const OPPORTUNITY_LEVELS = Object.keys(OPPORTUNITY_LEVEL_LABEL) as OpportunityLevel[];
export const OPPORTUNITY_KINDS = Object.keys(OPPORTUNITY_KIND_LABEL) as OpportunityKind[];

export const MODALITY_LABEL: Record<OpportunityModality, string> = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido' };

export const APPLICATION_STATUS: Record<ApplicationStatus, { label: string; tone: 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'secondary' }> = {
  pending: { label: 'Recebida', tone: 'primary' },
  reviewing: { label: 'Em análise', tone: 'warning' },
  accepted: { label: 'Aprovada', tone: 'success' },
  rejected: { label: 'Não selecionada', tone: 'danger' },
  withdrawn: { label: 'Cancelada', tone: 'neutral' },
};

export const APPLICATION_MESSAGE_MAX = 3000;

/** Applications are accepted while the vacancy is open and the deadline has not passed. */
export const acceptingApplications = (o: Pick<Opportunity, 'status' | 'deadline'>, now = new Date()) =>
  o.status === 'open' && (!o.deadline || new Date(o.deadline) >= now);

/** Short state for badges: open, closing soon, closed, draft. */
export function opportunityState(o: Pick<Opportunity, 'status' | 'deadline'>, now = new Date()) {
  if (o.status === 'draft') return { label: 'Rascunho', tone: 'warning' as const };
  if (!acceptingApplications(o, now)) return { label: 'Encerrada', tone: 'neutral' as const };
  if (o.deadline && new Date(o.deadline).getTime() - now.getTime() < 7 * 86_400_000) return { label: 'Encerra em breve', tone: 'warning' as const };
  return { label: 'Inscrições abertas', tone: 'success' as const };
}
