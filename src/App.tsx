import { lazy, Suspense, useCallback, useState } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { PublicLayout } from '@/layouts/PublicLayout';
import { BlackHoleLoader } from '@/components/loaders/BlackHoleLoader';
import { RouteError } from '@/components/layout/RouteError';
import { retryImport } from '@/utils/chunkReload';
import Home from '@/pages/Home';

const Explore = lazy(retryImport(() => import('@/pages/Explore')));
const CategoryPage = lazy(retryImport(() => import('@/pages/CategoryPage')));
const Articles = lazy(retryImport(() => import('@/pages/Articles')));
const ArticleDetail = lazy(retryImport(() => import('@/pages/ArticleDetail')));
const News = lazy(retryImport(() => import('@/pages/News')));
const NewsDetail = lazy(retryImport(() => import('@/pages/NewsDetail')));
const Events = lazy(retryImport(() => import('@/pages/Events')));
const EventDetail = lazy(retryImport(() => import('@/pages/EventDetail')));
const Opportunities = lazy(retryImport(() => import('@/pages/Opportunities')));
const OpportunityDetail = lazy(retryImport(() => import('@/pages/OpportunityDetail')));
const Courses = lazy(retryImport(() => import('@/pages/Courses')));
const CourseDetail = lazy(retryImport(() => import('@/pages/CourseDetail')));
const Downloads = lazy(retryImport(() => import('@/pages/Multimedia')));
const Profile = lazy(retryImport(() => import('@/pages/Profile')));
const Login = lazy(retryImport(() => import('@/pages/Auth').then((m) => ({ default: m.Login }))));
const Register = lazy(retryImport(() => import('@/pages/Auth').then((m) => ({ default: m.Register }))));
const VerifyEmail = lazy(retryImport(() => import('@/pages/Auth').then((m) => ({ default: m.VerifyEmail }))));
const ForgotPassword = lazy(retryImport(() => import('@/pages/Auth').then((m) => ({ default: m.ForgotPassword }))));
const ResetPassword = lazy(retryImport(() => import('@/pages/Auth').then((m) => ({ default: m.ResetPassword }))));
const PublicProfile = lazy(retryImport(() => import('@/pages/PublicProfile')));
const PersonProfile = lazy(retryImport(() => import('@/pages/PersonProfile')));
const StaticPage = lazy(retryImport(() => import('@/pages/StaticPage')));
const PrivacyPolicy = lazy(retryImport(() => import('@/pages/legal/PrivacyPolicy')));
const TermsOfUse = lazy(retryImport(() => import('@/pages/legal/TermsOfUse')));
const Unsubscribe = lazy(retryImport(() => import('@/pages/Unsubscribe')));
const NotFound = lazy(retryImport(() => import('@/pages/NotFound')));

const AdminLayout = lazy(retryImport(() => import('@/layouts/AdminLayout')));
const Dashboard = lazy(retryImport(() => import('@/pages/admin/Dashboard')));
const AdminArticles = lazy(retryImport(() => import('@/pages/admin/AdminArticles')));
const ArticleEditorPage = lazy(retryImport(() => import('@/pages/admin/ArticleEditorPage')));
const AdminNews = lazy(retryImport(() => import('@/pages/admin/AdminNews')));
const AdminEvents = lazy(retryImport(() => import('@/pages/admin/AdminEvents')));
const NewsEditorPage = lazy(retryImport(() => import('@/pages/admin/NewsEditorPage')));
const EventEditorPage = lazy(retryImport(() => import('@/pages/admin/EventEditorPage')));
const AdminMedia = lazy(retryImport(() => import('@/pages/admin/AdminMedia')));
const AdminUsers = lazy(retryImport(() => import('@/pages/admin/AdminUsers')));
const AdminAdmins = lazy(retryImport(() => import('@/pages/admin/AdminAdmins')));
const AdminSettings = lazy(retryImport(() => import('@/pages/admin/AdminSettings')));
const AdminSupporters = lazy(retryImport(() => import('@/pages/admin/AdminSupporters')));
const AdminTopics = lazy(retryImport(() => import('@/pages/admin/AdminTopics')));
const AdminLevels = lazy(retryImport(() => import('@/pages/admin/AdminLevels')));
const AdminHome = lazy(retryImport(() => import('@/pages/admin/AdminHome')));
const AdminComments = lazy(retryImport(() => import('@/pages/admin/AdminComments')));
const AdminNewsletter = lazy(retryImport(() => import('@/pages/admin/AdminNewsletter')));
const AdminTicker = lazy(retryImport(() => import('@/pages/admin/AdminTicker')));
const AdminOpportunities = lazy(retryImport(() => import('@/pages/admin/AdminOpportunities')));
const AdminCourses = lazy(retryImport(() => import('@/pages/admin/AdminCourses')));
const CourseEditorPage = lazy(retryImport(() => import('@/pages/admin/CourseEditorPage')));
const Live = lazy(retryImport(() => import('@/pages/Live')));
const LiveRoom = lazy(retryImport(() => import('@/pages/LiveRoom')));
const Certificates = lazy(retryImport(() => import('@/pages/Certificates')));
const CertificateView = lazy(retryImport(() => import('@/pages/CertificateView')));

const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    errorElement: <RouteError />,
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
      { path: '/vagas', element: <Opportunities /> },
      { path: '/vagas/:slug', element: <OpportunityDetail /> },
      { path: '/cursos', element: <Courses /> },
      { path: '/cursos/:slug', element: <CourseDetail /> },
      { path: '/downloads', element: <Downloads /> },
      { path: '/multimidia', element: <Navigate to="/downloads" replace /> },
      { path: '/perfil', element: <Profile /> },
      { path: '/perfil/:handle', element: <PersonProfile /> },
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
    errorElement: <RouteError />,
    // the panel's code loads on demand: show a loader instead of failing (React error #426)
    element: <Suspense fallback={<BlackHoleLoader fullscreen={false} />}><AdminLayout /></Suspense>,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'artigos', element: <AdminArticles /> },
      { path: 'artigos/novo', element: <ArticleEditorPage /> },
      { path: 'artigos/:id/editar', element: <ArticleEditorPage /> },
      { path: 'noticias', element: <AdminNews /> },
      { path: 'noticias/nova', element: <NewsEditorPage /> },
      { path: 'noticias/:id/editar', element: <NewsEditorPage /> },
      { path: 'eventos', element: <AdminEvents /> },
      { path: 'eventos/novo', element: <EventEditorPage /> },
      { path: 'eventos/:id/editar', element: <EventEditorPage /> },
      { path: 'vagas', element: <AdminOpportunities /> },
      { path: 'cursos', element: <AdminCourses /> },
      { path: 'cursos/novo', element: <CourseEditorPage /> },
      { path: 'cursos/:id/editar', element: <CourseEditorPage /> },
      { path: 'downloads', element: <AdminMedia /> },
      { path: 'multimidia', element: <Navigate to="/admin/downloads" replace /> },
      { path: 'apoiadores', element: <AdminSupporters /> },
      { path: 'pagina-inicial', element: <AdminHome /> },
      { path: 'perfis', element: <Navigate to="/admin/usuarios" replace /> },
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
