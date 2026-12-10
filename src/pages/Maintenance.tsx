import { Link } from 'react-router-dom';
import { Wrench } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { useDocumentTitle } from '@/hooks/dom';
import { useSiteSettings } from '@/contexts/SettingsContext';

/** Shown to visitors while "Modo de manutenção" is on in Configurações. */
export function MaintenancePage({ message }: { message?: string }) {
  useDocumentTitle('Em manutenção');
  const { email } = useSiteSettings();
  return (
    <main className="nebula-bg flex min-h-dvh items-center justify-center px-5">
      <div className="panel w-full max-w-lg p-8 text-center md:p-10">
        <div className="flex justify-center"><Logo /></div>
        <span className="mx-auto mt-8 grid size-14 place-items-center rounded-full border border-warning/40 bg-warning/10 text-warning"><Wrench className="size-6" /></span>
        <h1 className="mt-6 font-display text-2xl font-semibold md:text-3xl">Estamos em manutenção</h1>
        <p className="mt-3 leading-relaxed text-muted">{message || 'Estamos fazendo melhorias no observatório. Voltamos em breve.'}</p>
        <p className="mt-6 text-sm text-muted">Dúvidas? <a href={`mailto:${email('contact')}`} className="text-primary hover:underline">{email('contact')}</a></p>
        <p className="mt-8 text-xs text-muted">Faz parte da equipe? <Link to="/login" className="text-primary hover:underline">Entrar</Link></p>
      </div>
    </main>
  );
}
