import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Award, LayoutDashboard, LogOut, Menu, Search, User as UserIcon, X } from 'lucide-react';
import { Logo } from './Logo';
import { INSTITUTION } from '@/data/institution';
import { ThemeToggle } from './ThemeToggle';
import { SearchModal } from './SearchModal';
import { NotificationBell } from './NotificationBell';
import { liveService } from '@/services/community';
import { Avatar } from '../ui/Misc';
import { useScrolled, useClickOutside } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { sectionForPath } from '@/utils/sections';
import { isStaff, ROLE_LABEL } from '@/utils/permissions';
import { cn } from '@/utils/cn';

export const NAV = [
  { to: '/', label: 'Início', end: true },
  { to: '/explorar', label: 'Explorar' },
  { to: '/artigos', label: 'Artigos' },
  { to: '/noticias', label: 'Notícias' },
  { to: '/eventos', label: 'Eventos' },
  { to: '/ao-vivo', label: 'Ao Vivo' },
  { to: '/vagas', label: 'Vagas' },
  { to: '/cursos', label: 'Cursos' },
  { to: '/downloads', label: 'Downloads' },
];

/** Menu items without the pages the superadmin switched off. */
export function useNav() {
  const { sectionOn } = useSiteSettings();
  return NAV.filter((item) => {
    const s = sectionForPath(item.to);
    return !s || sectionOn(s);
  });
}

/** Whether some event is on air now (red dot on "Ao Vivo"); checked at most every 2 min. */
let liveCache: { at: number; value: boolean } | null = null;
function useOnAir(enabled: boolean) {
  const [onAir, setOnAir] = useState(liveCache?.value ?? false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const check = () => {
      if (liveCache && Date.now() - liveCache.at < 120_000) return setOnAir(liveCache.value);
      liveService.list().then((r) => {
        liveCache = { at: Date.now(), value: r.now.length > 0 };
        if (alive) setOnAir(liveCache.value);
      }).catch(() => undefined);
    };
    check();
    const t = window.setInterval(check, 120_000);
    return () => { alive = false; window.clearInterval(t); };
  }, [enabled]);
  return enabled && onAir;
}

function ProfileMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useClickOutside(ref, () => setOpen(false), open);

  if (!user)
    return (
      <Link to="/login" className="flex h-9 items-center gap-2 rounded-full bg-fg px-3.5 text-[13px] font-medium text-bg transition hover:opacity-90">
        <UserIcon className="size-4" aria-hidden />
        <span className="hidden sm:inline">Entrar</span>
      </Link>
    );

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="rounded-full p-0.5 transition hover:ring-2 hover:ring-line-strong" aria-haspopup="menu" aria-expanded={open} aria-label="Menu da conta">
        <Avatar name={user.name} hue={user.hue} src={user.avatar} size={32} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            // solid on purpose: inside the header's blurred pill a second backdrop blur has nothing to blur, so a translucent background let the page show through
            className="absolute top-12 right-0 w-60 origin-top-right rounded-xl border border-line bg-surface p-1.5 shadow-2xl"
          >
            <div className="border-b border-line px-3 py-2.5">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
              <p className="mt-1 font-mono text-[10px] tracking-widest text-accent uppercase">{ROLE_LABEL[user.role]}</p>
            </div>
            <button role="menuitem" onClick={() => { setOpen(false); navigate('/perfil'); }} className="mt-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-fg/90 hover:bg-fg/5">
              <UserIcon className="size-4 text-muted" /> Meu perfil
            </button>
            <button role="menuitem" onClick={() => { setOpen(false); navigate('/certificados'); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-fg/90 hover:bg-fg/5">
              <Award className="size-4 text-muted" /> Meus certificados
            </button>
            {isStaff(user.role) && (
              <button role="menuitem" onClick={() => { setOpen(false); navigate('/admin'); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-fg/90 hover:bg-fg/5">
                <LayoutDashboard className="size-4 text-muted" /> Painel administrativo
              </button>
            )}
            <button role="menuitem" onClick={() => { setOpen(false); logout(); navigate('/'); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-fg/90 hover:bg-fg/5">
              <LogOut className="size-4 text-muted" /> Sair
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Header() {
  const scrolled = useScrolled(40);
  const nav = useNav();
  const onAir = useOnAir(nav.some((n) => n.to === '/ao-vivo'));
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setMenu(false);
  }, [pathname]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch((s) => !s);
      }
      if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, [contenteditable]')) {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[200] focus:rounded-lg focus:bg-fg focus:px-4 focus:py-2 focus:text-bg">
        Pular para o conteúdo
      </a>
      <motion.header
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.9, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none fixed inset-x-0 top-0 z-[90] flex flex-col items-center px-3 pt-3 sm:pt-4"
      >
        <AnimatePresence initial={false}>
          {!scrolled && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.3 }}
              className="pointer-events-auto flex items-center gap-2 overflow-hidden pb-2 font-mono text-[12px] tracking-[0.12em] text-muted uppercase sm:text-[12.6px]"
            >
              <a
                href={INSTITUTION.universityUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 transition-opacity hover:opacity-80"
                aria-label={`${INSTITUTION.name} (abre ufc.br)`}
              >
                <img src="/logos/ufc-brasao.webp" alt="" width={13} height={17} className="h-[17px] w-auto shrink-0" aria-hidden />
                <span className="text-[#28A348]">{INSTITUTION.name}</span>
              </a>
              <span className="hidden sm:inline" aria-hidden>·</span>
              <a
                href={INSTITUTION.departmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden text-[#3366CC] transition-opacity hover:opacity-80 sm:inline"
                aria-label={`${INSTITUTION.sector} (abre fisica.ufc.br/portal)`}
              >
                {INSTITUTION.sector}
              </a>
              <a
                href={INSTITUTION.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-2 text-accent transition-opacity hover:opacity-80 sm:flex"
                aria-label={`Pós-Graduação em Física (abre ${INSTITUTION.urlLabel})`}
              >
                <span className="hidden md:inline"><span className="text-muted">· </span>{INSTITUTION.urlLabel}</span>
                {/* dark theme: version with white letters (the original's are black) */}
                <img src="/logos/fisica-ufc.png" alt="" width={24} height={17} className="h-[17px] w-auto shrink-0 dark:hidden" aria-hidden />
                <img src="/logos/fisica-ufc-branco.png" alt="" width={24} height={17} className="hidden h-[17px] w-auto shrink-0 dark:block" aria-hidden />
              </a>
            </motion.div>
          )}
        </AnimatePresence>
        <div
          className={cn(
            'glass pointer-events-auto flex w-full items-center justify-between gap-2 rounded-full transition-all duration-500 ease-[var(--ease-out-expo)] lg:w-auto',
            // right padding matches the left one visually (the avatar is round, the logo is not)
            scrolled ? 'max-w-[1140px] py-1.5 pr-1.5 pl-4 lg:pr-3.5' : 'max-w-[1220px] py-2 pr-2 pl-5 lg:pr-4',
          )}
          style={{
            background: scrolled ? 'var(--header-bg-scrolled)' : 'var(--header-bg)',
            borderColor: scrolled ? 'var(--header-rim-scrolled)' : 'var(--header-rim)',
            boxShadow: 'var(--header-shine)',
          }}
        >
          <div className="shrink-0 lg:mr-3 xl:mr-8"><Logo responsiveCompact /></div>
          <nav aria-label="Principal" className="hidden lg:block">
            <ul className={cn('flex items-center transition-all duration-500', scrolled ? 'mx-2 gap-0 xl:mx-3' : 'mx-3 gap-0.5 xl:mx-6')}>
              {nav.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className={({ isActive }) => cn('relative block rounded-full px-2 py-1.5 text-[13.5px] whitespace-nowrap transition-colors xl:px-3', isActive ? 'text-fg' : 'text-muted hover:text-fg')}>
                    {({ isActive }) => (
                      <>
                        {isActive && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-fg/[0.08] ring-1 ring-line-strong" transition={{ type: 'spring', stiffness: 480, damping: 36 }} />}
                        <span className="relative inline-flex items-center gap-1.5">
                          {item.to === '/ao-vivo' && onAir && <span className="size-1.5 animate-pulse rounded-full bg-danger" aria-label="transmissão acontecendo agora" />}
                          {item.label}
                        </span>
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={() => setSearch(true)}
              className="flex h-9 items-center gap-2 rounded-full px-2.5 text-muted transition hover:bg-fg/[0.07] hover:text-fg"
              aria-label="Pesquisar (Ctrl+K)"
            >
              <Search className="size-[17px]" />
              <kbd className="hidden rounded border border-line px-1.5 font-mono text-[10px] xl:inline">⌘K</kbd>
            </button>
            <ThemeToggle />
            <NotificationBell />
            <ProfileMenu />
            <button onClick={() => setMenu((m) => !m)} className="grid size-9 place-items-center rounded-full text-fg transition hover:bg-fg/[0.07] lg:hidden" aria-label={menu ? 'Fechar menu' : 'Abrir menu'} aria-expanded={menu}>
              {menu ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
      </motion.header>

      <AnimatePresence>
        {menu && (
          <>
            <motion.div className="fixed inset-0 z-[85] bg-[#02030a]/50 backdrop-blur-sm lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(false)} />
            <motion.nav
              aria-label="Menu móvel"
              initial={{ opacity: 0, y: -16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              className={cn('glass fixed inset-x-3 z-[89]', scrolled ? 'top-[68px]' : 'top-[92px]', ' origin-top rounded-2xl p-2 shadow-2xl lg:hidden')}
              style={{ background: 'var(--glass-strong)' }}
            >
              {nav.map((item, i) => (
                <motion.div key={item.to} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
                  <NavLink to={item.to} end={item.end} className={({ isActive }) => cn('flex items-center justify-between rounded-xl px-4 py-3.5 font-display text-lg', isActive ? 'bg-fg/[0.07] text-fg' : 'text-fg/80')}>
                    {item.label}
                    <span className="font-mono text-[10px] text-muted">{String(i + 1).padStart(2, '0')}</span>
                  </NavLink>
                </motion.div>
              ))}
            </motion.nav>
          </>
        )}
      </AnimatePresence>

      <SearchModal open={search} onClose={() => setSearch(false)} />
    </>
  );
}
