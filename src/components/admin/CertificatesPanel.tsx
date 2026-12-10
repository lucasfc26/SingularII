import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Award, Copy, Download, Maximize2, RefreshCw } from 'lucide-react';
import type { EventItem } from '@/types';
import { certificatesService } from '@/services';
import { useToast } from '@/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { Field, Input, Switch } from '@/components/ui/Form';
import { Modal } from '@/components/ui/Modal';
import { claimUrl, eventHours } from '@/utils/certificates';

/** QR code (data URL) for a text, regenerated when the text changes. */
export function useQrCode(text: string | undefined, size = 320) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!text) return setUrl(undefined);
    let alive = true;
    QRCode.toDataURL(text, { width: size, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#05060A', light: '#FFFFFF' } }).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [text, size]);
  return url;
}

/**
 * Organizer controls: release certificates, workload, attendance rule,
 * claim code + QR code (to show on screen at the end of the event) and
 * bulk issue for everyone marked present.
 */
export function CertificatesPanel({ event, issuedCount, onIssued }: { event: EventItem; issuedCount: number; onIssued?: () => void }) {
  const toast = useToast();
  const [enabled, setEnabled] = useState(!!event.certificateEnabled);
  const [hours, setHours] = useState(String(eventHours(event)));
  const [requiresAttendance, setRequiresAttendance] = useState(event.certificateRequiresAttendance ?? true);
  const [code, setCode] = useState(event.certificateCode);
  const [saving, setSaving] = useState<null | 'save' | 'regen' | 'bulk'>(null);
  const [projector, setProjector] = useState(false);
  const link = code ? claimUrl(code) : undefined;
  const qr = useQrCode(link, 640);

  useEffect(() => {
    setEnabled(!!event.certificateEnabled);
    setHours(String(eventHours(event)));
    setRequiresAttendance(event.certificateRequiresAttendance ?? true);
    setCode(event.certificateCode);
  }, [event]);

  const hoursNum = Number(hours.replace(',', '.'));
  const hoursErr = !(hoursNum >= 0.5 && hoursNum <= 1000) ? 'Informe a carga horária (mín. 0,5 h).' : undefined;

  const save = async (regenerate = false) => {
    if (hoursErr) return;
    setSaving(regenerate ? 'regen' : 'save');
    try {
      const ev = await certificatesService.configure(event.id, { enabled, workloadHours: hoursNum, requiresAttendance, regenerate });
      setCode(ev.certificateCode);
      toast({ title: regenerate ? 'Novo código gerado' : 'Certificados atualizados', description: enabled ? 'Participantes já podem emitir o certificado.' : 'A emissão pelos participantes está desligada.' });
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(null);
    }
  };

  const bulk = async () => {
    setSaving('bulk');
    try {
      const n = await certificatesService.issueAllAttended(event.id);
      toast({ title: n ? `${n} certificado(s) emitido(s)` : 'Nenhum certificado novo', description: n ? 'Os participantes veem os certificados no perfil.' : 'Todos os presentes já têm certificado.' });
      onIssued?.();
    } catch (e) {
      toast({ title: 'Não foi possível emitir', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(null);
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copiado` });
    } catch {
      toast({ title: 'Não foi possível copiar', variant: 'error' });
    }
  };

  return (
    <section className="panel mb-5 space-y-4 p-4" aria-labelledby="cert-title">
      <div className="flex items-center justify-between gap-3">
        <h3 id="cert-title" className="flex items-center gap-2 text-sm font-semibold"><Award className="size-4 text-accent" /> Certificados</h3>
        <span className="font-mono text-[11px] text-muted">{issuedCount} emitido(s)</span>
      </div>
      <Switch checked={enabled} onChange={setEnabled} label="Liberar emissão pelos participantes" description="Inscritos confirmados emitem o certificado com o código ou QR Code abaixo." />
      <Switch checked={requiresAttendance} onChange={setRequiresAttendance} label="Exigir presença confirmada" description="Só emite quem foi marcado como presente na lista de inscritos." />
      <Field label="Carga horária (horas)" error={hoursErr}>
        {(id) => <Input id={id} inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} className="w-32" />}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={saving === 'save'} onClick={() => save(false)}>Salvar</Button>
        <Button size="sm" variant="secondary" icon={<Award className="size-4" />} loading={saving === 'bulk'} onClick={bulk}>Emitir para todos os presentes</Button>
      </div>

      {code && (
        <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-[140px_1fr]">
          <button type="button" onClick={() => setProjector(true)} className="group relative block overflow-hidden rounded-lg bg-white p-1.5" aria-label="Mostrar QR Code em tela cheia">
            {qr ? <img src={qr} alt={`QR Code para emitir o certificado: ${code}`} className="w-full" /> : <span className="block aspect-square" />}
            <span className="absolute inset-0 grid place-items-center bg-black/50 text-white opacity-0 transition group-hover:opacity-100"><Maximize2 className="size-5" /></span>
          </button>
          <div className="min-w-0 space-y-2 text-sm">
            <p className="text-xs text-muted">Código para os participantes</p>
            <p className="font-mono text-2xl font-semibold tracking-widest">{code}</p>
            {!enabled && <p className="text-xs text-warning">Emissão desligada — ative e salve para os participantes usarem o código.</p>}
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => copy(code, 'Código')}>Código</Button>
              <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => copy(link!, 'Link')}>Link</Button>
              {qr && <a href={qr} download={`qrcode-certificado-${event.slug}.png`} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] text-fg/80 transition hover:bg-fg/[0.06] hover:text-fg"><Download className="size-3.5" /> PNG</a>}
              <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} loading={saving === 'regen'} onClick={() => save(true)}>Novo código</Button>
            </div>
          </div>
        </div>
      )}

      <Modal open={projector} onClose={() => setProjector(false)} size="lg" title="Emita seu certificado" description={event.title}>
        <div className="flex flex-col items-center gap-5 py-2 text-center">
          {qr && <img src={qr} alt={`QR Code: ${code}`} className="w-full max-w-sm rounded-xl bg-white p-3" />}
          <p className="text-sm text-muted">Aponte a câmera para o QR Code ou acesse <strong className="text-fg">{window.location.host}/certificados</strong> e digite:</p>
          <p className="font-mono text-4xl font-semibold tracking-[0.2em]">{code}</p>
        </div>
      </Modal>
    </section>
  );
}
