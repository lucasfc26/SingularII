import { Suspense, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays, ExternalLink, Handshake, FileText, Images, LayoutDashboard, LogOut, Menu, Newspaper, Settings, ShieldCheck, Users, X,
  GalleryHorizontal, Shapes, Gauge, Contact, MessagesSquare, Mail, Radio, Briefcase, GraduationCap,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { BlackHoleLoader } from '@/components/loaders/BlackHoleLoader';
import { NoPermission } from '@/components/admin/AdminUI';
import { ROLE_LABEL, isStaff, pageForPath } from '@/utils/permissions';
import { API_MODE } from '@/services/http';
import { DEMO_PASSWORD } from '@/data/users';
import type { Role } from '@/types';
import { cn } from '@/utils/cn';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { useClickOutside } from '@/hooks/dom';
import { ChevronDown, LogOut as LogOutIcon, UserRound } from 'lucide-react';

/** Photo in the panel header: opens "Meu perfil" and "Sair". */
function AccountMenu({ name, email, hue, avatar, roleLabel, onLogout }: { name: string; email: string; hue: string; avatar?: string; roleLabel: string; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useClickOutside(ref, () => setOpen(false), open);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-fg/90 transition hover:bg-fg/5';
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-2.5 rounded-full py-1 pr-2 pl-1 transition hover:bg-fg/[0.06]" aria-haspopup="menu" aria-expanded={open} aria-label="Menu da conta">
        <Avatar name={name} hue={hue} src={avatar} size={32} />
        <span className="hidden text-left text-xs leading-tight md:block">
          <span className="block font-medium text-fg">{name}</span>
          <span className="block text-muted">{roleLabel}</span>
        </span>
        <ChevronDown className={cn('hidden size-3.5 text-muted transition-transform md:block', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full right-0 z-50 mt-2 w-60 origin-top-right rounded-xl border border-line bg-surface p-1.5 shadow-2xl"
          >
            <div className="border-b border-line px-3 pt-1.5 pb-2.5">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="truncate text-xs text-muted">{email}</p>
            </div>
            <button role="menuitem" onClick={() => { setOpen(false); navigate('/perfil'); }} className={cn(item, 'mt-1')}>
              <UserRound className="size-4 text-muted" /> Meu perfil
            </button>
            <button role="menuitem" onClick={() => { setOpen(false); onLogout(); }} className={cn(item, 'hover:bg-danger/10 hover:text-danger')}>
              <LogOutIcon className="size-4 text-muted" /> Sair
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Icons for the sidebar items that come from the features table. */
const ICONS: Record<string, typeof FileText> = {
  dashboard: LayoutDashboard, articles: FileText, news: Newspaper, events: CalendarDays, downloads: Images, supporters: Handshake,
  profiles: Contact, comments: MessagesSquare, newsletter: Mail, ticker: Radio, home: GalleryHorizontal, topics: Shapes, levels: Gauge,
  users: Users, admins: ShieldCheck, settings: Settings, opportunities: Briefcase, courses: GraduationCap,
};

function AdminGate() {
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState<string | null>(null);
  const enter = async (email: string) => {
    setLoading(email);
    try {
      await login(email, DEMO_PASSWORD);
    } finally {
      setLoading(null);
    }
  };
  return (
    <div className="nebula-bg flex min-h-dvh items-center justify-center px-5">
      <div className="panel w-full max-w-md p-8">
        <Logo />
        <h1 className="mt-8 font-display text-2xl font-semibold">Área administrativa</h1>
        <p className="mt-2 text-sm text-muted">
          {user ? `Sua conta (${ROLE_LABEL[user.role]}) não tem acesso ao painel.` : 'Entre com uma conta da equipe para continuar.'}
          {!API_MODE && ' Para explorar a demonstração, escolha um perfil:'}
        </p>
        {API_MODE ? (
          !user && <Button className="mt-6 w-full" onClick={() => navigate('/login')}>Entrar</Button>
        ) : (
        <div className="mt-6 space-y-2">
          {[
            ['admin@singularii.ciencia', 'superadmin'],
            ['administrador@singularii.ciencia', 'admin'],
            ['editora@singularii.ciencia', 'editor'],
            ['colaborador@singularii.ciencia', 'colaborador'],
          ].map(([email, role]) => (
            <button key={email} onClick={() => enter(email!)} disabled={!!loading} className="flex w-full items-center justify-between rounded-xl border border-line px-4 py-3 text-left transition hover:border-line-strong hover:bg-fg/[0.03]">
              <span>
                <span className="block text-sm font-medium">{ROLE_LABEL[role as Role]}</span>
                <span className="block text-xs text-muted">{email}</span>
              </span>
              {loading === email ? <span className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" /> : <span className="font-mono text-[10px] text-accent">ENTRAR →</span>}
            </button>
          ))}
        </div>
        )}
        <div className="mt-6 flex justify-between">
          <Button variant="ghost" size="sm" onClick={() => navigate('/')}>Voltar ao site</Button>
          {user && <Button variant="ghost" size="sm" onClick={logout}>Sair</Button>}
        </div>
      </div>
    </div>
  );
}

export default function AdminLayout() {
  const { user, role, pages, featuresLoading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  if (!user || !isStaff(user.role)) return <AdminGate />;
  // a route only opens when its page feature is granted (typing the URL does not bypass the menu)
  const page = pageForPath(pathname);
  const allowed = !!page && pages.some((p) => p.key === page.key);
  if (!featuresLoading && pathname.replace(/\/$/, '') === '/admin' && !allowed && pages[0]) return <Navigate to={pages[0].path} replace />;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Logo />
        <span className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[9px] tracking-widest text-muted uppercase">Admin</span>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4" aria-label="Administração">
        {/* only the pages granted to the role exist in the menu */}
        {pages.map(({ key, path: to, label, icon }) => {
          const Icon = ICONS[icon] ?? FileText;
          return (
            <NavLink
              key={key}
              to={to}
              end={to === '/admin'}
              className={({ isActive }) => cn('relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition', isActive ? 'bg-fg/[0.07] font-medium text-fg' : 'text-muted hover:bg-fg/[0.04] hover:text-fg')}
            >
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="admin-nav" className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-accent" />}
                  <Icon className="size-4" />
                  {label}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
      <div className="border-t border-line p-3">
        <a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted transition hover:bg-fg/[0.04] hover:text-fg">
          <ExternalLink className="size-4" /> Ver site
        </a>
        <button onClick={() => { logout(); navigate('/'); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted transition hover:bg-fg/[0.04] hover:text-fg">
          <LogOut className="size-4" /> Sair
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-bg">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-line bg-bg-2 lg:block">{sidebar}</aside>
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-50 bg-[#02030a]/60 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 w-72 border-r border-line bg-bg-2 lg:hidden" initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}>
              <button onClick={() => setOpen(false)} className="absolute top-4 right-3 rounded-lg p-1.5 text-muted" aria-label="Fechar menu"><X className="size-5" /></button>
              {sidebar}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-bg/95 px-4 md:px-8">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-fg lg:hidden" aria-label="Abrir menu"><Menu className="size-5" /></button>
          <div className="flex-1" />
          <ThemeToggle />
          <NotificationBell />
          <AccountMenu name={user.name} email={user.email} hue={user.hue} avatar={user.avatar} roleLabel={ROLE_LABEL[role as Role]} onLogout={() => { logout(); navigate('/'); }} />
        </header>
        <main className="mx-auto max-w-[1400px] px-4 py-8 md:px-8 md:py-10">
          <Suspense fallback={<BlackHoleLoader fullscreen={false} />}>
            <motion.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
              {featuresLoading ? <BlackHoleLoader fullscreen={false} /> : allowed ? <Outlet /> : <NoPermission what={`abrir "${page?.label ?? 'esta página'}"`} />}
            </motion.div>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
