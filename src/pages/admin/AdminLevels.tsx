import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Level } from '@/types';
import { levelsService } from '@/services';
import { useLevels } from '@/hooks/useTaxonomy';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminPageHeader, NoPermission } from '@/components/admin/AdminUI';
import { LevelBadge } from '@/components/content/LevelBadges';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/Form';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { slugify, uid } from '@/utils/format';

const SWATCHES = ['#22C55E', '#EAB308', '#EF4444', '#3B82F6', '#A855F7', '#06B6D4', '#F97316', '#EC4899', '#64748B'];
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export default function AdminLevels() {
  useDocumentTitle('Níveis de dificuldade');
  const { can } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const { levels, loading } = useLevels();
  const [editing, setEditing] = useState<Level | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!can('levels:manage')) return <NoPermission what="gerenciar os níveis de dificuldade" />;

  const open = (l?: Level) => {
    setEditing(l ? { ...l } : { id: uid('lvl'), slug: '', name: '', color: SWATCHES[3]!, description: '', position: levels.length + 1 });
    setIsNew(!l);
    setTouched(false);
  };
  const errors = editing ? { name: !editing.name.trim() ? 'Informe o nome.' : undefined, color: !HEX.test(editing.color) ? 'Use o formato #RRGGBB.' : undefined } : {};

  const save = async () => {
    if (!editing) return;
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    setSaving(true);
    try {
      const payload = { ...editing, slug: editing.slug || slugify(editing.name) };
      if (isNew) await levelsService.create(payload);
      else await levelsService.update(editing.id, payload);
      toast({ title: isNew ? 'Nível criado' : 'Nível atualizado', description: editing.name });
      setEditing(null);
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };
  const remove = async (l: Level) => {
    if (!(await confirm({ title: 'Excluir nível?', description: `“${l.name}” será removido de todos os artigos, notícias e eventos que o usam.`, confirmLabel: 'Excluir' }))) return;
    try {
      await levelsService.remove(l.id);
      toast({ title: 'Nível excluído', variant: 'info' });
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: (e as Error).message, variant: 'error' });
    }
  };
  const move = async (i: number, d: -1 | 1) => {
    const a = levels[i];
    const b = levels[i + d];
    if (!a || !b) return;
    await Promise.all([levelsService.update(a.id, { position: b.position }), levelsService.update(b.id, { position: a.position })]);
  };

  return (
    <>
      <AdminPageHeader title="Níveis de dificuldade" description="Etiquetas coloridas que indicam o público de artigos, notícias e eventos." actions={<Button icon={<Plus className="size-4" />} onClick={() => open()}>Novo nível</Button>} />
      {loading && !levels.length ? <Skeleton className="h-48" /> : levels.length === 0 ? (
        <EmptyState title="Nenhum nível" action={<Button onClick={() => open()}>Criar nível</Button>} />
      ) : (
        <ul className="panel divide-y divide-line">
          {levels.map((l, i) => (
            <li key={l.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
              <span className="size-8 shrink-0 rounded-full border border-line" style={{ background: l.color }} aria-hidden />
              <div className="min-w-0 flex-1">
                <LevelBadge name={l.name} color={l.color} size="md" />
                {l.description && <p className="mt-1 text-sm text-muted">{l.description}</p>}
              </div>
              <span className="font-mono text-xs text-muted">{l.color.toUpperCase()}</span>
              <div className="flex">
                <button onClick={() => move(i, -1)} disabled={i === 0} className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-fg/5 disabled:opacity-30" aria-label="Subir">↑</button>
                <button onClick={() => move(i, 1)} disabled={i === levels.length - 1} className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-fg/5 disabled:opacity-30" aria-label="Descer">↓</button>
                <button onClick={() => open(l)} className="rounded-lg p-1.5 text-muted hover:bg-fg/5 hover:text-fg" aria-label={`Editar ${l.name}`}><Pencil className="size-4" /></button>
                <button onClick={() => remove(l)} className="rounded-lg p-1.5 text-muted hover:bg-fg/5 hover:text-danger" aria-label={`Excluir ${l.name}`}><Trash2 className="size-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={isNew ? 'Novo nível' : 'Editar nível'} footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button><Button loading={saving} onClick={save}>{isNew ? 'Criar' : 'Salvar'}</Button></>}>
        {editing && (
          <div className="space-y-4">
            <Field label="Nome" required error={touched ? errors.name : undefined}>{(id) => <Input id={id} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Ex.: Extensão" />}</Field>
            <Field label="Descrição" hint="Explica ao leitor para quem é o conteúdo.">{(id) => <Textarea id={id} value={editing.description ?? ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="min-h-16" />}</Field>
            <div>
              <p className="mb-2 text-[13px] font-medium">Cor</p>
              <div className="flex flex-wrap items-center gap-2">
                {SWATCHES.map((c) => (
                  <button key={c} type="button" onClick={() => setEditing({ ...editing, color: c })} aria-label={`Cor ${c}`} aria-pressed={editing.color.toUpperCase() === c} className="size-8 rounded-full border-2 transition" style={{ background: c, borderColor: editing.color.toUpperCase() === c ? 'var(--text)' : 'transparent' }} />
                ))}
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input type="color" value={HEX.test(editing.color) && editing.color.length === 7 ? editing.color : '#3B82F6'} onChange={(e) => setEditing({ ...editing, color: e.target.value.toUpperCase() })} className="size-8 cursor-pointer rounded-full border border-line bg-transparent" aria-label="Escolher outra cor" />
                  <Input value={editing.color} onChange={(e) => setEditing({ ...editing, color: e.target.value })} className="h-8 w-28 font-mono text-xs" invalid={touched && !!errors.color} aria-label="Código da cor" />
                </label>
              </div>
              {touched && errors.color && <p className="mt-1 text-xs text-danger">{errors.color}</p>}
            </div>
            <div className="rounded-xl border border-line p-4">
              <p className="mb-2 text-xs text-muted">Pré-visualização</p>
              <LevelBadge name={editing.name || 'Nível'} color={HEX.test(editing.color) ? editing.color : '#888888'} size="md" />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
