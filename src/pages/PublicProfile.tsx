import { Navigate, useParams } from 'react-router-dom';
import { profilesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { personTo } from '@/utils/people';
import { Skeleton } from '@/components/ui/States';
import NotFound from './NotFound';

/** Old author pages (/perfis/<slug>): authors are accounts now, so this forwards to /perfil/<handle>#<tag>. */
export default function PublicProfile() {
  const { slug = '' } = useParams();
  const { data, loading, error } = useQuery(() => profilesService.getBySlug(slug), [slug], ['users']);
  const to = personTo(data ?? undefined);
  if (to) return <Navigate to={to} replace />;
  if (loading) return <div className="container-page py-16"><Skeleton className="h-64" /></div>;
  if (error || data) return <NotFound />;
  return null;
}
