import { lazy, Suspense, useCallback, useState } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { PublicLayout } from '@/layouts/PublicLayout';
import { BlackHoleLoader } from '@/components/loaders/BlackHoleLoader';
import Home from '@/pages/Home';

const Explore = lazy(() => import('@/pages/Explore'));
const CategoryPage = lazy(() => import('@/pages/CategoryPage'));
const Articles = lazy(() => import('@/pages/Articles'));
const ArticleDetail = lazy(() => import('@/pages/ArticleDetail'));
const News = lazy(() => import('@/pages/News'));
const NewsDetail = lazy(() => import('@/pages/NewsDetail'));
const Events = lazy(() => import('@/pages/Events'));
const EventDetail = lazy(() => import('@/pages/EventDetail'));
const Downloads = lazy(() => import('@/pages/Multimedia'));
const Profile = lazy(() => import('@/pages/Profile'));
const Login = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.Register })));
const VerifyEmail = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.VerifyEmail })));
const ForgotPassword = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.ResetPassword })));
const PublicProfile = lazy(() => import('@/pages/PublicProfile'));
const StaticPage = lazy(() => import('@/pages/StaticPage'));
const PrivacyPolicy = lazy(() => import('@/pages/legal/PrivacyPolicy'));
const TermsOfUse = lazy(() => import('@/pages/legal/TermsOfUse'));
const Unsubscribe = lazy(() => import('@/pages/Unsubscribe'));
const NotFound = lazy(() => import('@/pages/NotFound'));

const AdminLayout = lazy(() => import('@/layouts/AdminLayout'));
const Dashboard = lazy(() => import('@/pages/admin/Dashboard'));
const AdminArticles = lazy(() => import('@/pages/admin/AdminArticles'));
const ArticleEditorPage = lazy(() => import('@/pages/admin/ArticleEditorPage'));
const AdminNews = lazy(() => import('@/pages/admin/AdminNews'));
const AdminEvents = lazy(() => import('@/pages/admin/AdminEvents'));
const AdminMedia = lazy(() => import('@/pages/admin/AdminMedia'));
const AdminUsers = lazy(() => import('@/pages/admin/AdminUsers'));
const AdminAdmins = lazy(() => import('@/pages/admin/AdminAdmins'));
const AdminSettings = lazy(() => import('@/pages/admin/AdminSettings'));
const AdminSupporters = lazy(() => import('@/pages/admin/AdminSupporters'));
const AdminTopics = lazy(() => import('@/pages/admin/AdminTopics'));
const AdminLevels = lazy(() => import('@/pages/admin/AdminLevels'));
const AdminHome = lazy(() => import('@/pages/admin/AdminHome'));
const AdminProfiles = lazy(() => import('@/pages/admin/AdminProfiles'));
const AdminComments = lazy(() => import('@/pages/admin/AdminComments'));
const AdminNewsletter = lazy(() => import('@/pages/admin/AdminNewsletter'));
const AdminTicker = lazy(() => import('@/pages/admin/AdminTicker'));
const Live = lazy(() => import('@/pages/Live'));
const LiveRoom = lazy(() => import('@/pages/LiveRoom'));
const Certificates = lazy(() => import('@/pages/Certificates'));
const CertificateView = lazy(() => import('@/pages/CertificateView'));

const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/explorar', element: <Explore /> },
      { path: '/categorias/:slug', element: <CategoryPage /> },
      { path: '/artigos', element: <Articles /> },
      { path: '/artigos/:slug', element: <ArticleDetail /> },
      { path: '/noticias', element: <News /> },
      { path: '/noticias/:slug', element: <NewsDetail /> },
      { path: '/eventos', element: <Events /> },
      { path: '/eventos/:slug', element: <EventDetail /> },
      { path: '/downloads', element: <Downloads /> },
      { path: '/multimidia', element: <Navigate to="/downloads" replace /> },
      { path: '/perfil', element: <Profile /> },
      { path: '/certificados', element: <Certificates /> },
      { path: '/certificados/verificar/:code', element: <CertificateView /> },
      { path: '/certificados/:code', element: <CertificateView /> },
      { path: '/login', element: <Login /> },
      { path: '/cadastro', element: <Register /> },
      { path: '/verificar-email', element: <VerifyEmail /> },
      { path: '/esqueci-senha', element: <ForgotPassword /> },
      { path: '/redefinir-senha', element: <ResetPassword /> },
      { path: '/perfis/:slug', element: <PublicProfile /> },
      { path: '/newsletter/cancelar', element: <Unsubscribe /> },
      { path: '/ao-vivo', element: <Live /> },
      { path: '/ao-vivo/:slug', element: <LiveRoom /> },
      { path: '/sobre', element: <StaticPage page="sobre" /> },
      { path: '/contato', element: <StaticPage page="contato" /> },
      { path: '/privacidade', element: <PrivacyPolicy /> },
      { path: '/termos', element: <TermsOfUse /> },
      { path: '*', element: <NotFound /> },
    ],
  },
  {
    path: '/admin',
    // the panel's code loads on demand: show a loader instead of failing (React error #426)
    element: <Suspense fallback={<BlackHoleLoader fullscreen={false} />}><AdminLayout /></Suspense>,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'artigos', element: <AdminArticles /> },
      { path: 'artigos/novo', element: <ArticleEditorPage /> },
      { path: 'artigos/:id/editar', element: <ArticleEditorPage /> },
      { path: 'noticias', element: <AdminNews /> },
      { path: 'eventos', element: <AdminEvents /> },
      { path: 'downloads', element: <AdminMedia /> },
      { path: 'multimidia', element: <Navigate to="/admin/downloads" replace /> },
      { path: 'apoiadores', element: <AdminSupporters /> },
      { path: 'pagina-inicial', element: <AdminHome /> },
      { path: 'perfis', element: <AdminProfiles /> },
      { path: 'comentarios', element: <AdminComments /> },
      { path: 'newsletter', element: <AdminNewsletter /> },
      { path: 'faixa-agora', element: <AdminTicker /> },
      { path: 'temas', element: <AdminTopics /> },
      { path: 'niveis', element: <AdminLevels /> },
      { path: 'usuarios', element: <AdminUsers /> },
      { path: 'administradores', element: <AdminAdmins /> },
      { path: 'configuracoes', element: <AdminSettings /> },
    ],
  },
]);

export default function App() {
  const [booting, setBooting] = useState(() => {
    // intro only when the visit starts on the home page: links to an article,
    // event, etc. open straight away
    if (window.location.pathname !== '/') return false;
    try {
      return !sessionStorage.getItem('horizonte:booted');
    } catch {
      return true;
    }
  });
  const done = useCallback(() => {
    setBooting(false);
    try {
      sessionStorage.setItem('horizonte:booted', '1');
    } catch {
      /* noop */
    }
  }, []);
  return (
    <>
      {/* navigations run as transitions: the current page stays until the next one has loaded */}
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
      <AnimatePresence>{booting && <BlackHoleLoader key="boot" onDone={done} />}</AnimatePresence>
    </>
  );
}
