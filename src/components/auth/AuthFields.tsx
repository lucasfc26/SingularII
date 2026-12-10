import { useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Mail, MailOpen } from 'lucide-react';
import { Field, Input } from '@/components/ui/Form';
import { maskEmail, passwordStrength } from '@/utils/validation';
import type { MailPreview } from '@/services';

/** E-mail field with the input mask (lowercase, no spaces/accents, a single "@"). */
export function EmailField({ value, onChange, error, label = 'E-mail', autoFocus, autoComplete = 'email' }: { value: string; onChange: (v: string) => void; error?: string; label?: string; autoFocus?: boolean; autoComplete?: string }) {
  return (
    <Field label={label} error={error}>
      {(id, d) => (
        <Input
          id={id}
          aria-describedby={d}
          type="email"
          inputMode="email"
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder="nome@dominio.com"
          leading={<Mail className="size-4" />}
          value={value}
          onChange={(e) => onChange(maskEmail(e.target.value))}
          invalid={!!error}
        />
      )}
    </Field>
  );
}

/** Password field with show/hide and, optionally, the strength meter. */
export function PasswordField({ value, onChange, error, label = 'Senha', autoComplete = 'current-password', meter, hint }: { value: string; onChange: (v: string) => void; error?: string; label?: string; autoComplete?: string; meter?: boolean; hint?: string }) {
  const [show, setShow] = useState(false);
  const strength = passwordStrength(value);
  return (
    <Field label={label} error={error} hint={hint}>
      {(id, d) => (
        <>
          <div className="relative">
            <Input id={id} aria-describedby={d} type={show ? 'text' : 'password'} autoComplete={autoComplete} leading={<LockKeyhole className="size-4" />} value={value} onChange={(e) => onChange(e.target.value)} invalid={!!error} className="pr-10" />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1.5 text-muted hover:text-fg" aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {meter && (
            <div className="mt-2 flex gap-1" role="img" aria-label={`Força da senha: ${strength} de 4`}>
              {[0, 1, 2, 3].map((i) => <span key={i} className="h-1 flex-1 rounded-full transition-colors" style={{ background: i < strength ? ['var(--danger)', 'var(--warning)', 'var(--accent)', 'var(--success)'][strength - 1] : 'var(--line-strong)' }} />)}
            </div>
          )}
        </>
      )}
    </Field>
  );
}

/**
 * While SMTP is not configured (demo or development), shows the e-mail that
 * would have been sent, so the flow can be tested end to end.
 */
export function MailPreviewNotice({ preview }: { preview?: MailPreview | null }) {
  if (!preview) return null;
  return (
    <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm" role="status">
      <p className="flex items-center gap-2 font-medium text-warning"><MailOpen className="size-4" /> E-mail simulado (SMTP ainda não configurado)</p>
      <p className="mt-2 font-mono text-[11px] text-muted">Para: {preview.to} · {preview.subject}</p>
      <pre className="mt-2 font-sans text-[13px] whitespace-pre-wrap text-fg/90">{preview.text}</pre>
    </div>
  );
}
