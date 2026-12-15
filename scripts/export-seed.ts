/**
 * Exports the demo dataset (src/data) as JSON for the backend seed:
 *   npx tsx scripts/export-seed.ts
 * Dates are relative to "now" in the frontend data, so the file records
 * `exportedAt` and the seed shifts every date by (seed time - exportedAt).
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { articles, news, events } from '../src/data/seed';
import { media } from '../src/data/media';
import { users, registrations } from '../src/data/users';
import { categories, topics } from '../src/data/taxonomy';
import { levels } from '../src/data/levels';
import { supporters } from '../src/data/supporters';
import { authors } from '../src/data/authors';
import { opportunities } from '../src/data/opportunities';
import { courses } from '../src/data/courses';

const out = {
  exportedAt: new Date().toISOString(),
  users, registrations, categories, topics, levels, supporters, authors, articles, news, events, media, opportunities, courses,
};
const file = resolve(import.meta.dirname, '../server/prisma/seed-data.json');
writeFileSync(file, JSON.stringify(out, null, 1));
console.log(`seed exported → ${file}`, Object.fromEntries(Object.entries(out).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).length])));
