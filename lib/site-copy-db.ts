// =============================================================================
// Editable wording — storage. SERVER-ONLY (imports lib/db). Shapes, built-in
// wording and cleaning live in lib/site-copy.ts.
//
// One `site_copy` row per (message, surface) an admin has changed; no row =
// the built-in wording. Every read falls back to the built-in wording if the
// query fails (table not created yet, database blip) — a pop-up or a welcome
// email must never break because its wording could not be loaded.
// =============================================================================
import { sql } from '@/lib/db';
import {
  COPY_KEYS, defaultCopy, resolveCopy, type CopyKey, type CopySurface, type SiteCopy,
} from '@/lib/site-copy';

async function storedRows(surface: CopySurface): Promise<Array<Record<string, unknown>>> {
  try {
    return (await sql`
      SELECT c.key, c.content, c.updated_at,
             NULLIF(CONCAT_WS(' ', u.given_name, u.family_name), '') AS updated_by_name, u.email AS updated_by_email
      FROM site_copy c LEFT JOIN users u ON u.id = c.updated_by
      WHERE c.surface = ${surface}
    `) as Array<Record<string, unknown>>;
  } catch (e) {
    console.warn('[site-copy] read failed, using built-in wording:', (e as Error).message);
    return [];
  }
}

/** One message for one surface. */
export async function getCopy<K extends CopyKey>(surface: CopySurface, key: K): Promise<SiteCopy[K]> {
  try {
    const rows = await sql`SELECT content FROM site_copy WHERE surface = ${surface} AND key = ${key}`;
    return resolveCopy(key, rows[0]?.content, surface);
  } catch (e) {
    console.warn('[site-copy] read failed, using built-in wording:', (e as Error).message);
    return defaultCopy(surface)[key];
  }
}

export interface CopyState<K extends CopyKey = CopyKey> {
  value: SiteCopy[K];
  /** The built-in wording, for "Restore original wording". */
  original: SiteCopy[K];
  /** True when an admin has saved their own version. */
  customized: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** Everything the editor needs for one surface. */
export async function getCopyStates(surface: CopySurface): Promise<{ [K in CopyKey]: CopyState<K> }> {
  const rows = await storedRows(surface);
  const defaults = defaultCopy(surface);
  const out = {} as Record<CopyKey, CopyState>;
  for (const key of COPY_KEYS) {
    const row = rows.find((r) => r.key === key);
    out[key] = {
      value: resolveCopy(key, row?.content, surface),
      original: defaults[key],
      customized: Boolean(row),
      updatedAt: row?.updated_at ? new Date(row.updated_at as string).toISOString() : null,
      updatedBy: (row?.updated_by_name as string) || (row?.updated_by_email as string) || null,
    };
  }
  return out as { [K in CopyKey]: CopyState<K> };
}

/** `value` must already be cleaned (cleanCopy) by the caller. */
export async function saveCopy<K extends CopyKey>(
  surface: CopySurface, key: K, value: SiteCopy[K], userId: string,
): Promise<void> {
  await sql`
    INSERT INTO site_copy (key, surface, content, updated_by, updated_at)
    VALUES (${key}, ${surface}, ${JSON.stringify(value)}::jsonb, ${userId}, now())
    ON CONFLICT (key, surface) DO UPDATE SET
      content = EXCLUDED.content, updated_by = EXCLUDED.updated_by, updated_at = now()
  `;
}

/** Back to the built-in wording. */
export async function resetCopy(surface: CopySurface, key: CopyKey): Promise<void> {
  await sql`DELETE FROM site_copy WHERE surface = ${surface} AND key = ${key}`;
}
