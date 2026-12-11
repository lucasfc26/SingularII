import { CheckCircle2, Download, MonitorPlay } from 'lucide-react';
import { liveService } from '@/services/community';
import { useQuery } from '@/hooks/useQuery';
import { useToast } from '@/contexts/ToastContext';
import { Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { downloadFile, toCSV } from '@/utils/files';
import { formatDate, formatTime } from '@/utils/format';
import { cn } from '@/utils/cn';

/** "1 h 05 min", "12 min", "40 s" */
export function formatDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}

/**
 * Organizers' view: who watched the event in the Ao Vivo room, for how long,
 * their check-ins and whether their attendance is confirmed.
 */
export function LiveAttendanceList({ eventId, eventSlug }: { eventId: string; eventSlug: string }) {
  const toast = useToast();
  const { data, loading, error, refetch } = useQuery(() => liveService.attendance(eventId), [eventId], ['registrations']);

  if (loading && !data) return <Skeleton className="h-40" />;
  if (error || !data) return <p className="text-sm text-danger">{error?.message ?? 'Não foi possível carregar a participação online.'}</p>;
  const pct = (s: number) => (data.totalSeconds ? Math.min(100, Math.round((s / data.totalSeconds) * 100)) : 0);
  const confirmed = data.rows.filter((r) => r.attended).length;

  const exportCsv = () => {
    const csv = toCSV(data.rows.map((r) => ({
      nome: r.name,
      email: r.email,
      tempo_assistido_min: Math.round(r.seconds / 60),
      percentual: pct(r.seconds),
      confirmacoes: r.checkins.map((c) => `${formatTime(c.at)}${c.label ? ` (${c.label})` : ''}`).join(' | '),
      presenca_confirmada: r.attended ? 'sim' : 'não',
      primeiro_acesso: `${formatDate(r.firstSeenAt)} ${formatTime(r.firstSeenAt)}`,
      ultimo_acesso: `${formatDate(r.lastSeenAt)} ${formatTime(r.lastSeenAt)}`,
    })));
    downloadFile(`participacao-online-${eventSlug}.csv`, '﻿' + csv, 'text/csv;charset=utf-8');
    toast({ title: 'Lista exportada', description: `${data.rows.length} pessoas em CSV.` });
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          <strong className="text-fg">{data.rows.length}</strong> assistiram online · <strong className="text-success">{confirmed}</strong> com presença confirmada
          {data.percent ? <> · presença automática a partir de <strong className="text-fg">{data.percent}%</strong> ({formatDuration(data.requiredSeconds ?? 0)})</> : <> · presença automática desligada</>}
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={refetch}>Atualizar</Button>
          <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={exportCsv} disabled={!data.rows.length}>CSV</Button>
        </div>
      </div>
      {data.rows.length === 0 ? (
        <EmptyState icon={<MonitorPlay className="size-6" />} title="Ninguém assistiu ainda" description="Aparecem aqui as pessoas com conta que abrirem a sala Ao Vivo durante o evento." />
      ) : (
        <ul className="divide-y divide-line">
          {data.rows.map((r) => (
            <li key={r.userId} className="flex flex-wrap items-center gap-3 py-3">
              <Avatar name={r.name} hue={r.hue} src={r.avatar} size={32} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.name}</p>
                <p className="truncate font-mono text-[11px] text-muted">{r.email}</p>
              </div>
              <div className="w-36">
                <p className="text-right font-mono text-xs">{formatDuration(r.seconds)} · {pct(r.seconds)}%</p>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fg/10" aria-hidden>
                  <div className={cn('h-full rounded-full', data.requiredSeconds && r.seconds >= data.requiredSeconds ? 'bg-success' : 'bg-primary')} style={{ width: `${pct(r.seconds)}%` }} />
                </div>
              </div>
              <span className="w-24 text-center font-mono text-[11px] text-muted" title={r.checkins.map((c) => `${formatTime(c.at)}${c.label ? ` · ${c.label}` : ''}`).join('\n') || undefined}>
                {r.checkins.length} confirmação{r.checkins.length === 1 ? '' : 'ões'}
              </span>
              <span className={cn('inline-flex w-24 items-center justify-center gap-1 rounded-md border px-2 py-1 text-[11px]', r.attended ? 'border-success/40 bg-success/10 text-success' : 'border-line text-muted')}>
                {r.attended ? <><CheckCircle2 className="size-3" /> Presente</> : 'Sem presença'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
