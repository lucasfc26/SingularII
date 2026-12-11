import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Author } from '@/types';
import { profilesService } from '@/services';
import { useToast } from '@/contexts/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Switch, Textarea } from '@/components/ui/Form';
import { AvatarUpload } from '@/components/ui/AvatarUpload';
import { EmailField } from '@/components/auth/AuthFields';
import { emailError } from '@/utils/validation';

const HUES = ['#6C8CFF', '#A78BFA', '#53DDF5', '#F0A35E', '#5FD3A0', '#F27A8A', '#E7C35A'];
type Draft = Pick<Author, 'name' | 'role' | 'affiliation' | 'bio' | 'hue' | 'avatar' | 'links' | 'email' | 'isAuthor' | 'isSpeaker'>;
const blank = (name = '', kind: Kind = {}): Draft => ({ name, role: '', affiliation: '', bio: '', hue: HUES[Math.floor(Math.random() * HUES.length)]!, links: [], isAuthor: !!kind.isAuthor, isSpeaker: !!kind.isSpeaker });
type Kind = { isAuthor?: boolean; isSpeaker?: boolean };

/**
 * Public profile of an author/speaker. Authors and speakers are accounts (Usuários):
 * a new one is a profile-only account (no password) that the person can claim later
 * through "Esqueci minha senha" if an e-mail is given.
 */
export function ProfileEditor({ open, profile, initialName, kind, onClose, onSaved }: { open: boolean; profile?: Author | null; initialName?: string; kind?: Kind; onClose: () => void; onSaved?: (p: Author) => void }) {
  const toast = useToast();
  const [d, setD] = useState<Draft>(blank());
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setD(profile ? { name: profile.name, role: profile.role, affiliation: profile.affiliation, bio: profile.bio, hue: profile.hue, avatar: profile.avatar, links: profile.links ?? [], email: profile.email, isAuthor: !!profile.isAuthor, isSpeaker: !!profile.isSpeaker } : blank(initialName, kind));
    setTouched(false);
  }, [open, profile, initialName]);
  // the login e-mail is typed only for profiles without an account
  const canSetEmail = !profile || !!profile.profileOnly;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const links = d.links ?? [];
  const errs = {
    name: d.name.trim().length < 2 ? 'Informe o nome.' : undefined,
    email: canSetEmail && d.email ? emailError(d.email) : undefined,
    kind: !d.isAuthor && !d.isSpeaker ? 'Escolha ao menos uma categoria.' : undefined,
    links: links.some((l) => !l.label.trim() || !/^https?:\/\/\S+\.\S+/.test(l.url)) ? 'Cada link precisa de um nome e de um endereço http(s).' : undefined,
  };

  const save = async () => {
    setTouched(true);
    if (Object.values(errs).some(Boolean)) return;
    setSaving(true);
    try {
      const { email, ...rest } = d;
      const payload = { ...rest, name: d.name.trim(), ...(canSetEmail && email?.trim() && { email: email.trim() }), links: links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })) };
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
    <Modal open={open} onClose={onClose} side title={profile ? 'Editar perfil público' : 'Novo autor/palestrante'} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving}>Salvar perfil</Button></>}>
      <div className="space-y-5">
        <AvatarUpload name={d.name} hue={d.hue} value={d.avatar} onChange={(v) => set('avatar', v ?? undefined)} />
        <Field label="Nome" required error={touched ? errs.name : undefined}>{(id) => <Input id={id} value={d.name} onChange={(e) => set('name', e.target.value)} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Função">{(id) => <Input id={id} value={d.role} placeholder="Ex.: Astrofísica" onChange={(e) => set('role', e.target.value)} />}</Field>
          <Field label="Instituição">{(id) => <Input id={id} value={d.affiliation} placeholder="Ex.: IAG-USP" onChange={(e) => set('affiliation', e.target.value)} />}</Field>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium">Categorias</p>
          <div className="space-y-2 rounded-xl border border-line p-3">
            <Switch checked={!!d.isAuthor} onChange={(v) => set('isAuthor', v)} label="Autor(a)" description="Aparece na escolha de autor de artigos e notícias." />
            <Switch checked={!!d.isSpeaker} onChange={(v) => set('isSpeaker', v)} label="Palestrante" description="Aparece na escolha de palestrantes dos eventos." />
          </div>
          {touched && errs.kind && <p className="mt-1 text-xs text-danger">{errs.kind}</p>}
        </div>
        {canSetEmail && (
          <EmailField label="E-mail da pessoa (opcional)" value={d.email ?? ''} onChange={(v) => set('email', v)} error={touched ? errs.email : undefined} autoComplete="off" />
        )}
        {canSetEmail && <p className="-mt-3 text-xs text-muted">Cria um usuário sem senha. Com o e-mail, a pessoa pode assumir a conta depois em “Esqueci minha senha”. O e-mail não aparece no site.</p>}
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
      </div>
    </Modal>
  );
}
