import { createContext, useContext, type ReactNode } from 'react';
import type { PlatformSettings } from '@/types';
import { settingsService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { sectionEnabled, type SiteSection } from '@/utils/sections';

const DEFAULTS: PlatformSettings = {
  id: 'settings', name: 'SingularII', tagline: '', contactEmail: '', defaultTheme: 'dark',
  registrationsEnabled: true, newsletterEnabled: true, commentsEnabled: false, maintenanceMode: false,
};

interface SettingsCtx {
  settings: PlatformSettings;
  loading: boolean;
  /** Address for a purpose, falling back to the main contact e-mail. */
  email: (kind: 'contact' | 'editorial' | 'events' | 'press' | 'privacy') => string;
  /** Whether a main page (Notícias, Artigos, Eventos, Ao Vivo, Vagas) is switched on. */
  sectionOn: (key: SiteSection) => boolean;
}

const Ctx = createContext<SettingsCtx | null>(null);

/** Platform settings (Configurações) for the whole site: e-mails, switches, maintenance. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const { data, loading } = useQuery(() => settingsService.get(), [], ['settings']);
  const settings = { ...DEFAULTS, ...data };
  const pick = { contact: settings.contactEmail, editorial: settings.editorialEmail, events: settings.eventsEmail, press: settings.pressEmail, privacy: settings.privacyEmail };
  return <Ctx.Provider value={{ settings, loading, email: (k) => pick[k] || settings.contactEmail, sectionOn: (k) => sectionEnabled(settings, k) }}>{children}</Ctx.Provider>;
}

export function useSiteSettings() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSiteSettings must be used within SettingsProvider');
  return c;
}
