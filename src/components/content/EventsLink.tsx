import type { ReactNode } from 'react';
import { Button } from '../ui/Button';
import { useSiteSettings } from '@/contexts/SettingsContext';

/** Button to the events page; nothing while Eventos is switched off (it would lead to a 404). */
export function EventsLink({ children, variant }: { children: ReactNode; variant?: 'secondary' }) {
  const { sectionOn } = useSiteSettings();
  if (!sectionOn('events')) return null;
  return <Button to="/eventos" variant={variant}>{children}</Button>;
}
