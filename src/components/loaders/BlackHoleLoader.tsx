import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Emblem, Wordmark } from '../brand/SingularLogo';
import { FisicaUfcMark, prepareFisicaMark } from '../brand/FisicaUfcMark';
import { prepareUfcMark, UfcMark } from '../brand/UfcMark';

const MESSAGES = [
  'Calculando trajetórias orbitais...',
  'Observando o horizonte de eventos...',
  'Explorando novas fronteiras...',
  'Organizando o espaço-tempo...',
  'Alinhando os espelhos do telescópio...',
  'Medindo o desvio para o vermelho...',
];

/** How long the finished intro stays on screen after the artwork is ready. */
const INTRO_MS = 4000;

/** The brand's black hole with its accretion disk flowing (404 page, inline loaders). */
export function BlackHole({ size = 220, className }: { size?: number; className?: string }) {
  return <Emblem animated className={className} style={{ width: size, height: size }} />;
}

function prepareIntroAnimation() {
  return Promise.all([prepareFisicaMark(), prepareUfcMark()]).then(() => undefined);
}

/**
 * Galactic dust lane crossing the frame diagonally, as in the logo artwork
 * (public/LogoNovo.png): bluish-grey haze, warm core and fine stars.
 */
function DustLane() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute top-1/2 left-1/2 h-[34vmin] w-[140vmax] -translate-x-1/2 -translate-y-1/2 -rotate-[24deg]">
        <div className="absolute inset-0 rounded-[50%] bg-[radial-gradient(closest-side,rgba(150,160,200,0.16),rgba(90,100,150,0.07)_55%,transparent)] blur-2xl light:bg-[radial-gradient(closest-side,rgba(70,90,150,0.12),rgba(70,90,150,0.05)_55%,transparent)]" />
        <div className="absolute inset-x-[30%] inset-y-[25%] rounded-[50%] bg-[radial-gradient(closest-side,rgba(255,150,80,0.12),transparent)] blur-2xl light:bg-[radial-gradient(closest-side,rgba(210,120,50,0.1),transparent)]" />
        <div className="star-dust absolute inset-0 opacity-70 [mask-image:radial-gradient(closest-side,black,transparent)]" />
      </div>
    </div>
  );
}

export function BlackHoleLoader({ fullscreen = true, onDone }: { fullscreen?: boolean; onDone?: () => void }) {
  const [msg, setMsg] = useState(() => Math.floor(Math.random() * MESSAGES.length));
  const [ready, setReady] = useState(!fullscreen);

  useEffect(() => {
    if (!fullscreen) return;
    let cancelled = false;
    prepareIntroAnimation()
      .catch(() => undefined)
      .then(() => new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        requestAnimationFrame(() => requestAnimationFrame(done));
        window.setTimeout(done, 80);
      }))
      .then(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fullscreen]);

  useEffect(() => {
    if (!ready) return;
    const t = setInterval(() => setMsg((m) => (m + 1) % MESSAGES.length), 1400);
    return () => clearInterval(t);
  }, [ready]);

  useEffect(() => {
    if (!onDone || !ready) return;
    const t = setTimeout(onDone, fullscreen ? INTRO_MS : 3000);
    return () => clearTimeout(t);
  }, [onDone, ready, fullscreen]);

  if (!fullscreen) {
    return (
      <div className="flex min-h-[70vh] w-full flex-col items-center justify-center gap-6" role="status" aria-live="polite">
        <BlackHole size={130} />
        <motion.p key={msg} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="font-mono text-xs tracking-wider text-muted">
          {MESSAGES[msg]}
        </motion.p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.03, filter: 'blur(8px)' }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[300] flex flex-col items-center justify-center overflow-hidden bg-bg text-fg"
      role="status"
      aria-live="polite"
      aria-label="Carregando SingularII"
    >
      {!ready ? (
        <BlackHole size={220} />
      ) : (
        <>
          <DustLane />
          <div className="star-dust absolute inset-0 opacity-25" aria-hidden />
          <div className="relative flex w-[min(92vw,980px)] flex-col items-center">
            <Wordmark spacing="wide" flare animated reveal className="w-full" />
            <div className="mt-5 flex items-end justify-center gap-8 sm:mt-7 sm:gap-14">
              <FisicaUfcMark animate className="w-28 sm:w-40" />
              <UfcMark animate className="h-28 w-auto sm:h-40" />
            </div>
          </div>
          <motion.p
            key={msg}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="relative mt-2 font-mono text-[11px] tracking-[0.28em] text-muted uppercase sm:text-xs"
          >
            {MESSAGES[msg]}
          </motion.p>
        </>
      )}
    </motion.div>
  );
}
