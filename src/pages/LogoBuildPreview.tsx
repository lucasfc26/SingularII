import { useState } from 'react';
import { FisicaUfcMark } from '@/components/brand/FisicaUfcMark';
import { UfcMark } from '@/components/brand/UfcMark';

/** Temporary stage to review the institution mark constructions before they join the intro. */
export default function LogoBuildPreview() {
  const [run, setRun] = useState(0);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-10 bg-bg px-6 py-12 text-fg">
      <div className="flex flex-wrap items-end justify-center gap-16">
        <FisicaUfcMark key={`f-${run}`} animate className="w-52 sm:w-64" />
        <UfcMark key={`u-${run}`} animate className="h-52 w-auto sm:h-64" />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-8 opacity-80">
        <img src="/logos/Fisica UFC MELHORADO.png" alt="Logo original da Física UFC" className="h-16 w-auto rounded-lg bg-[#010103] px-2 py-1" />
        <img src="/logos/ufc.webp" alt="Brasão original da UFC" className="h-28 w-auto" />
      </div>
      <button
        type="button"
        onClick={() => setRun((n) => n + 1)}
        className="rounded-full border border-line-strong px-5 py-2 font-mono text-xs tracking-[0.18em] uppercase transition hover:border-fg/40"
      >
        Repetir
      </button>
    </main>
  );
}
