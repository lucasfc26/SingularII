import { Suspense, useEffect } from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { BlackHoleLoader } from '@/components/loaders/BlackHoleLoader';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { isStaff } from '@/utils/permissions';
import { MaintenancePage } from '@/pages/Maintenance';
import { CookieConsent } from '@/components/legal/CookieConsent';
import NotFound from '@/pages/NotFound';
import { sectionForPath } from '@/utils/sections';

/** Pages visitors can still open during maintenance (the team signs in through them). */
const OPEN_DURING_MAINTENANCE = ['/login', '/esqueci-senha', '/redefinir-senha', '/verificar-email', '/newsletter/cancelar'];

export function RouteFallback() {
  return <BlackHoleLoader fullscreen={false} />;
}

export function PublicLayout() {
  const outlet = useOutlet();
  const { pathname } = useLocation();
  const { settings, loading: settingsLoading, sectionOn } = useSiteSettings();
  const { user } = useAuth();
  const staff = isStaff(user?.role);

  useEffect(() => {
    const t = setTimeout(() => ScrollTrigger.refresh(), 400);
    return () => clearTimeout(t);
  }, [pathname]);

  // pages switched off by the superadmin don't exist (404) — for everyone, the team included
  const section = sectionForPath(pathname);
  const page = !section ? outlet : settingsLoading ? <RouteFallback /> : sectionOn(section) ? outlet : <NotFound />;

  if (settings.maintenanceMode && !staff && !OPEN_DURING_MAINTENANCE.includes(pathname)) return <MaintenancePage message={settings.maintenanceMessage} />;

  return (
    <div className="relative min-h-dvh">
      {settings.maintenanceMode && staff && (
        <div className="fixed inset-x-0 bottom-0 z-[60] border-t border-warning/40 bg-warning/15 px-4 py-2 text-center text-xs text-warning backdrop-blur" role="status">
          Modo de manutenção ativo: visitantes veem o aviso de manutenção. Você vê o site porque faz parte da equipe.
        </div>
      )}
      <Header />
      <AnimatePresence mode="wait" onExitComplete={() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })}>
        <motion.main
          id="conteudo"
          key={pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
          className="relative"
        >
          <Suspense fallback={<RouteFallback />}>{page}</Suspense>
        </motion.main>
      </AnimatePresence>
      <Footer />
      <CookieConsent />
    </div>
  );
}
