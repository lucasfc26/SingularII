/** Recognizes links of video platforms that can be played inside the site. */
export interface VideoLink {
  provider: 'youtube' | 'vimeo' | 'file';
  id: string;
  /** Address to play inside the site (iframe or file). */
  embed: string;
  /** Page on the platform ("Abrir no YouTube"). */
  watch: string;
  thumb?: string;
}

const YT = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})/i;
const VIMEO = /vimeo\.com\/(?:video\/|channels\/[\w-]+\/|.*\/)?(\d{6,12})/i;

/** Start time from ?t=90, ?t=1m30s or &start=90. */
function startSeconds(url: string) {
  const m = url.match(/[?&#](?:t|start)=(\d+h)?(\d+m)?(\d+)s?/i);
  if (!m) return 0;
  return (parseInt(m[1] ?? '0') || 0) * 3600 + (parseInt(m[2] ?? '0') || 0) * 60 + (parseInt(m[3] ?? '0') || 0);
}

export function parseVideoUrl(raw: string): VideoLink | null {
  const url = raw.trim();
  if (!url) return null;
  const yt = url.match(YT);
  if (yt) {
    const id = yt[1]!;
    const start = startSeconds(url);
    return {
      provider: 'youtube',
      id,
      // privacy-enhanced domain: no YouTube cookies until the person plays
      embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1${start ? `&start=${start}` : ''}`,
      watch: `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ''}`,
      thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    };
  }
  const vm = url.match(VIMEO);
  if (vm) {
    const id = vm[1]!;
    return { provider: 'vimeo', id, embed: `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1`, watch: `https://vimeo.com/${id}` };
  }
  if (/^(https?:\/\/|\/api\/uploads\/|data:video\/)/i.test(url) && (/\.(mp4|webm|ogg|mov)(\?|$)/i.test(url) || url.startsWith('/api/uploads/') || url.startsWith('data:video/'))) {
    return { provider: 'file', id: url, embed: url, watch: url };
  }
  return null;
}

export const isEmbeddable = (url: string) => !!parseVideoUrl(url);
