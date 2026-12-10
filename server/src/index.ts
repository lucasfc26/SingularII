import { createApp } from './app.js';
import { env } from './env.js';
import { prisma } from './db.js';

import { syncFeatures } from './lib/permissions.js';

// panel features and role grants come from the database
await syncFeatures(prisma).catch((e) => console.error('[singularii] não foi possível sincronizar as funcionalidades:', e));
const app = createApp();
const server = app.listen(env.port, () => console.log(`[singularii] API ouvindo em http://localhost:${env.port}/api`));

const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
