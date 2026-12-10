import { Prisma } from '@prisma/client';

const fieldsCache = new Map<string, Set<string>>();

/** Writable scalar/JSON field names of a Prisma model (from the DMMF). */
export function modelFields(model: Prisma.ModelName): Set<string> {
  let f = fieldsCache.get(model);
  if (!f) {
    const m = Prisma.dmmf.datamodel.models.find((x) => x.name === model);
    if (!m) throw new Error(`Unknown model ${model}`);
    f = new Set(m.fields.filter((x) => x.kind === 'scalar' || x.kind === 'enum').map((x) => x.name));
    fieldsCache.set(model, f);
  }
  return f;
}

/**
 * Keep only known columns (drop UI-only keys), turn `null` JSON into DbNull
 * and remove protected fields.
 */
export function pickFields(model: Prisma.ModelName, data: Record<string, unknown>, protectedKeys: string[] = []) {
  const allowed = modelFields(model);
  const jsonFields = jsonFieldsOf(model);
  const required = requiredFieldsOf(model);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (!allowed.has(k) || protectedKeys.includes(k) || v === undefined) continue;
    if (v === null && required.has(k)) continue;
    out[k] = v === null && jsonFields.has(k) ? Prisma.DbNull : v;
  }
  return out;
}

const jsonCache = new Map<string, Set<string>>();
function jsonFieldsOf(model: Prisma.ModelName) {
  let f = jsonCache.get(model);
  if (!f) {
    const m = Prisma.dmmf.datamodel.models.find((x) => x.name === model)!;
    f = new Set(m.fields.filter((x) => x.type === 'Json').map((x) => x.name));
    jsonCache.set(model, f);
  }
  return f;
}

const requiredCache = new Map<string, Set<string>>();
/** Columns that cannot be NULL (incl. lists): a `null` from the client is ignored. */
function requiredFieldsOf(model: Prisma.ModelName) {
  let f = requiredCache.get(model);
  if (!f) {
    const m = Prisma.dmmf.datamodel.models.find((x) => x.name === model)!;
    f = new Set(m.fields.filter((x) => x.isRequired || x.isList).map((x) => x.name));
    requiredCache.set(model, f);
  }
  return f;
}

/** API output: drop null fields (the frontend models them as optional). */
export function clean<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (v !== null) out[k] = v;
  return out as T;
}
