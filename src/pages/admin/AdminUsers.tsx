import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, ExternalLink, KeyRound, MailWarning, Mic, PenLine, Plus, Search, UserPlus } from 'lucide-react';
import type { AccountStatus, Role, User } from '@/types';
import { db, eventsService, personRefOf, profileOf, profilesService, usersService, type MailPreview } from '@/services';
import { ProfileEditor } from '@/components/admin/ProfileEditor';
import { hasRealEmail, personTo } from '@/utils/people';
import { cn } from '@/utils/cn';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useTopics } from '@/hooks/useTaxonomy';
import { AdminPageHeader, NoPermission, Table, Td, Th } from '@/components/admin/AdminUI';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Switch } from '@/components/ui/Form';
import { EmailField, MailPreviewNotice } from '@/components/auth/AuthFields';
import { emailError } from '@/utils/validation';
import { Avatar } from '@/components/ui/Misc';
import { AvatarUpload } from '@/components/ui/AvatarUpload';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { formatDate, relativeTime } from '@/utils/format';
import { ADMIN_ROLES, ROLE_LABEL } from '@/utils/permissions';

export const AccountBadge = ({ s }: { s: AccountStatus }) => (s === 'active' ? <Badge tone="success" dot>Ativa</Badge> : s === 'pending' ? <Badge tone="warning" dot>Pendente</Badge> : <Badge tone="danger" dot>Suspensa</Badge>);

/** E-mail to show: profile-only accounts without an e-mail have a placeholder address. */
const shownEmail = (u: User) => (hasRealEmail(u.email) ? u.email : undefined);
type Category = '' | 'author' | 'speaker' | Role;
/** Tabs of the list: categories (author/speaker) and then each role, most common first. */
const ROLE_TABS: { role: Role; label: string }[] = [
  { role: 'leitor', label: 'Leitores' },
  { role: 'colaborador', label: 'Colaboradores' },
  { role: 'editor', label: 'Editores' },
  { role: 'admin', label: 'Administradores' },
  { role: 'superadmin', label: 'Superadministradores' },
];

export const CategoryBadges = ({ u }: { u: User }) => (
  <>
    {u.isAuthor && <Badge tone="primary">Autor</Badge>}
    {u.isSpeaker && <Badge tone="accent">Palestrante</Badge>}
    {u.profileOnly && <Badge>Só perfil</Badge>}
  </>
);

export default function AdminUsers() {
  const { topics } = useTopics();
  useDocumentTitle('Usuários');
  const { can, user: me } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState<Category>('');
  const [profileFor, setProfileFor] = useState<User | null | undefined>(undefined);
  const dq = useDebounced(q);
  const { data: all, loading } = useQuery(() => usersService.list({ q: dq, status: status || undefined }), [dq, status], ['users']);
  const inCategory = (u: User, c: Category) => (c === '' ? true : c === 'author' ? !!u.isAuthor : c === 'speaker' ? !!u.isSpeaker : u.role === c);
  const tabs = useMemo(() => {
    const n = (c: Category) => all?.filter((u) => inCategory(u, c)).length ?? 0;
    return [
      { key: '' as Category, label: 'Todos', n: n('') },
      { key: 'author' as Category, label: 'Autores', n: n('author') },
      { key: 'speaker' as Category, label: 'Palestrantes', n: n('speaker') },
      ...ROLE_TABS.map((t) => ({ key: t.role as Category, label: t.label, n: n(t.role), role: true })),
    ];
  }, [all]);
  const data = useMemo(() => all?.filter((u) => inCategory(u, category)), [all, category]);
  const [sel, setSel] = useState<User | null>(null);
  const [identity, setIdentity] = useState({ name: '', email: '' });
  const [idTouched, setIdTouched] = useState(false);
  const [savingId, setSavingId] = useState(false);
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', role: 'leitor' as Role, sendInvite: true });
  const [newTouched, setNewTouched] = useState(false);
  const [mailPreview, setMailPreview] = useState<MailPreview | null>(null);
  useEffect(() => {
    if (sel) setIdentity({ name: sel.name, email: shownEmail(sel) ?? '' });
    setIdTouched(false);
  }, [sel]);
  const history = useQuery(async () => {
    if (!sel) return [];
    const [regs, events] = await Promise.all([eventsService.myRegistrations(sel.id, sel.email), db.events.list()]);
    return regs.map((r) => ({ r, e: events.find((x) => x.id === r.eventId) })).filter((x) => x.e);
  }, [sel?.id], ['registrations']);

  if (!can('users:view')) return <NoPermission what="ver usuários" />;

  // admins manage readers; only the superadmin manages staff accounts
  const canManageUser = (u: User) => can('users:manage') && (u.role === 'leitor' || can('admins:manage') || u.id === me?.id);
  // the photo: administrators change it on any account but a superadmin's (the superadmin on all)
  const canChangePhoto = (u: User) => can('users:manage') && (u.role !== 'superadmin' || can('admins:manage') || u.id === me?.id);
  const savePhoto = async (avatar: string | null) => {
    if (!sel) return;
    try {
      // undefined clears the photo (sent to the API as null)
      const nu = await usersService.update(sel.id, { avatar: avatar ?? undefined });
      setSel(nu);
      toast({ title: avatar ? 'Foto atualizada' : 'Foto removida', description: nu.name });
    } catch (e) {
      toast({ title: 'Não foi possível salvar a foto', description: (e as Error).message, variant: 'error' });
    }
  };
  // author/speaker profile: admins on any account but a superadmin's; editors on the profiles they created
  const canEditProfile = (u: User) => u.id === me?.id || (can('users:manage') && (u.role !== 'superadmin' || can('admins:manage'))) || (can('content:edit') && !!u.profileOnly && u.createdById === me?.id);
  const setCategoryOf = async (u: User, patch: { isAuthor?: boolean; isSpeaker?: boolean }) => {
    try {
      await profilesService.update(u.id, patch);
      setSel(await usersService.get(u.id));
      toast({ title: 'Categorias atualizadas', description: u.name });
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    }
  };
  // a profile without an e-mail may keep it empty
  const idErrs = { name: identity.name.trim().length < 2 ? 'Informe o nome.' : undefined, email: !identity.email && sel && !shownEmail(sel) ? undefined : emailError(identity.email) };

  const saveIdentity = async () => {
    if (!sel) return;
    setIdTouched(true);
    if (idErrs.name || idErrs.email) return;
    setSavingId(true);
    try {
      const nu = await usersService.update(sel.id, { name: identity.name.trim(), ...(identity.email && { email: identity.email }) });
      setSel(nu);
      toast({ title: 'Dados da conta atualizados' });
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSavingId(false);
    }
  };

  const sendReset = async (u: User) => {
    if (!(await confirm({ title: 'Enviar redefinição de senha?', description: `${u.email} receberá uma senha temporária (válida por 1 hora) e o link para criar uma nova senha. A senha atual continua valendo até lá.`, confirmLabel: 'Enviar e-mail' }))) return;
    setSending(true);
    try {
      const r = await usersService.sendPasswordReset(u.id);
      toast({ title: 'E-mail enviado', description: r.message });
      if (r.preview) setMailPreview(r.preview);
    } catch (e) {
      toast({ title: 'Não foi possível enviar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSending(false);
    }
  };

  const newErrs = { name: newUser.name.trim().length < 2 ? 'Informe o nome.' : undefined, email: emailError(newUser.email) };
  const createUser = async () => {
    setNewTouched(true);
    if (newErrs.name || newErrs.email) return;
    try {
      const u = await usersService.create(newUser);
      toast({ title: 'Conta criada', description: newUser.sendInvite ? `${u.email} recebeu o convite com uma senha temporária.` : u.email });
      setCreating(false);
      setNewUser({ name: '', email: '', role: 'leitor', sendInvite: true });
      setNewTouched(false);
      if (u.preview) setMailPreview(u.preview);
    } catch (e) {
      toast({ title: 'Não foi possível criar a conta', description: (e as Error).message, variant: 'error' });
    }
  };

  const setAccount = async (u: User, s: AccountStatus) => {
    if (s === 'suspended' && !(await confirm({ title: 'Suspender conta?', description: `${u.name} não poderá entrar nem se inscrever em eventos.`, confirmLabel: 'Suspender' }))) return;
    const nu = await usersService.update(u.id, { status: s });
    setSel(nu);
    toast({ title: 'Status da conta atualizado' });
  };

  return (
    <>
      <AdminPageHeader
        title="Usuários"
        description={`${all?.length ?? '…'} contas cadastradas. Autores e palestrantes são usuários com essas categorias.`}
        actions={
          <div className="flex flex-wrap gap-2">
            {can('content:edit') && <Button variant="secondary" icon={<UserPlus className="size-4" />} onClick={() => setProfileFor(null)}>Novo autor/palestrante</Button>}
            {can('users:manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Novo usuário</Button>}
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap gap-1 rounded-xl border border-line p-1 sm:w-fit" role="tablist" aria-label="Categorias e papéis">
        {tabs.map(({ key: k, label, n, ...t }, i) => [
          // divider between the categories and the roles
          'role' in t && !('role' in (tabs[i - 1] ?? {})) ? <span key="sep" aria-hidden className="mx-1 my-1.5 w-px self-stretch bg-line" /> : null,
          <button key={k || 'all'} role="tab" aria-selected={category === k} onClick={() => setCategory(k)} className={cn('rounded-lg px-3 py-1.5 text-[13px] transition', category === k ? 'bg-fg/[0.08] font-medium text-fg' : 'text-muted hover:text-fg')}>
            {label} <span className="font-mono text-[11px] text-muted">{n}</span>
          </button>,
        ])}
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-[300px_200px]">
        <Input leading={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, e-mail ou cidade" aria-label="Buscar usuários" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status da conta"><option value="">Todos os status</option><option value="active">Ativas</option><option value="pending">Pendentes</option><option value="suspended">Suspensas</option></Select>
      </div>
      {loading || !data ? <Skeleton className="h-96" /> : data.length === 0 ? <EmptyState title={category === 'author' ? 'Nenhum autor encontrado' : category === 'speaker' ? 'Nenhum palestrante encontrado' : category ? `Nenhum usuário com o papel ${ROLE_LABEL[category]}` : 'Nenhum usuário encontrado'} /> : (
        <Table>
          <thead><tr><Th>Usuário</Th><Th>Papel</Th><Th>Status</Th><Th>Cadastro</Th><Th>Último acesso</Th></tr></thead>
          <tbody>
            {data.map((u) => (
              <tr key={u.id} onClick={() => setSel(u)} className="cursor-pointer hover:bg-fg/[0.03]">
                <Td><div className="flex items-center gap-3"><Avatar name={u.name} hue={u.hue} src={u.avatar} size={32} /><div><button className="font-medium hover:text-primary">{u.name}</button><p className="flex items-center gap-1 text-xs text-muted">{shownEmail(u) ?? 'sem e-mail'}{!u.emailVerifiedAt && !u.profileOnly && <MailWarning className="size-3.5 text-warning" aria-label="e-mail não confirmado" />}</p>{(u.isAuthor || u.isSpeaker || u.profileOnly) && <div className="mt-1 flex flex-wrap gap-1"><CategoryBadges u={u} /></div>}</div></div></Td>
                <Td className="text-[13px]">{ROLE_LABEL[u.role]}</Td>
                <Td><AccountBadge s={u.status} /></Td>
                <Td className="font-mono text-xs text-muted">{formatDate(u.createdAt)}</Td>
                <Td className="font-mono text-xs text-muted">{relativeTime(u.lastSeenAt)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <Modal open={!!sel} onClose={() => setSel(null)} side title="Detalhes do usuário">
        {sel && (
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              {canChangePhoto(sel) ? (
                <AvatarUpload name={sel.name} hue={sel.hue} value={sel.avatar} onChange={savePhoto} size={72} />
              ) : (
                <Avatar name={sel.name} hue={sel.hue} src={sel.avatar} size={56} />
              )}
              <div>
                <p className="font-display text-xl font-semibold">{sel.name}</p>
                <p className="flex items-center gap-1.5 text-sm text-muted">{shownEmail(sel) ?? 'sem e-mail'}{sel.profileOnly ? null : sel.emailVerifiedAt ? <BadgeCheck className="size-4 text-success" aria-label="e-mail confirmado" /> : <span className="inline-flex items-center gap-1 text-xs text-warning"><MailWarning className="size-3.5" /> não confirmado</span>}</p>
                <div className="mt-2 flex flex-wrap gap-2"><AccountBadge s={sel.status} /><Badge>{ROLE_LABEL[sel.role]}</Badge><CategoryBadges u={sel} /></div>
              </div>
            </div>
            {sel.profileOnly && (
              <p className="rounded-xl border border-warning/30 bg-warning/[0.06] p-3 text-xs text-muted">
                <strong className="text-fg">Só perfil:</strong> esta conta foi criada para um autor/palestrante e não tem senha. {shownEmail(sel) ? 'Envie o convite por e-mail para a pessoa criar a senha e assumir a conta.' : 'Cadastre o e-mail da pessoa e envie o convite para ela assumir a conta.'}
              </p>
            )}
            <section className="space-y-3 rounded-xl border border-line p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Autor e palestrante</h3>
                {personTo(personRefOf(sel)) && <Link to={personTo(personRefOf(sel))!} target="_blank" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">Ver perfil público <ExternalLink className="size-3" /></Link>}
              </div>
              <Switch checked={!!sel.isAuthor} disabled={!canEditProfile(sel)} onChange={(v) => setCategoryOf(sel, { isAuthor: v })} label="Autor(a)" description="Pode ser escolhido como autor de artigos e notícias." />
              <Switch checked={!!sel.isSpeaker} disabled={!canEditProfile(sel)} onChange={(v) => setCategoryOf(sel, { isSpeaker: v })} label="Palestrante" description="Pode ser escolhido como palestrante nos eventos." />
              {canEditProfile(sel) && (
                <div className="flex justify-end">
                  <Button size="sm" variant="ghost" icon={sel.isSpeaker && !sel.isAuthor ? <Mic className="size-4" /> : <PenLine className="size-4" />} onClick={() => setProfileFor(sel)}>Editar perfil público</Button>
                </div>
              )}
            </section>
            {canManageUser(sel) && (
              <section className="space-y-3 rounded-xl border border-line p-4">
                <h3 className="text-sm font-semibold">Dados da conta</h3>
                <Field label="Nome" error={idTouched ? idErrs.name : undefined}>{(id) => <Input id={id} value={identity.name} onChange={(e) => setIdentity({ ...identity, name: e.target.value })} />}</Field>
                <EmailField value={identity.email} onChange={(email) => setIdentity({ ...identity, email })} error={idTouched ? idErrs.email : undefined} autoComplete="off" />
                <div className="flex flex-wrap justify-between gap-2">
                  <Button size="sm" variant="ghost" icon={<KeyRound className="size-4" />} loading={sending} disabled={sel.status === 'suspended' || !shownEmail(sel)} onClick={() => sendReset(sel)}>{sel.profileOnly ? 'Enviar convite' : 'Enviar redefinição de senha'}</Button>
                  <Button size="sm" loading={savingId} disabled={identity.name === sel.name && identity.email === (shownEmail(sel) ?? '')} onClick={saveIdentity}>Salvar nome e e-mail</Button>
                </div>
              </section>
            )}
            <dl className="grid grid-cols-2 gap-4 rounded-xl border border-line p-4 text-sm">
              <div><dt className="text-xs text-muted">Cidade</dt><dd>{sel.location ?? '—'}</dd></div>
              <div><dt className="text-xs text-muted">Newsletter</dt><dd>{sel.newsletter ? 'Inscrito' : 'Não'}</dd></div>
              <div><dt className="text-xs text-muted">Cadastro</dt><dd>{formatDate(sel.createdAt)}</dd></div>
              <div><dt className="text-xs text-muted">Último acesso</dt><dd>{relativeTime(sel.lastSeenAt)}</dd></div>
              <div className="col-span-2"><dt className="text-xs text-muted">Interesses</dt><dd className="mt-1 flex flex-wrap gap-1.5">{sel.interests.map((i) => <Badge key={i} tone="primary">{topics.find((t) => t.slug === i)?.name ?? i}</Badge>)}</dd></div>
            </dl>
            <div>
              <h3 className="mb-3 text-sm font-semibold">Eventos e histórico de participação</h3>
              {history.loading ? <Skeleton className="h-24" /> : !history.data?.length ? <p className="text-sm text-muted">Nenhuma inscrição registrada.</p> : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {history.data.map(({ r, e }) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                      <div className="min-w-0"><p className="truncate">{e!.title}</p><p className="font-mono text-[11px] text-muted">{formatDate(e!.startsAt)} · {r.code}</p></div>
                      <span className="shrink-0 font-mono text-[10px] uppercase text-muted">{new Date(e!.endsAt) < new Date() ? (r.attended ? '✓ presente' : 'ausente') : r.status === 'confirmed' ? 'inscrito' : r.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {canManageUser(sel) && sel.id !== me?.id && (
              <div className="flex flex-wrap gap-2 border-t border-line pt-5">
                {sel.status !== 'active' && <Button size="sm" onClick={() => setAccount(sel, 'active')}>Ativar conta</Button>}
                {sel.status !== 'suspended' && <Button size="sm" variant="danger" onClick={() => setAccount(sel, 'suspended')}>Suspender</Button>}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={creating} onClose={() => setCreating(false)} title="Novo usuário" footer={<><Button variant="ghost" onClick={() => setCreating(false)}>Cancelar</Button><Button onClick={createUser}>Criar conta</Button></>}>
        <div className="space-y-4">
          <Field label="Nome" error={newTouched ? newErrs.name : undefined}>{(id) => <Input id={id} value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} />}</Field>
          <EmailField value={newUser.email} onChange={(email) => setNewUser({ ...newUser, email })} error={newTouched ? newErrs.email : undefined} autoComplete="off" />
          <Field label="Papel" hint={can('admins:manage') ? undefined : 'Contas da equipe são criadas pelo superadministrador.'}>
            {(id) => (
              <Select id={id} value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value as Role })}>
                <option value="leitor">{ROLE_LABEL.leitor}</option>
                {can('admins:manage') && ADMIN_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </Select>
            )}
          </Field>
          <Switch checked={newUser.sendInvite} onChange={(v) => setNewUser({ ...newUser, sendInvite: v })} label="Enviar convite por e-mail" description="A pessoa recebe uma senha temporária e o link para criar a própria senha." />
        </div>
      </Modal>

      <ProfileEditor
        open={profileFor !== undefined}
        profile={profileFor ? profileOf(profileFor, true) : null}
        kind={category === 'speaker' ? { isSpeaker: true } : { isAuthor: true }}
        onClose={() => setProfileFor(undefined)}
        onSaved={async (p) => { if (sel?.id === p.id) setSel(await usersService.get(p.id)); }}
      />

      <Modal open={!!mailPreview} onClose={() => setMailPreview(null)} title="E-mail enviado"><MailPreviewNotice preview={mailPreview} /></Modal>
    </>
  );
}
