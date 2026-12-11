import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Minus, Move, Plus, RotateCcw } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { clampView, cropScale, MAX_ZOOM, MIN_ZOOM, renderCrop, zoomView, type CropView } from '@/utils/image';

/** Side of the square frame on screen. */
const FRAME = 280;

/**
 * Lets the person frame their photo before it is saved: drag to move, wheel,
 * pinch, slider or buttons to zoom. Returns a square JPEG data URL.
 */
export function AvatarCropper({ file, onCancel, onConfirm }: { file: File | null; onCancel: () => void; onConfirm: (dataUrl: string) => void | Promise<void> }) {
  const [src, setSrc] = useState<string | null>(null);
  const [view, setView] = useState<CropView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const img = useRef<HTMLImageElement | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  // active pointers (one = drag, two = pinch)
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  // load the chosen file
  useEffect(() => {
    // on close keep the last image, so it does not vanish during the exit animation
    if (!file) return;
    setView(null);
    setError(null);
    const url = URL.createObjectURL(file);
    setSrc(url);
    const el = new Image();
    el.onload = () => {
      img.current = el;
      setView({ width: el.naturalWidth, height: el.naturalHeight, frame: FRAME, zoom: 1, x: 0, y: 0 });
      // arrows and +/− work right away
      requestAnimationFrame(() => frame.current?.focus());
    };
    el.onerror = () => setError('Não foi possível abrir esta imagem. Tente outro arquivo.');
    el.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // wheel zoom needs a non-passive listener to stop the page from scrolling
  useEffect(() => {
    const el = frame.current;
    if (!el || !view) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => v && zoomView(v, v.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [view !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && view) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom: view.zoom };
    }
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const start = pinch.current;
      setView((v) => v && zoomView(v, start.zoom * (dist / start.dist)));
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    setView((v) => v && clampView({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 10;
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (move[e.key]) {
      e.preventDefault();
      const [dx, dy] = move[e.key]!;
      setView((v) => v && clampView({ ...v, x: v.x + dx, y: v.y + dy }));
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setView((v) => v && zoomView(v, v.zoom + 0.2));
    } else if (e.key === '-') {
      e.preventDefault();
      setView((v) => v && zoomView(v, v.zoom - 0.2));
    }
  };

  const confirm = async () => {
    if (!view || !img.current) return;
    setSaving(true);
    try {
      await onConfirm(renderCrop(img.current, view));
    } finally {
      setSaving(false);
    }
  };

  const s = view ? cropScale(view) : 1;

  return (
    <Modal
      open={!!file}
      onClose={onCancel}
      size="sm"
      title="Ajustar foto"
      description="Arraste para posicionar e use o zoom para enquadrar. O que fica dentro do círculo é a sua foto."
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>Cancelar</Button>
          <Button onClick={confirm} loading={saving} disabled={!view}>Salvar foto</Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4">
        <div
          ref={frame}
          role="application"
          tabIndex={0}
          aria-label="Área de enquadramento: arraste ou use as setas para mover, + e − para o zoom"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          className="relative cursor-grab touch-none overflow-hidden rounded-2xl bg-bg-2 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:cursor-grabbing"
          style={{ width: FRAME, height: FRAME }}
        >
          {src && view && (
            <img
              src={src}
              alt=""
              draggable={false}
              className="pointer-events-none absolute top-1/2 left-1/2 max-w-none will-change-transform"
              style={{ width: view.width * s, height: view.height * s, transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px))` }}
            />
          )}
          {/* dims what falls outside the circle */}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgb(2_3_10/0.6)] ring-2 ring-white/80" aria-hidden />
          {!view && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted">{error ?? 'Carregando imagem…'}</p>}
        </div>

        <div className="flex w-full max-w-[280px] items-center gap-2">
          <button type="button" onClick={() => setView((v) => v && zoomView(v, v.zoom - 0.2))} disabled={!view || view.zoom <= MIN_ZOOM} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-fg/[0.06] hover:text-fg disabled:opacity-30" aria-label="Diminuir zoom"><Minus className="size-4" /></button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={view?.zoom ?? 1}
            disabled={!view}
            onChange={(e) => setView((v) => v && zoomView(v, Number(e.target.value)))}
            className="flex-1 accent-[var(--primary)]"
            aria-label="Zoom"
          />
          <button type="button" onClick={() => setView((v) => v && zoomView(v, v.zoom + 0.2))} disabled={!view || view.zoom >= MAX_ZOOM} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-fg/[0.06] hover:text-fg disabled:opacity-30" aria-label="Aumentar zoom"><Plus className="size-4" /></button>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><Move className="size-3.5" /> Arraste para mover</span>
          <button type="button" onClick={() => setView((v) => v && clampView({ ...v, zoom: 1, x: 0, y: 0 }))} disabled={!view} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-fg/80 transition hover:bg-fg/[0.06] hover:text-fg disabled:opacity-30">
            <RotateCcw className="size-3.5" /> Centralizar
          </button>
        </div>
      </div>
    </Modal>
  );
}
