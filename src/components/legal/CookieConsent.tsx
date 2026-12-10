import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Cookie } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Switch } from '@/components/ui/Form';
import { getConsent, OPEN_CONSENT_EVENT, saveConsent } from '@/utils/consent';
import { formatDate } from '@/utils/format';

/**
 * Cookie banner (LGPD): shown until a choice is made; optional groups stay off
 * until accepted. "Preferências de cookies" in the footer reopens the dialog.
 */
export function CookieConsent() {
  const [decided, setDecided] = useState(() => !!getConsent());
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState(() => ({ preferences: getConsent()?.preferences ?? false, statistics: getConsent()?.statistics ?? false }));

  useEffect(() => {
    const show = () => {
      const c = getConsent();
      setPrefs({ preferences: c?.preferences ?? false, statistics: c?.statistics ?? false });
      setOpen(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, show);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, show);
  }, []);

  const choose = (c: { preferences: boolean; statistics: boolean }) => {
    saveConsent(c);
    setDecided(true);
    setOpen(false);
  };
  const current = getConsent();

  return (
    <>
      <AnimatePresence>
        {!decided && !open && (
          <motion.section
            role="region"
            aria-label="Aviso de cookies"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-3xl rounded-2xl border border-line-strong p-5 shadow-[var(--shadow-soft)] backdrop-blur md:inset-x-6 md:bottom-6"
            style={{ background: 'var(--glass-strong)' }}
          >
            <div className="flex flex-col gap-4 md:flex-row md:items-center">
              <Cookie className="hidden size-8 shrink-0 text-accent md:block" aria-hidden />
              <p className="text-sm leading-relaxed text-fg/90">
                Usamos apenas o armazenamento <strong>necessário</strong> para o site funcionar (como manter você conectado). Com a sua permissão, também lembramos o tema escolhido e contamos visualizações de forma anônima.{' '}
                Não usamos cookies de publicidade. Saiba mais na <Link to="/privacidade#cookies" className="text-primary underline-offset-2 hover:underline">Política de privacidade</Link>.
              </p>
            </div>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>Personalizar</Button>
              <Button variant="secondary" size="sm" onClick={() => choose({ preferences: false, statistics: false })}>Só os necessários</Button>
              <Button size="sm" onClick={() => choose({ preferences: true, statistics: true })}>Aceitar todos</Button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Preferências de cookies"
        description="Escolha o que o site pode guardar no seu navegador. Você pode mudar isso quando quiser pelo link no rodapé."
        footer={
          <>
            <Button variant="ghost" onClick={() => choose({ preferences: false, statistics: false })}>Só os necessários</Button>
            <Button onClick={() => choose(prefs)}>Salvar escolhas</Button>
          </>
        }
      >
        <div className="space-y-5">
          <Switch checked disabled onChange={() => {}} label="Necessários (sempre ativos)" description="Mantêm você conectado, protegem o login e guardam esta escolha. Sem eles o site não funciona." />
          <Switch checked={prefs.preferences} onChange={(v) => setPrefs((p) => ({ ...p, preferences: v }))} label="Preferências" description="Lembram o tema claro ou escuro entre as visitas." />
          <Switch checked={prefs.statistics} onChange={(v) => setPrefs((p) => ({ ...p, statistics: v }))} label="Estatísticas" description="Contam de forma anônima quantas vezes artigos, notícias e eventos foram vistos. Nenhum dado vai para terceiros." />
          <p className="text-xs text-muted">
            {current ? `Sua escolha atual foi registrada em ${formatDate(current.decidedAt)}. ` : ''}
            Detalhes em <Link to="/privacidade#cookies" onClick={() => setOpen(false)} className="text-primary hover:underline">Política de privacidade</Link>.
          </p>
        </div>
      </Modal>
    </>
  );
}
