import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Award, ArrowRight, QrCode, ShieldCheck } from 'lucide-react';
import { certificatesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageHero } from '@/components/layout/PageHero';
import { Button } from '@/components/ui/Button';
import { EventsLink } from '@/components/content/EventsLink';
import { Field, Input } from '@/components/ui/Form';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { formatDate } from '@/utils/format';
import { formatHours } from '@/utils/certificates';

/** Participants claim certificates (code typed or opened from the QR link) and list their own. */
export default function Certificates() {
  useDocumentTitle('Certificados');
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get('codigo') ?? '');
  const [verify, setVerify] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const mine = useQuery(() => (user ? certificatesService.mine() : Promise.resolve([])), [user?.id], ['certificates']);

  useEffect(() => {
    const c = params.get('codigo');
    if (c) setCode(c);
  }, [params]);

  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setError('Digite o código informado pela organização do evento.');
    setLoading(true);
    setError(null);
    try {
      const cert = await certificatesService.claim(code, user);
      toast({ title: 'Certificado emitido!', description: cert.eventTitle });
      navigate(`/certificados/${cert.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageHero eyebrow="Eventos" title={<>Seus <span className="text-gradient">certificados.</span></>} description="Participou de um evento? Use o código ou o QR Code mostrado pela organização para emitir o certificado com seu nome, o(s) palestrante(s) e a carga horária." />
      <div className="shell grid gap-8 lg:grid-cols-[1fr_1.2fr]">
        <section className="space-y-6">
          <div className="panel p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold"><QrCode className="size-5 text-accent" /> Emitir certificado</h2>
            {!user ? (
              <div className="mt-4 space-y-3 text-sm text-muted">
                <p>Entre com a conta usada na inscrição do evento para emitir o certificado.</p>
                <div className="flex gap-2">
                  <Button to="/login" state={{ from: `/certificados${code ? `?codigo=${encodeURIComponent(code)}` : ''}` }}>Entrar</Button>
                  <Button to="/cadastro" variant="secondary">Criar conta</Button>
                </div>
              </div>
            ) : (
              <form onSubmit={claim} className="mt-4 space-y-3" noValidate>
                <Field label="Código do evento" error={error ?? undefined} hint="Ex.: CERT-7KQ2MX — aparece no telão ou no QR Code ao final do evento.">
                  {(id, desc) => <Input id={id} aria-describedby={desc} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CERT-XXXXXX" className="font-mono tracking-widest uppercase" autoComplete="off" invalid={!!error} />}
                </Field>
                <Button type="submit" loading={loading} iconRight={<ArrowRight className="size-4" />}>Emitir certificado</Button>
              </form>
            )}
          </div>
          <div className="panel p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold"><ShieldCheck className="size-5 text-success" /> Verificar autenticidade</h2>
            <form onSubmit={(e) => { e.preventDefault(); if (verify.trim()) navigate(`/certificados/verificar/${encodeURIComponent(verify.trim())}`); }} className="mt-4 flex gap-2">
              <Input value={verify} onChange={(e) => setVerify(e.target.value.toUpperCase())} placeholder="SGII-XXXX-XXXX" aria-label="Código de verificação" className="font-mono uppercase" />
              <Button type="submit" variant="secondary">Verificar</Button>
            </form>
          </div>
        </section>

        <section className="panel p-6" aria-labelledby="meus">
          <h2 id="meus" className="flex items-center gap-2 font-display text-xl font-semibold"><Award className="size-5 text-accent" /> Meus certificados</h2>
          {!user ? <p className="mt-4 text-sm text-muted">Entre para ver os certificados emitidos.</p> : mine.loading ? <Skeleton className="mt-4 h-40" /> : !mine.data?.length ? (
            <EmptyState title="Nenhum certificado ainda" description="Inscreva-se em eventos e, ao final, emita o certificado com o código da organização. Cursos concluídos também geram certificado aqui." action={<EventsLink variant="secondary">Ver eventos</EventsLink>} />
          ) : (
            <ul className="mt-4 divide-y divide-line">
              {mine.data.map((c) => (
                <li key={c.id}>
                  <Link to={`/certificados/${c.id}`} className="group flex items-center gap-4 py-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/12 text-accent"><Award className="size-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 font-medium group-hover:text-primary">{c.eventTitle}</span>
                      <span className="block font-mono text-[11px] text-muted">{c.kind === 'course' ? `Curso · ${formatDate(c.eventEndsAt)}` : formatDate(c.eventStartsAt)} · {formatHours(c.hours)} · {c.verificationCode}</span>
                    </span>
                    <ArrowRight className="size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-fg" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
