import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './env.js';
import { prisma } from './db.js';
import { optionalAuth } from './lib/auth.js';
import { errorHandler } from './lib/errors.js';
import { articlesRouter, authorsRouter, categoriesRouter, eventsRouter, mediaRouter, newsRouter, supportersRouter } from './routes/content.js';
import { homeRouter, levelsRouter, topicsRouter } from './routes/taxonomy.js';
import { authRouter, usersRouter } from './routes/users.js';
import { certificatesRouter, eventActionsRouter, registrationsRouter } from './routes/events.js';
import { newsletterRouter, settingsRouter, subscribersRouter } from './routes/misc.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(','), credentials: false }));
  // attachments up to 2 MB are stored inline as data: URLs
  app.use(express.json({ limit: '12mb' }));
  app.use(optionalAuth);

  const api = express.Router();
  api.get('/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', time: new Date().toISOString() });
  });
  api.use('/auth', authRouter);
  api.use('/users', usersRouter);
  api.use('/articles', articlesRouter);
  api.use('/news', newsRouter);
  api.use('/events', eventActionsRouter);
  api.use('/events', eventsRouter);
  api.use('/registrations', registrationsRouter);
  api.use('/certificates', certificatesRouter);
  api.use('/media', mediaRouter);
  api.use('/supporters', supportersRouter);
  api.use('/categories', categoriesRouter);
  api.use('/authors', authorsRouter);
  api.use('/topics', topicsRouter);
  api.use('/levels', levelsRouter);
  api.use('/home', homeRouter);
  api.use('/settings', settingsRouter);
  api.use('/newsletter', newsletterRouter);
  api.use('/subscribers', subscribersRouter);
  api.use((_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));

  app.use('/api', api);
  app.use(errorHandler);
  return app;
}
