import { Fragment, useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import type { Role, User } from '@/types';
import { usersService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminPageHeader, IconAction, NoPermission, Table, Td, Th } from '@/components/admin/AdminUI';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Form';
import { Avatar } from '@/components/ui/Misc';
import { Skeleton } from '@/components/ui/States';
import { ADMIN_ROLES, ROLE_LABEL } from '@/utils/permissions';
import { featuresService } from '@/services/platform';
import { relativeTime } from '@/utils/format';
import { emailError } from '@/utils/validation';
import { EmailField, MailPreviewNotice } from '@/components/auth/AuthFields';
import type { MailPreview } from '@/services';
import { AccountBadge } from './AdminUsers';


export default function AdminAdmins() {
  useDocumentTitle('Equipe e permissões');
  const { can, user: me } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const { data, loading } = useQuery(async () => (await usersService.list()).filter((u) => ADMIN_ROLES.includes(u.role)), [], ['users']);
  const [invite, setInvite] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', role: 'editor' as Role });
  const [touched, setTouched] = useState(false);
  const [mailPreview, setMailPreview] = useState<MailPreview | null>(null);

  if (!can('admins:manage')) return <NoPermission what="gerenciar administradores (apenas Superadministradores)" />;

  const changeRole = async (u: User, role: Role) => {
    if (u.id === me?.id) return toast({ title: 'Você não pode alterar o próprio papel', variant: 'warning' });
    await usersService.update(u.id, { role });
    toast({ title: 'Permissões atualizadas', description: `${u.name} agora é ${ROLE_LABEL[role]}.` });
  };
  const revoke = async (u: User) => {
    if (u.id === me?.id) return;
    if (!(await confirm({ title: 'Remover acesso administrativo?', description: `${u.name} voltará a ser um leitor comum.`, confirmLabel: 'Remover acesso' }))) return;
    await usersService.update(u.id, { role: 'leitor' });
    toast({ title: 'Acesso removido', variant: 'info' });
  };
  const send = async () => {
    setTouched(true);
    if (form.name.trim().length < 3 || emailError(form.email)) return;
    try {
      const r = await usersService.create({ name: form.name, email: form.email, role: form.role });
      toast({ title: 'Convite enviado', description: `${r.email} recebeu uma senha temporária para criar a própria senha.` });
      if (r.preview) setMailPreview(r.preview);
    } catch (e) {
      return toast({ title: 'Não foi possível convidar', description: (e as Error).message, variant: 'error' });
    }
    setInvite(false);
    setForm({ name: '', email: '', role: 'editor' });
    setTouched(false);
  };

  return (
    <>
      <AdminPageHeader title="Equipe e permissões" description="Quem acessa o painel e o que cada papel pode ver e fazer." actions={<Button icon={<Plus className="size-4" />} onClick={() => setInvite(true)}>Convidar membro</Button>} />
      {loading || !data ? <Skeleton className="h-64" /> : (
        <Table>
          <thead><tr><Th>Membro</Th><Th>Papel</Th><Th>Status</Th><Th>Último acesso</Th><Th /></tr></thead>
          <tbody>
            {data.map((u) => (
              <tr key={u.id}>
                <Td><div className="flex items-center gap-3"><Avatar name={u.name} hue={u.hue} src={u.avatar} size={32} /><div><p className="font-medium">{u.name} {u.id === me?.id && <span className="text-xs text-muted">(você)</span>}</p><p className="text-xs text-muted">{u.email}</p></div></div></Td>
                <Td>
                  <Select value={u.role} disabled={u.id === me?.id} onChange={(e) => changeRole(u, e.target.value as Role)} className="h-8 w-48 text-xs" aria-label={`Papel de ${u.name}`}>
                    {ADMIN_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </Select>
                </Td>
                <Td><AccountBadge s={u.status} /></Td>
                <Td className="font-mono text-xs text-muted">{relativeTime(u.lastSeenAt)}</Td>
                <Td><div className="flex justify-end"><IconAction label="Remover acesso" danger disabled={u.id === me?.id} onClick={() => revoke(u)}><Trash2 className="size-4" /></IconAction></div></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <FeatureMatrix />

      <Modal open={invite} onClose={() => setInvite(false)} title="Convidar membro da equipe" footer={<><Button variant="ghost" onClick={() => setInvite(false)}>Cancelar</Button><Button onClick={send}>Enviar convite</Button></>}>
        <div className="space-y-4">
          <Field label="Nome" error={touched && form.name.trim().length < 3 ? 'Informe o nome.' : undefined}>{(id) => <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
          <EmailField value={form.email} onChange={(email) => setForm({ ...form, email })} error={touched ? emailError(form.email) : undefined} />
          <p className="text-xs text-muted">A pessoa recebe por e-mail uma senha temporária e o link para criar a própria senha.</p>
          <Field label="Papel" hint="As permissões de cada papel ficam na tabela abaixo.">{(id) => <Select id={id} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{ADMIN_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>}</Field>
        </div>
      </Modal>
      <Modal open={!!mailPreview} onClose={() => setMailPreview(null)} title="Convite enviado"><MailPreviewNotice preview={mailPreview} /></Modal>
    </>
  );
}

/** Editable features × roles matrix, saved in the database (tables Feature/RoleFeature). */
function FeatureMatrix() {
  const toast = useToast();
  const { data, loading, refetch } = useQuery(() => featuresService.matrix(), [], ['features']);
  const [draft, setDraft] = useState<Record<string, Set<string>> | null>(null);
  const [saving, setSaving] = useState<Role | null>(null);
  const roles: Role[] = ['admin', 'editor', 'colaborador'];
  if (loading || !data) return <Skeleton className="mt-10 h-96" />;

  const current = draft ?? Object.fromEntries(roles.map((r) => [r, new Set(data.features.filter((f) => f.roles.includes(r)).map((f) => f.key))]));
  const toggle = (r: Role, key: string) => {
    const next = Object.fromEntries(Object.entries(current).map(([k, v]) => [k, new Set(v)]));
    if (next[r]!.has(key)) next[r]!.delete(key);
    else next[r]!.add(key);
    setDraft(next);
  };
  const dirty = (r: Role) => {
    const saved = new Set(data.features.filter((f) => f.roles.includes(r)).map((f) => f.key));
    const now = current[r]!;
    return saved.size !== now.size || [...now].some((k) => !saved.has(k));
  };
  const save = async (r: Role) => {
    setSaving(r);
    try {
      await featuresService.setRole(r, [...current[r]!]);
      toast({ title: `Permissões de ${ROLE_LABEL[r]} salvas`, description: 'Valem no próximo carregamento do painel dessas pessoas.' });
      setDraft(null);
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(null);
    }
  };
  const groups = [...new Set(data.features.map((f) => (f.kind === 'page' ? 'Páginas do painel' : f.group)))];

  return (
    <section className="mt-10">
      <h2 className="mb-1 font-display text-xl font-semibold">Permissões por papel</h2>
      <p className="mb-4 text-sm text-muted">
        Salvas no banco de dados. O menu lateral só mostra as páginas liberadas, e a API recusa as ações que o papel não tem. O superadministrador sempre tem tudo.
      </p>
      <Table>
        <thead>
          <tr>
            <Th>Funcionalidade</Th>
            <Th className="text-center">{ROLE_LABEL.superadmin}</Th>
            {roles.map((r) => <Th key={r} className="text-center">{ROLE_LABEL[r]}</Th>)}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g}>
              <tr><Td className="bg-fg/[0.03] font-mono text-[10px] tracking-widest text-muted uppercase" colSpan={roles.length + 2}>{g}</Td></tr>
              {data.features.filter((f) => (f.kind === 'page' ? 'Páginas do painel' : f.group) === g).map((f) => (
                <tr key={f.key}>
                  <Td className="text-[13px]">{f.label}{f.path && <span className="ml-2 font-mono text-[10px] text-muted">{f.path}</span>}</Td>
                  <Td className="text-center"><Lock className="mx-auto size-3.5 text-muted" aria-label="Sempre permitido" /></Td>
                  {roles.map((r) => (
                    <Td key={r} className="text-center">
                      <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={current[r]!.has(f.key)} onChange={() => toggle(r, f.key)} aria-label={`${f.label} — ${ROLE_LABEL[r]}`} />
                    </Td>
                  ))}
                </tr>
              ))}
            </Fragment>
          ))}
          <tr>
            <Td />
            <Td />
            {roles.map((r) => (
              <Td key={r} className="text-center">
                <Button size="sm" disabled={!dirty(r)} loading={saving === r} onClick={() => save(r)}>Salvar</Button>
              </Td>
            ))}
          </tr>
        </tbody>
      </Table>
    </section>
  );
}
