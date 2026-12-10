import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, KeyRound, MailCheck, RotateCw, ShieldCheck, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDocumentTitle } from '@/hooks/dom';
import { useTopics } from '@/hooks/useTaxonomy';
import { DEMO_PASSWORD } from '@/data/users';
import { IMG } from '@/data/images';
import { authService, type MailPreview } from '@/services';
import { ApiError } from '@/services/http';
import { Field, Input, Checkbox } from '@/components/ui/Form';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Misc';
import { EmailField, MailPreviewNotice, PasswordField } from '@/components/auth/AuthFields';
import { isStaff, ROLE_LABEL } from '@/utils/permissions';
import { confirmError, emailError, maskCode, maskEmail, passwordError } from '@/utils/validation';
import { EASE } from '@/animations/variants';
import type { Role, User } from '@/types';

const DEMOS: { email: string; role: Role }[] = [
  { email: 'admin@singularii.ciencia', role: 'superadmin' },
  { email: 'editora@singularii.ciencia', role: 'editor' },
  { email: 'leitor@singularii.ciencia', role: 'leitor' },
];

const homeFor = (u: User) => (isStaff(u.role) ? '/admin' : '/perfil');
const ErrorBox = ({ children }: { children: React.ReactNode }) => <p className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger" role="alert">{children}</p>;

function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <section className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden lg:block">
        <img src={IMG.carina} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-tr from-[#05060A] via-[#05060A]/50 to-transparent" />
        <div className="absolute right-12 bottom-12 left-12 text-[#F4F6FC]">
          <p className="font-mono text-[11px] tracking-[0.16em] text-[#53DDF5] uppercase">Penhascos Cósmicos · Carina</p>
          <p className="mt-4 max-w-md font-display text-3xl leading-tight font-semibold">“O cosmos está dentro de nós. Somos uma forma de o Universo conhecer a si mesmo.”</p>
          <p className="mt-3 text-sm text-white/60">Carl Sagan</p>
          <p className="mt-10 font-mono text-[10px] text-white/40">Imagem: NASA, ESA, CSA, STScI</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-5 pt-28 pb-16 lg:pt-24">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }} className="w-full max-w-md">
          <h1 className="font-display text-4xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </motion.div>
      </div>
    </section>
  );
}

export function Login() {
  useDocumentTitle('Entrar');
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errs = { email: emailError(email), password: password ? undefined : 'Informe sua senha.' };

  const doLogin = async (e: string, p: string) => {
    setLoading(true);
    setError(null);
    try {
      const u = await login(e, p);
      toast({ title: `Bem-vindo(a), ${u.name.split(' ')[0]}!` });
      navigate(from ?? homeFor(u));
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      if (code === 'PASSWORD_RESET_REQUIRED') {
        toast({ title: 'Senha temporária', description: 'Agora escolha a sua nova senha.', variant: 'info' });
        return navigate(`/redefinir-senha?email=${encodeURIComponent(e)}`, { state: { tempPassword: p } });
      }
      if (code === 'EMAIL_NOT_VERIFIED') return navigate(`/verificar-email?email=${encodeURIComponent(e)}`);
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Entrar" subtitle="Acompanhe suas inscrições, salve interesses e receba novidades.">
      <form noValidate onSubmit={(e) => { e.preventDefault(); setTouched(true); if (!errs.email && !errs.password) doLogin(email, password); }} className="space-y-4">
        <EmailField value={email} onChange={setEmail} error={touched ? errs.email : undefined} />
        <PasswordField value={password} onChange={setPassword} error={touched ? errs.password : undefined} />
        <div className="-mt-1 flex justify-end">
          <Link to={`/esqueci-senha${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="text-sm font-medium text-primary hover:underline">Esqueci minha senha</Link>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={<ArrowRight className="size-4" />}>Entrar</Button>
      </form>
      <div className="panel mt-8 p-4">
        <p className="mb-3 flex items-center gap-2 text-xs font-medium text-muted"><ShieldCheck className="size-4 text-accent" /> Contas de demonstração</p>
        <div className="space-y-1.5">
          {DEMOS.map((d) => (
            <button key={d.email} disabled={loading} onClick={() => doLogin(d.email, DEMO_PASSWORD)} className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-sm transition hover:border-line-strong hover:bg-fg/[0.03]">
              <span className="truncate">{d.email}</span>
              <span className="font-mono text-[10px] tracking-wider text-accent uppercase">{ROLE_LABEL[d.role]}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 font-mono text-[11px] text-muted">Senha de todas: {DEMO_PASSWORD}</p>
      </div>
      <p className="mt-8 text-center text-sm text-muted">Ainda não tem conta? <Link to="/cadastro" className="font-medium text-primary hover:underline">Criar conta gratuita</Link></p>
    </AuthShell>
  );
}

export function Register() {
  const { topics } = useTopics();
  useDocumentTitle('Criar conta');
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [newsletter, setNewsletter] = useState(true);
  const [terms, setTerms] = useState(false);
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errs = {
    name: name.trim().length < 3 ? 'Informe seu nome.' : undefined,
    email: emailError(email),
    password: passwordError(password),
    confirm: confirmError(password, confirm),
    terms: !terms ? 'Aceite os termos para continuar.' : undefined,
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.values(errs).some(Boolean)) return;
    setLoading(true);
    setError(null);
    try {
      const r = await register({ name: name.trim(), email, interests, newsletter, password, passwordConfirm: confirm });
      // the account exists now; the next step is the e-mail code
      if (!r.verificationRequired) toast({ title: 'Conta criada!', description: 'Enviamos um código para confirmar seu e-mail.' });
      navigate(`/verificar-email?email=${encodeURIComponent(r.email)}`, { state: { preview: r.preview, justRegistered: true } });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Criar conta" subtitle="Gratuita, sem anúncios. Personalize o que você quer acompanhar.">
      <form noValidate onSubmit={submit} className="space-y-4">
        <Field label="Nome" error={touched ? errs.name : undefined}>
          {(id, d) => <Input id={id} aria-describedby={d} autoComplete="name" leading={<UserIcon className="size-4" />} value={name} onChange={(e) => setName(e.target.value)} invalid={touched && !!errs.name} />}
        </Field>
        <EmailField value={email} onChange={setEmail} error={touched ? errs.email : undefined} />
        <PasswordField label="Senha" value={password} onChange={setPassword} autoComplete="new-password" meter error={touched ? errs.password : undefined} hint="Mínimo de 8 caracteres. Misture letras maiúsculas, números e símbolos." />
        <PasswordField label="Repita a senha" value={confirm} onChange={setConfirm} autoComplete="new-password" error={touched || (confirm.length >= password.length && confirm.length > 0) ? errs.confirm : undefined} />
        <div>
          <p className="mb-2 text-[13px] font-medium text-fg/90">Interesses <span className="font-normal text-muted">(opcional)</span></p>
          <div className="flex flex-wrap gap-2">
            {topics.map((t) => <Chip key={t.slug} active={interests.includes(t.slug)} onClick={() => setInterests((xs) => (xs.includes(t.slug) ? xs.filter((x) => x !== t.slug) : [...xs, t.slug]))}>{t.name}</Chip>)}
          </div>
        </div>
        <Checkbox checked={newsletter} onChange={setNewsletter} label="Quero receber a newsletter semanal." />
        <div>
          <Checkbox checked={terms} onChange={setTerms} label={<>Li e aceito os <Link to="/termos" className="text-primary hover:underline">termos de uso</Link> e a <Link to="/privacidade" className="text-primary hover:underline">política de privacidade</Link>.</>} />
          {touched && errs.terms && <p className="mt-1 text-xs text-danger">{errs.terms}</p>}
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={<ArrowRight className="size-4" />}>Criar conta</Button>
      </form>
      <p className="mt-8 text-center text-sm text-muted">Já tem conta? <Link to="/login" className="font-medium text-primary hover:underline">Entrar</Link></p>
    </AuthShell>
  );
}

/** Confirms the e-mail with the 6-digit code sent on sign up. */
export function VerifyEmail() {
  useDocumentTitle('Confirmar e-mail');
  const { user, signIn } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { preview?: MailPreview; justRegistered?: boolean } | null;
  const [params] = useSearchParams();
  const [email, setEmail] = useState(maskEmail(params.get('email') ?? user?.email ?? ''));
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<MailPreview | undefined>(state?.preview);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(state?.justRegistered ? `Enviamos um código de 6 números para ${email}.` : null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emailError(email) || code.length !== 6) return setError(emailError(email) ?? 'O código tem 6 números.');
    setLoading(true);
    setError(null);
    try {
      const u = await authService.verifyEmail(email, code);
      signIn(u);
      toast({ title: 'E-mail confirmado!', description: 'Sua conta está pronta.' });
      navigate(homeFor(u));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (emailError(email)) return setError(emailError(email)!);
    setResending(true);
    setError(null);
    try {
      const r = await authService.resendVerification(email);
      setInfo(r.message ?? null);
      setPreview(r.preview);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell title="Confirme seu e-mail" subtitle="Digite o código de 6 números que enviamos para o seu e-mail. Ele vale por 30 minutos.">
      <form noValidate onSubmit={submit} className="space-y-4">
        <EmailField value={email} onChange={setEmail} />
        <Field label="Código de verificação">
          {(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" leading={<MailCheck className="size-4" />} value={code} onChange={(e) => setCode(maskCode(e.target.value))} className="font-mono text-lg tracking-[0.4em]" />}
        </Field>
        {info && <p className="rounded-lg border border-line bg-fg/[0.03] p-3 text-sm text-muted">{info}</p>}
        <MailPreviewNotice preview={preview} />
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={<ArrowRight className="size-4" />}>Confirmar e-mail</Button>
        <Button type="button" variant="ghost" className="w-full" loading={resending} icon={<RotateCw className="size-4" />} onClick={resend}>Reenviar código</Button>
      </form>
      {user && <p className="mt-8 text-center text-sm text-muted"><Link to={homeFor(user)} className="font-medium text-primary hover:underline">Confirmar depois</Link></p>}
    </AuthShell>
  );
}

/** "Esqueci minha senha": sends a temporary password by e-mail. */
export function ForgotPassword() {
  useDocumentTitle('Esqueci minha senha');
  const [params] = useSearchParams();
  const [email, setEmail] = useState(maskEmail(params.get('email') ?? ''));
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState<{ message?: string; preview?: MailPreview } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const err = emailError(email);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (err) return;
    setLoading(true);
    setError(null);
    try {
      setSent(await authService.forgotPassword(email));
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Esqueci minha senha" subtitle="Informe o e-mail da sua conta. Enviaremos uma senha temporária e um link para você criar uma nova senha.">
      {sent ? (
        <div className="space-y-4">
          <p className="rounded-xl border border-success/30 bg-success/10 p-4 text-sm">{sent.message}</p>
          <MailPreviewNotice preview={sent.preview} />
          <Button to={`/redefinir-senha?email=${encodeURIComponent(email)}`} size="lg" className="w-full" iconRight={<ArrowRight className="size-4" />}>Já recebi, redefinir senha</Button>
          <Button variant="ghost" className="w-full" onClick={() => setSent(null)}>Usar outro e-mail</Button>
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="space-y-4">
          <EmailField value={email} onChange={setEmail} error={touched ? err : undefined} autoFocus />
          {error && <ErrorBox>{error}</ErrorBox>}
          <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={<ArrowRight className="size-4" />}>Enviar senha temporária</Button>
        </form>
      )}
      <p className="mt-8 text-center text-sm text-muted">Lembrou a senha? <Link to="/login" className="font-medium text-primary hover:underline">Entrar</Link></p>
    </AuthShell>
  );
}

/** Link from the e-mail: temporary password + new password twice. */
export function ResetPassword() {
  useDocumentTitle('Redefinir senha');
  const { signIn } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [email, setEmail] = useState(maskEmail(params.get('email') ?? ''));
  const [temp, setTemp] = useState((location.state as { tempPassword?: string } | null)?.tempPassword ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // do not keep the temporary password in the browser history state
    if ((location.state as { tempPassword?: string } | null)?.tempPassword) window.history.replaceState({}, '');
  }, [location.state]);

  const errs = { email: emailError(email), temp: temp.trim() ? undefined : 'Cole a senha temporária que enviamos por e-mail.', password: passwordError(password), confirm: confirmError(password, confirm) };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.values(errs).some(Boolean)) return;
    setLoading(true);
    setError(null);
    try {
      const u = await authService.resetPassword({ email, tempPassword: temp.trim(), newPassword: password, newPasswordConfirm: confirm });
      signIn(u);
      toast({ title: 'Senha alterada!', description: 'Você já está conectado(a) com a nova senha.' });
      navigate(homeFor(u));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Redefinir senha" subtitle="Digite a senha temporária que enviamos por e-mail e escolha sua nova senha.">
      <form noValidate onSubmit={submit} className="space-y-4">
        <EmailField value={email} onChange={setEmail} error={touched ? errs.email : undefined} />
        <Field label="Senha temporária" error={touched ? errs.temp : undefined} hint="Vale por 1 hora a partir do envio.">
          {(id, d) => <Input id={id} aria-describedby={d} autoComplete="one-time-code" spellCheck={false} leading={<KeyRound className="size-4" />} value={temp} onChange={(e) => setTemp(e.target.value)} className="font-mono" invalid={touched && !!errs.temp} />}
        </Field>
        <PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" meter error={touched ? errs.password : undefined} />
        <PasswordField label="Repita a nova senha" value={confirm} onChange={setConfirm} autoComplete="new-password" error={touched || (confirm.length >= password.length && confirm.length > 0) ? errs.confirm : undefined} />
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={<ArrowRight className="size-4" />}>Salvar nova senha</Button>
      </form>
      <p className="mt-8 text-center text-sm text-muted">Não recebeu? <Link to={`/esqueci-senha${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="font-medium text-primary hover:underline">Enviar de novo</Link></p>
    </AuthShell>
  );
}
