import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './env.js';
import { prisma } from './db.js';
import { optionalAuth } from './lib/auth.js';
import { errorHandler } from './lib/errors.js';
import { articlesRouter, categoriesRouter, eventsRouter, mediaRouter, newsRouter, supportersRouter } from './routes/content.js';
import { homeRouter, levelsRouter, topicsRouter } from './routes/taxonomy.js';
import { authRouter, usersRouter } from './routes/users.js';
import { certificatesRouter, eventActionsRouter, registrationsRouter } from './routes/events.js';
import { newsletterRouter, settingsRouter, subscribersRouter } from './routes/misc.js';
import { commentsRouter, featuresRouter, statsRouter, uploadsRouter, viewsRouter } from './routes/platform.js';
import { liveRouter, notificationsRouter, tickerRouter } from './routes/community.js';
import { peopleRouter, profilesRouter } from './routes/people.js';
import { opportunitiesRouter } from './routes/opportunities.js';
import { coursesRouter } from './routes/courses.js';
import { getSettings } from './lib/settings.js';
import { isStaff } from './lib/permissions.js';

/** Routes visitors still reach during maintenance (sign-in for the team, settings for the notice). */
const MAINTENANCE_OPEN = ['/health', '/auth', '/settings', '/features', '/newsletter/unsubscribe'];

/**
 * Main pages the superadmin can switch off (Configurações → Páginas do site).
 * Off, visitors get 404 (lists come back empty so pages that merely mention
 * the content keep working); the team still reaches everything for the panel.
 */
const SECTION_GATES: { prefix: string; setting: 'articlesEnabled' | 'newsEnabled' | 'eventsEnabled' | 'liveEnabled' }[] = [
  { prefix: '/articles', setting: 'articlesEnabled' },
  { prefix: '/news', setting: 'newsEnabled' },
  { prefix: '/events', setting: 'eventsEnabled' },
  { prefix: '/live', setting: 'liveEnabled' },
];

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // behind nginx: use the real client IP (rate limiting)
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(','), credentials: false }));
  // files go to /api/uploads (raw body); JSON only carries small images
  app.use(express.json({ limit: '12mb' }));
  app.use(optionalAuth);

  const api = express.Router();
  api.get('/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', time: new Date().toISOString() });
  });
  // Maintenance mode: only the team uses the API; visitors get 503 (the site shows the notice)
  api.use(async (req, res, next) => {
    try {
      const s = await getSettings();
      // stored files stay readable (ids are random UUIDs): <img>/<video> tags send no token,
      // so without this the team would see broken media while maintenance is on
      const fileRead = req.method === 'GET' && req.path.startsWith('/uploads/');
      if (!s?.maintenanceMode || isStaff(req.user?.role) || fileRead || MAINTENANCE_OPEN.some((p) => req.path === p || req.path.startsWith(`${p}/`))) return next();
      res.status(503).setHeader('Retry-After', '600').json({ error: s.maintenanceMessage || 'Estamos em manutenção. Voltamos em breve.', code: 'MAINTENANCE' });
    } catch (e) {
      next(e);
    }
  });
  api.use(async (req, res, next) => {
    try {
      const gate = SECTION_GATES.find((g) => req.path === g.prefix || req.path.startsWith(`${g.prefix}/`));
      if (!gate || isStaff(req.user?.role)) return next();
      const s = await getSettings();
      if (!s || s[gate.setting]) return next();
      if (req.method === 'GET' && req.path === gate.prefix) return res.json(gate.prefix === '/live' ? { now: [], upcoming: [] } : []);
      res.status(404).json({ error: 'Página não encontrada' });
    } catch (e) {
      next(e);
    }
  });
  api.use('/auth', authRouter);
  api.use('/features', featuresRouter);
  api.use('/comments', commentsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/ticker', tickerRouter);
  api.use('/live', liveRouter);
  api.use('/uploads', uploadsRouter);
  api.use('/views', viewsRouter);
  api.use('/stats', statsRouter);
  api.use('/users', usersRouter);
  api.use('/people', peopleRouter);
  api.use('/articles', articlesRouter);
  api.use('/news', newsRouter);
  api.use('/events', eventActionsRouter);
  api.use('/events', eventsRouter);
  api.use('/registrations', registrationsRouter);
  api.use('/certificates', certificatesRouter);
  api.use('/media', mediaRouter);
  api.use('/supporters', supportersRouter);
  api.use('/categories', categoriesRouter);
  api.use('/profiles', profilesRouter);
  api.use('/topics', topicsRouter);
  api.use('/levels', levelsRouter);
  api.use('/home', homeRouter);
  api.use('/opportunities', opportunitiesRouter);
  api.use('/courses', coursesRouter);
  api.use('/settings', settingsRouter);
  api.use('/newsletter', newsletterRouter);
  api.use('/subscribers', subscribersRouter);
  api.use((_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));

  app.use('/api', api);
  app.use(errorHandler);
  return app;
}
