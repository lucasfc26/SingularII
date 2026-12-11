import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { isChunkError, reloadOnce } from '@/utils/chunkReload';

/** Shown instead of a crashed page: recovers from new versions, otherwise explains and offers a way out. */
export function RouteError() {
  const error = useRouteError();
  const chunk = isChunkError(error);
  if (chunk && reloadOnce()) {
    return <Shell title="Atualizando o site…" text="Saiu uma nova versão. Recarregando a página." spinning />;
  }
  const status = isRouteErrorResponse(error) ? error.status : undefined;
  if (import.meta.env.DEV || import.meta.env.MODE === 'test') console.error(error);
  return (
    <Shell
      title={chunk ? 'Há uma nova versão do site' : status === 404 ? 'Página não encontrada' : 'Algo deu errado nesta página'}
      text={chunk ? 'Recarregue a página para continuar.' : 'Tente recarregar. Se o problema continuar, volte ao início e tente de novo em alguns minutos.'}
    />
  );
}

function Shell({ title, text, spinning }: { title: string; text: string; spinning?: boolean }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-6 text-fg">
      <div className="max-w-md text-center">
        {spinning
          ? <RotateCw className="mx-auto mb-5 size-8 animate-spin text-accent" aria-hidden />
          : <AlertTriangle className="mx-auto mb-5 size-8 text-warning" aria-hidden />}
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="mt-3 text-muted">{text}</p>
        {!spinning && (
          <div className="mt-7 flex justify-center gap-3">
            <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center gap-2 rounded-full bg-fg px-4 py-2 text-sm font-medium text-bg transition hover:opacity-90">
              <RotateCw className="size-4" /> Recarregar
            </button>
            <a href="/" className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm transition hover:bg-fg/5">
              <Home className="size-4" /> Ir para o início
            </a>
          </div>
        )}
      </div>
    </main>
  );
}
