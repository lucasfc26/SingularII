import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { PlatformSettings } from '@/types';
import { settingsService } from '@/services';
import { resetAllData } from '@/services/store';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { useTheme } from '@/contexts/ThemeContext';
import { AdminPageHeader, NoPermission } from '@/components/admin/AdminUI';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/Form';
import { Skeleton } from '@/components/ui/States';
import { API_MODE } from '@/services/http';
import { emailError } from '@/utils/validation';
import { EmailField } from '@/components/auth/AuthFields';
import { SECTIONS } from '@/utils/sections';

export default function AdminSettings() {
  useDocumentTitle('Configurações');
  const { can, user } = useAuth();
  const superadmin = user?.role === 'superadmin';
  const confirm = useConfirm();
  const toast = useToast();
  const { setTheme } = useTheme();
  const { data } = useQuery(() => settingsService.get(), []);
  const [form, setForm] = useState<PlatformSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  if (!can('settings:manage')) return <NoPermission what="alterar configurações" />;
  if (!form) return <Skeleton className="h-96" />;
  const set = <K extends keyof PlatformSettings>(k: K, v: PlatformSettings[K]) => setForm({ ...form, [k]: v });

  const optionalEmail = (v?: string) => (v ? emailError(v) : undefined);
  const errors = {
    contactEmail: emailError(form.contactEmail),
    editorialEmail: optionalEmail(form.editorialEmail),
    eventsEmail: optionalEmail(form.eventsEmail),
    pressEmail: optionalEmail(form.pressEmail),
    privacyEmail: optionalEmail(form.privacyEmail),
  };
  const save = async () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return toast({ title: 'Revise os e-mails destacados', variant: 'error' });
    setSaving(true);
    try {
      // only the superadmin may change the page switches: other admins never send them
      const payload: Partial<PlatformSettings> = { ...form };
      if (!superadmin) for (const s of SECTIONS) delete payload[s.setting];
      await settingsService.update(payload);
      toast({ title: 'Configurações salvas', description: form.maintenanceMode ? 'Modo de manutenção ativo: visitantes veem o aviso.' : undefined });
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!(await confirm({ title: 'Restaurar dados de demonstração?', description: 'Todos os conteúdos criados, editados ou excluídos neste navegador serão descartados e os dados originais restaurados.', confirmLabel: 'Restaurar' }))) return;
    resetAllData();
    window.location.reload();
  };

  return (
    <>
      <AdminPageHeader title="Configurações" description="Preferências gerais da plataforma." actions={<Button loading={saving} onClick={save}>Salvar alterações</Button>} />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="panel space-y-4 p-6">
          <h2 className="font-display text-lg font-semibold">Identidade</h2>
          <Field label="Nome da plataforma">{(id) => <Input id={id} value={form.name} onChange={(e) => set('name', e.target.value)} />}</Field>
          <Field label="Descrição">{(id) => <Textarea id={id} value={form.tagline} onChange={(e) => set('tagline', e.target.value)} />}</Field>

          <Field label="Tema padrão">
            {(id) => (
              <Select id={id} value={form.defaultTheme} onChange={(e) => { set('defaultTheme', e.target.value as 'dark' | 'light'); setTheme(e.target.value as 'dark' | 'light'); }}>
                <option value="dark">Escuro (recomendado)</option>
                <option value="light">Claro</option>
              </Select>
            )}
          </Field>
        </section>
        <section className="panel space-y-4 p-6 xl:row-span-2">
          <div>
            <h2 className="font-display text-lg font-semibold">E-mails exibidos no site</h2>
            <p className="text-sm text-muted">Aparecem na página Contato, no rodapé, na política de privacidade e no aviso de manutenção. Os campos vazios usam o e-mail principal.</p>
          </div>
          <EmailField label="E-mail principal de contato (botão da página Contato e rodapé)" value={form.contactEmail} onChange={(v) => set('contactEmail', v)} error={touched ? errors.contactEmail : undefined} autoComplete="off" />
          <EmailField label="Redação (sugestões de pauta e correções)" value={form.editorialEmail ?? ''} onChange={(v) => set('editorialEmail', v)} error={touched ? errors.editorialEmail : undefined} autoComplete="off" />
          <EmailField label="Eventos (propostas de palestras e parcerias)" value={form.eventsEmail ?? ''} onChange={(v) => set('eventsEmail', v)} error={touched ? errors.eventsEmail : undefined} autoComplete="off" />
          <EmailField label="Imprensa e institucional" value={form.pressEmail ?? ''} onChange={(v) => set('pressEmail', v)} error={touched ? errors.pressEmail : undefined} autoComplete="off" />
          <EmailField label="Privacidade (pedidos sobre dados pessoais)" value={form.privacyEmail ?? ''} onChange={(v) => set('privacyEmail', v)} error={touched ? errors.privacyEmail : undefined} autoComplete="off" />
        </section>
        <section className="panel space-y-5 p-6">
          <h2 className="font-display text-lg font-semibold">Funcionalidades</h2>
          <Switch checked={form.registrationsEnabled} onChange={(v) => set('registrationsEnabled', v)} label="Inscrições em eventos" description="Desligado: os botões de inscrição ficam bloqueados e a API recusa novas inscrições. Quem já se inscreveu continua inscrito." />
          <Switch checked={form.newsletterEnabled} onChange={(v) => set('newsletterEnabled', v)} label="Newsletter" description="Mostra os formulários de inscrição e permite enviar edições por e-mail (SMTP) em Painel → Newsletter." />
          <Switch checked={form.commentsEnabled} onChange={(v) => set('commentsEnabled', v)} label="Comentários" description="Liga os comentários em artigos, notícias e eventos. Cada conteúdo também tem a própria opção de permitir comentários." />
          <Switch checked={form.maintenanceMode} onChange={(v) => set('maintenanceMode', v)} label="Modo de manutenção" description="Visitantes veem só o aviso abaixo; a equipe continua usando o site e o painel normalmente." />
          {form.maintenanceMode && (
            <Field label="Mensagem de manutenção" hint={`${(form.maintenanceMessage ?? '').length}/500`}>
              {(id) => <Textarea id={id} rows={3} maxLength={500} value={form.maintenanceMessage ?? ''} placeholder="Estamos fazendo melhorias no observatório. Voltamos em breve." onChange={(e) => set('maintenanceMessage', e.target.value)} />}
            </Field>
          )}
        </section>
        <section className="panel space-y-5 p-6 xl:col-span-2" aria-labelledby="paginas-do-site">
          <div>
            <h2 id="paginas-do-site" className="font-display text-lg font-semibold">Páginas do site</h2>
            <p className="text-sm text-muted">
              {superadmin
                ? 'Desligada, a página some do menu e da página inicial, e o endereço passa a mostrar “página não encontrada” (404). O conteúdo não é apagado e continua no painel.'
                : 'Apenas o superadministrador habilita ou desabilita estas páginas.'}
            </p>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {SECTIONS.map((s) => (
              <Switch
                key={s.key}
                checked={form[s.setting] !== false}
                disabled={!superadmin}
                onChange={(v) => set(s.setting, v)}
                label={`${s.label} (${s.path})`}
                description={s.description}
              />
            ))}
          </div>
        </section>
        {!API_MODE && <section className="panel p-6 xl:col-span-2">
          <h2 className="font-display text-lg font-semibold">Dados de demonstração</h2>
          <p className="mt-1 text-sm text-muted">Todo o CRUD desta demonstração é salvo no armazenamento local do navegador. A camada <code className="font-mono text-xs">src/services</code> isola essas chamadas para futura troca por uma API HTTP.</p>
          <Button variant="secondary" className="mt-4" icon={<RotateCcw className="size-4" />} onClick={reset}>Restaurar dados originais</Button>
        </section>}
      </div>
    </>
  );
}
