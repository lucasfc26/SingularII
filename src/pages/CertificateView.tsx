import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Printer } from 'lucide-react';
import { certificatesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useQrCode } from '@/components/admin/CertificatesPanel';
import { Button } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { INSTITUTION } from '@/data/institution';
import { formatHours } from '@/utils/certificates';
import { formatDateLong } from '@/utils/format';

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
const joinNames = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

/** Printable certificate; also the public verification page. */
export default function CertificateView() {
  const { code = '' } = useParams();
  const { data: c, loading, error } = useQuery(() => certificatesService.verify(code), [code]);
  useDocumentTitle(c ? `Certificado · ${c.participantName}` : 'Certificado');
  const verifyUrl = c ? `${window.location.origin}/certificados/verificar/${c.verificationCode}` : undefined;
  const qr = useQrCode(verifyUrl, 240);

  if (loading) return <div className="shell pt-36"><Skeleton className="aspect-[1.414] w-full" /></div>;
  if (error || !c)
    return (
      <div className="shell max-w-lg pt-40">
        <EmptyState title="Certificado não encontrado" description="Confira o código de verificação. Certificados revogados pela organização deixam de ser válidos." action={<Button to="/certificados" variant="secondary">Voltar</Button>} />
      </div>
    );

  const period = sameDay(c.eventStartsAt, c.eventEndsAt) ? `em ${formatDateLong(c.eventStartsAt)}` : `de ${formatDateLong(c.eventStartsAt)} a ${formatDateLong(c.eventEndsAt)}`;
  const course = c.kind === 'course';

  return (
    <div className="shell pt-28 pb-10 print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to="/certificados" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" /> Certificados</Link>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-3 py-1 text-xs text-success"><BadgeCheck className="size-4" /> Certificado autêntico</span>
          <Button icon={<Printer className="size-4" />} onClick={() => window.print()}>Imprimir / salvar PDF</Button>
        </div>
      </div>

      {/* Certificate sheet — always light, A4 landscape when printed */}
      <article id="certificado" className="certificate-sheet relative mx-auto aspect-[1.414] w-full max-w-5xl overflow-hidden rounded-xl bg-white text-[#0B1020] shadow-2xl print:max-w-none print:rounded-none print:shadow-none" aria-label={course ? 'Certificado de conclusão de curso' : 'Certificado de participação'}>
        <div className="absolute inset-3 rounded-lg border-2 border-[#0B1020]/80 sm:inset-5" />
        <div className="absolute inset-5 rounded-md border border-[#C9A227]/70 sm:inset-8" />
        <div className="relative flex h-full flex-col items-center justify-between px-[7%] py-[6%] text-center">
          <header className="flex flex-col items-center">
            <p className="font-mono text-[clamp(0.5rem,1.1vw,0.75rem)] tracking-[0.3em] text-[#0B1020]/60 uppercase">{INSTITUTION.name} · {INSTITUTION.sector}</p>
            <h1 className="mt-[2%] font-display text-[clamp(1.4rem,4.6vw,3.4rem)] leading-none font-semibold tracking-tight">Certificado</h1>
            <p className="mt-1 font-mono text-[clamp(0.5rem,1.2vw,0.8rem)] tracking-[0.4em] text-[#A8841A] uppercase">{course ? 'de conclusão' : 'de participação'}</p>
          </header>

          <div className="max-w-[88%] text-[clamp(0.62rem,1.55vw,1.1rem)] leading-relaxed">
            <p>Certificamos que</p>
            <p className="my-[1.5%] font-display text-[clamp(1.1rem,3.6vw,2.6rem)] leading-tight font-semibold">{c.participantName}</p>
            {course ? (
              <p>
                concluiu o curso <strong>“{c.eventTitle}”</strong>, oferecido na plataforma SingularII {sameDay(c.eventStartsAt, c.eventEndsAt) ? `em ${formatDateLong(c.eventEndsAt)}` : `de ${formatDateLong(c.eventStartsAt)} a ${formatDateLong(c.eventEndsAt)}`}
                {c.speakers.length > 0 && <>, ministrado por <strong>{joinNames(c.speakers)}</strong></>}, com carga horária de <strong>{formatHours(c.hours)}</strong>.
              </p>
            ) : (
              <p>
                participou do evento <strong>“{c.eventTitle}”</strong>, realizado {period}
                {c.speakers.length > 0 && <>, ministrado por <strong>{joinNames(c.speakers)}</strong></>}, com carga horária de <strong>{formatHours(c.hours)}</strong>.
              </p>
            )}
          </div>

          <footer className="grid w-full grid-cols-3 items-end gap-4 text-[clamp(0.45rem,1vw,0.72rem)]">
            <div className="text-left">
              <p className="text-[#0B1020]/60">Emitido em</p>
              <p className="font-medium">{formatDateLong(c.issuedAt)}</p>
            </div>
            <div className="flex flex-col items-center">
              <span className="mb-1 block h-px w-4/5 bg-[#0B1020]/50" />
              <p className="font-medium">SingularII</p>
              <p className="text-[#0B1020]/60">{INSTITUTION.sector} · {INSTITUTION.shortName}</p>
            </div>
            <div className="flex items-end justify-end gap-2 text-right">
              <div>
                <p className="text-[#0B1020]/60">Código de verificação</p>
                <p className="font-mono font-semibold tracking-wider">{c.verificationCode}</p>
                <p className="text-[#0B1020]/50 [overflow-wrap:anywhere]">{window.location.host}/certificados</p>
              </div>
              {qr && <img src={qr} alt="QR Code de verificação" className="w-[clamp(2.5rem,8vw,5.5rem)]" />}
            </div>
          </footer>
        </div>
      </article>
    </div>
  );
}
