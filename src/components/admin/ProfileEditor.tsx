import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Author } from '@/types';
import { profilesService, usersService } from '@/services';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useQuery } from '@/hooks/useQuery';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Form';
import { AvatarUpload } from '@/components/ui/AvatarUpload';
import { EmailField } from '@/components/auth/AuthFields';
import { emailError } from '@/utils/validation';

const HUES = ['#6C8CFF', '#A78BFA', '#53DDF5', '#F0A35E', '#5FD3A0', '#F27A8A', '#E7C35A'];
type Draft = Omit<Author, 'id' | 'slug'> & { id?: string; slug?: string };
const blank = (name = ''): Draft => ({ name, role: '', affiliation: '', bio: '', hue: HUES[Math.floor(Math.random() * HUES.length)]!, links: [] });

/** Create/edit a public profile (author or speaker). */
export function ProfileEditor({ open, profile, initialName, onClose, onSaved }: { open: boolean; profile?: Author | null; initialName?: string; onClose: () => void; onSaved?: (p: Author) => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const [d, setD] = useState<Draft>(blank());
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const users = useQuery(() => (open && can('users:view') ? usersService.list() : Promise.resolve([])), [open], ['users']);

  useEffect(() => {
    if (!open) return;
    setD(profile ? { ...profile, links: profile.links ?? [] } : blank(initialName));
    setTouched(false);
  }, [open, profile, initialName]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const links = d.links ?? [];
  const errs = {
    name: d.name.trim().length < 2 ? 'Informe o nome.' : undefined,
    email: d.email ? emailError(d.email) : undefined,
    links: links.some((l) => !l.label.trim() || !/^https?:\/\/\S+\.\S+/.test(l.url)) ? 'Cada link precisa de um nome e de um endereço http(s).' : undefined,
  };

  const save = async () => {
    setTouched(true);
    if (Object.values(errs).some(Boolean)) return;
    setSaving(true);
    try {
      const payload = { ...d, name: d.name.trim(), email: d.email || undefined, links: links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })) };
      const saved = profile ? await profilesService.update(profile.id, payload) : await profilesService.create(payload);
      toast({ title: profile ? 'Perfil atualizado' : 'Perfil criado', description: saved.name });
      onSaved?.(saved);
      onClose();
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} side title={profile ? 'Editar perfil' : 'Novo perfil'} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving}>Salvar perfil</Button></>}>
      <div className="space-y-5">
        <AvatarUpload name={d.name} hue={d.hue} value={d.avatar} onChange={(v) => set('avatar', v ?? undefined)} />
        <Field label="Nome" required error={touched ? errs.name : undefined}>{(id) => <Input id={id} value={d.name} onChange={(e) => set('name', e.target.value)} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Função">{(id) => <Input id={id} value={d.role} placeholder="Ex.: Astrofísica" onChange={(e) => set('role', e.target.value)} />}</Field>
          <Field label="Instituição">{(id) => <Input id={id} value={d.affiliation} placeholder="Ex.: IAG-USP" onChange={(e) => set('affiliation', e.target.value)} />}</Field>
        </div>
        <EmailField label="E-mail de contato (só a equipe vê)" value={d.email ?? ''} onChange={(v) => set('email', v)} error={touched ? errs.email : undefined} autoComplete="off" />
        <Field label="Mini biografia">{(id) => <Textarea id={id} rows={4} value={d.bio} onChange={(e) => set('bio', e.target.value)} placeholder="Formação, pesquisa e o que a pessoa divulga." />}</Field>
        <div>
          <p className="mb-2 text-[13px] font-medium">Cor</p>
          <div className="flex flex-wrap gap-2">
            {HUES.map((h) => <button key={h} type="button" onClick={() => set('hue', h)} className="size-7 rounded-full ring-offset-2 ring-offset-bg transition" style={{ background: h, boxShadow: d.hue === h ? `0 0 0 2px ${h}` : undefined }} aria-label={`Cor ${h}`} aria-pressed={d.hue === h} />)}
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-medium">Links (Lattes, ORCID, site…)</p>
            <Button type="button" size="sm" variant="ghost" icon={<Plus className="size-4" />} disabled={links.length >= 8} onClick={() => set('links', [...links, { label: '', url: 'https://' }])}>Adicionar</Button>
          </div>
          <div className="space-y-2">
            {links.map((l, i) => (
              <div key={i} className="grid grid-cols-[110px_1fr_auto] gap-2">
                <Input value={l.label} placeholder="Nome" aria-label="Nome do link" className="h-9 text-xs" onChange={(e) => set('links', links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <Input value={l.url} placeholder="https://" aria-label="Endereço do link" className="h-9 text-xs" onChange={(e) => set('links', links.map((x, j) => (j === i ? { ...x, url: e.target.value.trim() } : x)))} />
                <button type="button" onClick={() => set('links', links.filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover link"><Trash2 className="size-4" /></button>
              </div>
            ))}
          </div>
          {touched && errs.links && <p className="mt-1 text-xs text-danger">{errs.links}</p>}
        </div>
        {can('users:view') && (
          <Field label="Conta na plataforma (opcional)" hint="Vincula o perfil público à conta de usuário da pessoa.">
            {(id) => (
              <Select id={id} value={d.userId ?? ''} onChange={(e) => set('userId', e.target.value || undefined)}>
                <option value="">Sem conta vinculada</option>
                {(users.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.name} — {u.email}</option>)}
              </Select>
            )}
          </Field>
        )}
      </div>
    </Modal>
  );
}
