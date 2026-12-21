import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Award, CheckCircle2, ClipboardCheck, Copy, Download, ExternalLink, Lock, LogIn, Maximize2, Radio, Timer, Users } from 'lucide-react';
import { eventsService } from '@/services';
import { useProfiles } from '@/hooks/useTaxonomy';
import { hasBlocks } from '@/utils/richBlocks';
import { BlockRenderer } from '@/components/content/BlockRenderer';
import { liveService, type MyLiveAttendance } from '@/services/community';
import { EventSchedule } from '@/components/content/Schedule';
import { formatDuration, LiveAttendanceList } from '@/components/content/LiveAttendance';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle, useMediaQuery } from '@/hooks/dom';
import { useQrCode } from '@/hooks/useQrCode';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { VideoEmbed } from '@/components/content/VideoEmbed';
import { Comments } from '@/components/content/Comments';
import { AttachmentList } from '@/components/content/Downloads';
import { Avatar, SmartImage } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Form';
import { Modal } from '@/components/ui/Modal';
import { ArticleSkeleton, ErrorState } from '@/components/ui/States';
import { parseVideoUrl } from '@/utils/video';
import { claimUrl } from '@/utils/certificates';
import { countdown, currentScheduleIndex, useNow } from '@/utils/live';
import { formatDate, formatTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import NotFound from './NotFound';

const ROOM_REFRESH_MS = 20_000;

/** Live room: stream, schedule, comments, downloads and the certificate when released. */
export default function LiveRoom() {
  const { slug = '' } = useParams();
  const { getProfile } = useProfiles();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const toast = useToast();
  const now = useNow();
  // comments sit beside the player on wide screens and below it on phones (one copy only)
  const wide = useMediaQuery('(min-width: 1024px)');
  const ev = useQuery(() => eventsService.getBySlug(slug), [slug], ['events']);
  const room = useQuery(() => liveService.room(slug), [slug, user?.id], ['events', 'registrations']);
  useDocumentTitle(ev.data ? `Ao Vivo · ${ev.data.title}` : 'Ao Vivo');

  // the room updates itself: start/end, certificate release by the organizers
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === 'visible' && room.refetch(), ROOM_REFRESH_MS);
    return () => window.clearInterval(t);
  }, [room.refetch]);

  if ((ev.loading && !ev.data) || (room.loading && !room.data)) return <ArticleSkeleton />;
  const status = (room.error as { status?: number } | null)?.status ?? (ev.error as { status?: number } | null)?.status;
  if (status === 404 || (!ev.loading && !ev.data)) return <NotFound />;
  if (ev.error || room.error || !ev.data || !room.data) return <div className="shell pt-40"><ErrorState message={(ev.error ?? room.error)?.message} onRetry={() => { ev.refetch(); room.refetch(); }} /></div>;

  const event = ev.data;
  const r = room.data;
  const startsIn = Date.parse(event.startsAt) - now;
  const onAir = now >= Date.parse(event.startsAt) && now <= Date.parse(event.endsAt);
  const current = currentScheduleIndex(event.schedule, event.startsAt, event.endsAt, now);
  const manager = !!r.canRun;

  const toggleCertificate = async (open: boolean) => {
    try {
      await liveService.controls(event.id, { certificateOpen: open });
      room.refetch();
      toast({ title: open ? 'QR Code do certificado liberado na sala' : 'QR Code do certificado recolhido', variant: 'info' });
    } catch (e) {
      toast({ title: 'Não foi possível alterar', description: (e as Error).message, variant: 'error' });
    }
  };

  return (
    <div className="shell pt-28 pb-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link to="/ao-vivo" className="inline-flex items-center gap-2 text-sm text-muted transition hover:text-fg"><ArrowLeft className="size-4" /> Ao Vivo</Link>
        <div className="flex items-center gap-2">
          {onAir ? (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-danger px-2.5 py-1 font-mono text-[11px] font-semibold tracking-widest text-white uppercase"><span className="size-1.5 animate-pulse rounded-full bg-white" /> Ao vivo</span>
          ) : r.ended ? (
            <span className="rounded-md border border-line px-2.5 py-1 font-mono text-[11px] text-muted uppercase">Transmissão encerrada</span>
          ) : (
            <span className="rounded-md border border-line px-2.5 py-1 font-mono text-[11px] text-fg">Começa em {countdown(startsIn)}</span>
          )}
          {r.visibility === 'registered' && <span className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-[11px] text-muted"><Lock className="size-3" /> Só inscritos</span>}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-8">
          <Player event={event} room={r} startsIn={startsIn} pathname={pathname} />

          <div>
            <h1 className="font-display text-[clamp(1.6rem,3.2vw,2.4rem)] leading-tight font-semibold tracking-tight">{event.title}</h1>
            <p className="mt-2 text-sm text-muted">{formatDate(event.startsAt)} · {formatTime(event.startsAt)}–{formatTime(event.endsAt)} · {event.organizer.name}</p>
            {hasBlocks(event.summaryBlocks) ? <BlockRenderer blocks={event.summaryBlocks} className="prose-summary mt-4 max-w-3xl" /> : <p className="mt-4 max-w-3xl text-fg/85">{event.summary}</p>}
            <Link to={`/eventos/${event.slug}`} className="mt-3 inline-flex items-center gap-1.5 text-sm text-primary hover:underline">Página completa do evento <ExternalLink className="size-3.5" /></Link>
          </div>

          {event.schedule.length > 0 && (
            <section aria-labelledby="programacao-ao-vivo" className="panel p-5">
              <h2 id="programacao-ao-vivo" className="mb-4 font-display text-lg font-semibold">Programação</h2>
              <EventSchedule event={event} variant="live" current={current} />
            </section>
          )}

          {!wide && <AttendanceCard room={r} event={event} current={current} pathname={pathname} signedIn={!!user} onChanged={room.refetch} />}
          {!wide && <LiveChat room={r} eventId={event.id} />}
        </div>

        <aside className="space-y-5">
          <CertificateCard room={r} manager={manager} certificateEnabled={!!r.certificateEnabled} onToggle={toggleCertificate} pathname={pathname} signedIn={!!user} eventSlug={event.slug} />

          {!!event.attachments?.length && (
            <section className="panel p-5" aria-labelledby="materiais">
              <h2 id="materiais" className="mb-3 flex items-center gap-2 font-display text-base font-semibold"><Download className="size-4 text-accent" /> Materiais do evento</h2>
              <AttachmentList files={event.attachments} compact />
            </section>
          )}

          {event.speakers.length > 0 && (
            <section className="panel p-5" aria-labelledby="quem-fala">
              <h2 id="quem-fala" className="mb-3 flex items-center gap-2 font-display text-base font-semibold"><Users className="size-4 text-accent" /> Quem fala</h2>
              <ul className="space-y-3">
                {event.speakers.map((s) => (
                  <li key={s.id} className="flex items-center gap-3">
                    <Avatar name={s.name} hue={s.hue} src={s.profileId ? getProfile(s.profileId)?.avatar : undefined} size={34} />
                    <span className="min-w-0 text-sm"><span className="block font-medium">{s.name}</span><span className="block truncate text-xs text-muted">{s.role || s.affiliation}</span></span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {wide && <AttendanceCard room={r} event={event} current={current} pathname={pathname} signedIn={!!user} onChanged={room.refetch} />}
          {wide && <LiveChat room={r} eventId={event.id} />}
        </aside>
      </div>
    </div>
  );
}

type Room = Awaited<ReturnType<typeof liveService.room>>;

/** Chat of the room: opened and closed by the event's team or speakers. */
function LiveChat({ room, eventId }: { room: Room; eventId: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(!!room.chatOpen);
  const [busy, setBusy] = useState(false);
  // reloads the chat once the server has saved the change
  const [version, setVersion] = useState(0);
  useEffect(() => setOpen(!!room.chatOpen), [room.chatOpen]);
  if (!room.canWatch) return null;
  const toggle = async (v: boolean) => {
    setBusy(true);
    setOpen(v);
    try {
      await liveService.controls(eventId, { chatOpen: v });
      setVersion((n) => n + 1);
      toast({ title: v ? 'Chat aberto para o público' : 'Chat fechado', variant: 'info' });
    } catch (e) {
      setOpen(!v);
      toast({ title: 'Não foi possível alterar o chat', description: (e as Error).message, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel flex max-h-[80vh] flex-col overflow-hidden p-5" aria-label="Chat da transmissão">
      {room.canRun && (
        <div className="mb-4 rounded-lg border border-dashed border-line p-3">
          <Switch checked={open} onChange={toggle} disabled={busy} label="Chat aberto" description="Só você e a organização veem esta opção. Fechar o chat mantém as mensagens visíveis, mas impede novas." />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto"><Comments key={version} type="live" id={eventId} compact chat /></div>
    </section>
  );
}
type Ev = NonNullable<Awaited<ReturnType<typeof eventsService.getBySlug>>>;

function Player({ event, room, startsIn, pathname }: { event: Ev; room: Room; startsIn: number; pathname: string }) {
  const frame = 'relative grid aspect-video place-items-center overflow-hidden rounded-2xl border border-line bg-black text-center';
  if (!room.canWatch) {
    return (
      <div className={frame}>
        <SmartImage src={event.cover} alt="" size="card" className="absolute inset-0 opacity-30 blur-sm" />
        <div className="relative max-w-sm p-6 text-white">
          <Lock className="mx-auto mb-3 size-8" />
          <p className="font-display text-xl font-semibold">Transmissão só para inscritos</p>
          {room.reason === 'login' ? (
            <>
              <p className="mt-2 text-sm text-white/75">Entre na conta usada na inscrição para assistir.</p>
              <Button className="mt-5" to="/login" state={{ from: pathname }} icon={<LogIn className="size-4" />}>Entrar</Button>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-white/75">Sua conta não tem inscrição confirmada neste evento.</p>
              <Button className="mt-5" to={`/eventos/${event.slug}`}>Ver inscrição no evento</Button>
            </>
          )}
        </div>
      </div>
    );
  }
  if (!room.onAir && !room.ended && startsIn > 0) {
    return (
      <div className={frame}>
        <SmartImage src={event.cover} alt="" size="card" className="absolute inset-0 opacity-40" />
        <div className="relative p-6 text-white">
          <Radio className="mx-auto mb-3 size-8" />
          <p className="font-mono text-xs tracking-widest text-white/70 uppercase">A transmissão começa em</p>
          <p className="mt-2 font-display text-4xl font-semibold tabular-nums">{countdown(startsIn)}</p>
          <p className="mt-3 text-sm text-white/70">{formatDate(event.startsAt)} às {formatTime(event.startsAt)}. Esta página atualiza sozinha.</p>
        </div>
      </div>
    );
  }
  const url = room.streamUrl ?? '';
  if (parseVideoUrl(url)) return <VideoEmbed url={url} title={event.title} poster={event.cover} className="my-0" />;
  // Meet, Zoom, Teams…: these can't be embedded, open in a new tab
  return (
    <div className={frame}>
      <SmartImage src={event.cover} alt="" size="card" className="absolute inset-0 opacity-40" />
      <div className="relative p-6 text-white">
        <Maximize2 className="mx-auto mb-3 size-8" />
        <p className="font-display text-xl font-semibold">{room.ended ? 'A transmissão terminou' : 'A transmissão acontece em outra plataforma'}</p>
        {url && <Button className="mt-5" href={url} iconRight={<ExternalLink className="size-4" />}>{room.ended ? 'Abrir o link da transmissão' : 'Entrar na transmissão'}</Button>}
      </div>
    </div>
  );
}

function CertificateCard({ room, manager, certificateEnabled, onToggle, pathname, signedIn, eventSlug }: {
  room: Room; manager: boolean; certificateEnabled: boolean; onToggle: (open: boolean) => void; pathname: string; signedIn: boolean; eventSlug: string;
}) {
  const toast = useToast();
  const code = room.certificate.code;
  const link = code ? claimUrl(code) : undefined;
  const qr = useQrCode(link, 480);
  const [big, setBig] = useState(false);
  if (!manager && !room.certificate.open) return null;

  return (
    <section className={cn('panel p-5', room.certificate.open && 'ring-1 ring-success/40')} aria-labelledby="certificado-ao-vivo">
      <h2 id="certificado-ao-vivo" className="mb-3 flex items-center gap-2 font-display text-base font-semibold"><Award className="size-4 text-accent" /> Certificado</h2>
      {manager && (
        <div className="mb-4 rounded-lg border border-dashed border-line p-3">
          {certificateEnabled ? (
            <Switch checked={room.certificate.open} onChange={onToggle} label="Liberar QR Code na sala" description="Os inscritos passam a ver o código e o QR Code aqui." />
          ) : (
            <p className="text-xs text-muted">Ative os certificados no painel (Eventos → Inscritos e certificados) para poder liberar o QR Code aqui.</p>
          )}
        </div>
      )}
      {room.certificate.open && (code ? (
        <div className="text-center">
          {qr ? (
            <button type="button" onClick={() => setBig(true)} className="mx-auto block rounded-xl bg-white p-2" aria-label="Ampliar QR Code">
              <img src={qr} alt="QR Code para emitir o certificado" className="size-40" />
            </button>
          ) : <div className="mx-auto size-44 animate-pulse rounded-xl bg-fg/10" />}
          <p className="mt-3 font-mono text-sm tracking-wider">{code}</p>
          <div className="mt-3 flex justify-center gap-2">
            <Button size="sm" to={`/certificados?codigo=${encodeURIComponent(code)}`} icon={<Award className="size-3.5" />}>Emitir certificado</Button>
            <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard?.writeText(code); toast({ title: 'Código copiado', variant: 'info' }); }} icon={<Copy className="size-3.5" />}>Copiar</Button>
          </div>
          <Modal open={big} onClose={() => setBig(false)} title="Certificado: aponte a câmera" size="md">
            {qr && <img src={qr} alt="QR Code para emitir o certificado" className="mx-auto w-full max-w-sm rounded-xl bg-white p-3" />}
            <p className="mt-3 text-center font-mono text-lg">{code}</p>
          </Modal>
        </div>
      ) : (
        <p className="text-sm text-muted">
          O certificado foi liberado para os inscritos.{' '}
          {signedIn
            ? <>Inscreva-se <Link to={`/eventos/${eventSlug}`} className="text-primary hover:underline">no evento</Link> para ver o código.</>
            : <><Link to="/login" state={{ from: pathname }} className="text-primary hover:underline">Entre na sua conta</Link> de inscrito para ver o código.</>}
        </p>
      ))}
    </section>
  );
}

const HEARTBEAT_MS = 30_000;

/**
 * Online attendance, next to the chat. Viewers with a confirmed registration (or
 * everyone, when the organizers turn on the automatic registration): time watched
 * against the share set by the organizers, and "Confirmar presença" while it is open.
 * Organizers: the check-in and automatic-registration switches and who watched.
 * While the event is on air and the page is open (even in the background), it tells
 * the server every 30 s; the server measures the time with its own clock.
 */
function AttendanceCard({ room, event, current, pathname, signedIn, onChanged }: { room: Room; event: Ev; current: number; pathname: string; signedIn: boolean; onChanged: () => void }) {
  const toast = useToast();
  const now = useNow(5000);
  const [mine, setMine] = useState<MyLiveAttendance | undefined>(room.me);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(!!room.checkinOpen);
  const [autoRegister, setAutoRegister] = useState(!!room.autoRegister);
  useEffect(() => setMine(room.me), [room.me]);
  // the toast "Presença confirmada" appears once, when the threshold is reached
  const attendedRef = useRef(!!room.me?.attended);
  attendedRef.current = !!mine?.attended;
  useEffect(() => setCheckinOpen(!!room.checkinOpen), [room.checkinOpen]);
  useEffect(() => setAutoRegister(!!room.autoRegister), [room.autoRegister]);
  const onAir = now >= Date.parse(event.startsAt) && now <= Date.parse(event.endsAt);
  const counting = signedIn && room.canWatch && onAir;

  useEffect(() => {
    if (!counting) return;
    let stop = false;
    const beat = () => {
      liveService.heartbeat(event.id).then((r) => {
        if (stop) return;
        if (r.attended && !attendedRef.current) toast({ title: 'Presença confirmada', description: 'Você assistiu o suficiente para ter direito ao certificado.' });
        setMine(r);
      }).catch(() => undefined);
    };
    beat();
    const t = window.setInterval(beat, HEARTBEAT_MS);
    return () => { stop = true; window.clearInterval(t); };
  }, [counting, event.id]);

  const percent = room.attendancePercent;
  const required = room.requiredSeconds;
  if (!room.canWatch || (!room.canRun && !percent && !checkinOpen)) return null;

  const item = current >= 0 ? event.schedule[current] : undefined;
  const canConfirm = !!mine?.canConfirm;
  const checkin = async () => {
    setBusy(true);
    try {
      setMine(await liveService.checkin(event.id, item?.id));
      toast({ title: 'Presença confirmada', description: item ? item.title : event.title });
    } catch (e) {
      toast({ title: 'Não foi possível confirmar', description: (e as Error).message, variant: 'error' });
      onChanged();
    } finally {
      setBusy(false);
    }
  };
  const control = async (patch: { checkinOpen?: boolean; autoRegister?: boolean }, undo: () => void, msg: string) => {
    try {
      await liveService.controls(event.id, patch);
      onChanged();
      toast({ title: msg, variant: 'info' });
    } catch (e) {
      undo();
      toast({ title: 'Não foi possível alterar', description: (e as Error).message, variant: 'error' });
    }
  };
  const toggleCheckin = (v: boolean) => {
    setCheckinOpen(v);
    control({ checkinOpen: v }, () => setCheckinOpen(!v), v ? 'Confirmação de presença aberta' : 'Confirmação de presença fechada');
  };
  const toggleAuto = (v: boolean) => {
    setAutoRegister(v);
    control({ autoRegister: v }, () => setAutoRegister(!v), v ? 'Inscrição automática ligada' : 'Inscrição automática desligada');
  };
  const watched = mine?.seconds ?? 0;
  const progress = required ? Math.min(100, Math.round((watched / required) * 100)) : 0;

  return (
    <section className={cn('panel p-5', checkinOpen && canConfirm && 'ring-1 ring-primary/40')} aria-labelledby="presenca-ao-vivo">
      <h2 id="presenca-ao-vivo" className="mb-3 flex items-center gap-2 font-display text-base font-semibold"><ClipboardCheck className="size-4 text-accent" /> Presença</h2>
      {room.canRun && (
        <div className="mb-4 space-y-3 rounded-lg border border-dashed border-line p-3">
          <Switch checked={checkinOpen} onChange={toggleCheckin} label="Abrir confirmação de presença" description={`Os inscritos ganham o botão “Confirmar presença” ao lado do chat${item ? `, valendo para “${item.title}”` : ''}. Cada abertura vale uma confirmação por pessoa.`} />
          <Switch checked={autoRegister} onChange={toggleAuto} label="Inscrição automática" description="Quem assiste sem estar inscrito e atinge o tempo mínimo é inscrito automaticamente, com presença e direito ao certificado. O botão “Confirmar presença” continua só para inscritos." />
          <p className="text-xs text-muted">{percent ? <>Presença automática para quem assistir <strong className="text-fg">{percent}%</strong> do evento ({formatDuration(required ?? 0)}).</> : 'Presença automática por tempo assistido desligada (configure no painel, no evento).'}</p>
          <Button size="sm" variant="secondary" icon={<Users className="size-3.5" />} onClick={() => setList(true)}>Quem assistiu online</Button>
        </div>
      )}
      {!signedIn ? (
        <p className="text-sm text-muted"><Link to="/login" state={{ from: pathname }} className="text-primary hover:underline">Entre na conta</Link> usada na inscrição para registrar sua presença.</p>
      ) : !canConfirm ? (
        !room.canRun && (
          <p className="text-sm text-muted">A presença e o certificado são só para quem tem inscrição confirmada. <Link to={`/eventos/${event.slug}`} className="text-primary hover:underline">Ver inscrição no evento</Link>.</p>
        )
      ) : (
        <div className="space-y-4">
          {mine?.attended && (
            <p className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm font-medium text-success"><CheckCircle2 className="size-4" /> Sua presença está confirmada</p>
          )}
          {!!percent && required !== undefined && (
            <div>
              <p className="flex items-center justify-between gap-2 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5"><Timer className="size-3.5" /> Tempo assistido</span>
                <span className="font-mono text-fg">{formatDuration(watched)} / {formatDuration(required)}</span>
              </p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-fg/10" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Tempo assistido em relação ao necessário para a presença">
                <div className={cn('h-full rounded-full transition-[width] duration-700', progress >= 100 ? 'bg-success' : 'bg-primary')} style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-muted">
                {counting ? 'Contando enquanto esta página estiver aberta.' : room.ended ? 'A transmissão terminou.' : 'A contagem começa no início do evento.'} Assistir {percent}% do evento confirma a presença.
              </p>
            </div>
          )}
          {checkinOpen && !mine?.registered && (
            <p className="text-sm text-muted">O botão “Confirmar presença” é só para quem tem inscrição confirmada. <Link to={`/eventos/${event.slug}`} className="text-primary hover:underline">Inscreva-se no evento</Link> para usá-lo — ou assista {percent ? `${percent}% do evento` : 'até o fim'} para a presença por tempo.</p>
          )}
          {checkinOpen && !!mine?.registered && (
            mine.checkedIn ? (
              <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="size-4" /> Presença registrada nesta parte do evento.</p>
            ) : (
              <Button className="w-full" loading={busy} onClick={checkin} icon={<ClipboardCheck className="size-4" />}>
                Confirmar presença{item ? ` · ${item.title}` : ''}
              </Button>
            )
          )}
          {!!mine?.checkins.length && (
            <ul className="space-y-1 text-xs text-muted">
              {mine.checkins.map((c) => <li key={c.at}>✓ {formatTime(c.at)}{c.label ? ` · ${c.label}` : ''}</li>)}
            </ul>
          )}
        </div>
      )}
      {room.canRun && (
        <Modal open={list} onClose={() => setList(false)} size="xl" title="Participação online" description={event.title}>
          {list && <LiveAttendanceList eventId={event.id} eventSlug={event.slug} />}
        </Modal>
      )}
    </section>
  );
}
