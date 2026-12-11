import { useState } from 'react';
import { ExternalLink, Maximize2, Play } from 'lucide-react';
import { parseVideoUrl } from '@/utils/video';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/utils/cn';

/**
 * Video from a YouTube/Vimeo link or a file. Shows a light preview first; the
 * platform's player (and its cookies) only loads when the person presses play.
 */
export function VideoEmbed({ url, title, poster, caption, className }: { url: string; title?: string; poster?: string; caption?: string; className?: string }) {
  const video = parseVideoUrl(url);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  if (!video) return null;
  const label = title || caption || 'Vídeo';
  const platform = video.provider === 'youtube' ? 'YouTube' : video.provider === 'vimeo' ? 'Vimeo' : null;

  const player = (autoplay: boolean) =>
    video.provider === 'file' ? (
      <video src={video.embed} poster={poster} controls autoPlay={autoplay} playsInline preload="metadata" className="size-full bg-black" />
    ) : (
      <iframe
        src={autoplay ? video.embed : video.embed.replace('autoplay=1', 'autoplay=0')}
        title={label}
        className="size-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );

  return (
    <figure className={cn('my-8', className)}>
      <div className="group relative aspect-video overflow-hidden rounded-xl border border-line bg-black">
        {playing || video.provider === 'file' ? (
          player(playing)
        ) : (
          <button type="button" onClick={() => setPlaying(true)} className="absolute inset-0 grid place-items-center" aria-label={`Reproduzir: ${label}`}>
            {(poster || video.thumb) && <img src={poster || video.thumb} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover opacity-80 transition duration-500 group-hover:scale-[1.02] group-hover:opacity-100" />}
            <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" aria-hidden />
            <span className="relative grid size-16 place-items-center rounded-full bg-white/90 text-black shadow-xl transition group-hover:scale-110 group-hover:bg-white">
              <Play className="ml-1 size-7 fill-current" aria-hidden />
            </span>
            <span className="absolute inset-x-4 bottom-3 truncate text-left text-sm font-medium text-white">{label}</span>
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {caption ? <figcaption className="text-sm text-muted">{caption}</figcaption> : <span />}
        <div className="flex gap-1">
          <button type="button" onClick={() => { setPlaying(false); setExpanded(true); }} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted transition hover:bg-fg/5 hover:text-fg">
            <Maximize2 className="size-3.5" /> Expandir
          </button>
          {platform && (
            <a href={video.watch} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted transition hover:bg-fg/5 hover:text-fg">
              <ExternalLink className="size-3.5" /> Abrir no {platform}
            </a>
          )}
        </div>
      </div>
      <Modal open={expanded} onClose={() => setExpanded(false)} title={label} size="xl">
        <div className="aspect-video overflow-hidden rounded-lg bg-black">{expanded && player(true)}</div>
      </Modal>
    </figure>
  );
}
