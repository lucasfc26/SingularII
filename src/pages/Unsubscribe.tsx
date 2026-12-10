import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { newsletterService } from '@/services';
import { useDocumentTitle } from '@/hooks/dom';

/** Target of the "cancelar inscrição" link in every newsletter e-mail. */
export default function Unsubscribe() {
  useDocumentTitle('Cancelar inscrição');
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<{ status: 'loading' | 'ok' | 'error'; email?: string; message?: string }>({ status: 'loading' });
  useEffect(() => {
    if (!token) return setState({ status: 'error', message: 'Link de cancelamento incompleto.' });
    newsletterService.unsubscribe(token).then((r) => setState({ status: 'ok', email: r.email })).catch((e: Error) => setState({ status: 'error', message: e.message }));
  }, [token]);
  return (
    <section className="shell flex min-h-[70dvh] items-center justify-center pt-28">
      <div className="panel w-full max-w-md p-8 text-center">
        {state.status === 'loading' && <p className="text-muted">Cancelando inscrição…</p>}
        {state.status === 'ok' && (
          <>
            <CheckCircle2 className="mx-auto size-10 text-success" />
            <h1 className="mt-4 font-display text-2xl font-semibold">Inscrição cancelada</h1>
            <p className="mt-2 text-sm text-muted">{state.email} não vai mais receber a newsletter. Mudou de ideia? É só se inscrever de novo na página inicial.</p>
          </>
        )}
        {state.status === 'error' && (
          <>
            <XCircle className="mx-auto size-10 text-danger" />
            <h1 className="mt-4 font-display text-2xl font-semibold">Não foi possível cancelar</h1>
            <p className="mt-2 text-sm text-muted">{state.message}</p>
          </>
        )}
        <Link to="/" className="mt-6 inline-block text-sm text-primary hover:underline">Voltar ao início</Link>
      </div>
    </section>
  );
}
