import { describe, expect, it } from 'vitest';
import { can, canManage, featuresOf, FEATURES, isAdmin, LOCKED_FOR_SUPERADMIN } from '../../src/lib/permissions.js';
import { clean, pickFields } from '../../src/lib/serialize.js';

describe('role permissions', () => {
  it('only the superadmin manages admins', () => {
    expect(can('superadmin', 'admins:manage')).toBe(true);
    expect(can('admin', 'admins:manage')).toBe(false);
  });
  it('home carousel, topics and levels are admin-only', () => {
    for (const p of ['home:manage', 'topics:manage', 'levels:manage'] as const) {
      expect(can('admin', p)).toBe(true);
      expect(can('editor', p)).toBe(false);
      expect(can('colaborador', p)).toBe(false);
    }
  });
  it('editors can issue certificates, readers cannot do anything in the panel', () => {
    expect(can('editor', 'certificates:manage')).toBe(true);
    expect(featuresOf('leitor')).toEqual([]);
  });
  it('unknown roles have no permission', () => expect(can('hacker', 'content:create')).toBe(false));
});

describe('feature catalog', () => {
  it('keys are unique and pages have a route and an icon', () => {
    expect(new Set(FEATURES.map((f) => f.key)).size).toBe(FEATURES.length);
    for (const f of FEATURES.filter((x) => x.kind === 'page')) {
      expect(f.path).toMatch(/^\/admin/);
      expect(f.icon).toBeTruthy();
    }
  });
  it('the superadmin has every feature, including the ones that cannot be removed', () => {
    expect(featuresOf('superadmin')).toHaveLength(FEATURES.length);
    for (const k of LOCKED_FOR_SUPERADMIN) expect(can('superadmin', k)).toBe(true);
  });
  it('defaults: colaborador sees only content pages, never settings or users', () => {
    expect(can('colaborador', 'page:articles')).toBe(true);
    expect(can('colaborador', 'page:settings')).toBe(false);
    expect(can('colaborador', 'page:users')).toBe(false);
    expect(can('colaborador', 'content:publish')).toBe(false);
  });
});

describe('canManage (ownership)', () => {
  const item = { createdById: 'u3' };
  it('admins manage any item', () => {
    expect(isAdmin('admin')).toBe(true);
    expect(canManage({ id: 'u1', role: 'admin' }, item)).toBe(true);
  });
  it('editors manage only their own items', () => {
    expect(canManage({ id: 'u3', role: 'editor' }, item)).toBe(true);
    expect(canManage({ id: 'u16', role: 'editor' }, item)).toBe(false);
    expect(canManage({ id: 'u3', role: 'editor' }, { createdById: null })).toBe(false);
  });
  it('anonymous manages nothing', () => expect(canManage(undefined, item)).toBe(false));
});

describe('serialize', () => {
  it('pickFields keeps model columns and drops protected/unknown keys', () => {
    const out = pickFields('Article', { title: 'A', hack: 1, views: 99, createdById: 'x' }, ['views']);
    expect(out).toEqual({ title: 'A', createdById: 'x' });
  });
  it('clean removes null values', () => expect(clean({ a: 1, b: null, c: undefined as unknown })).toEqual({ a: 1, c: undefined }));
});

describe('pickFields null handling', () => {
  it('ignores null for required/list columns and keeps it for nullable ones', () => {
    const out = pickFields('Article', { levels: null, title: null, scheduledFor: null, featuredOrder: null });
    expect(out).toEqual({ scheduledFor: null, featuredOrder: null });
  });
});
