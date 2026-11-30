// =============================================================================
// Catalog export (Jennifer, 10-12-26): every item in the Learning Resource
// Center as one flat sheet — ID, type, every filter checkbox it answers to on
// each surface, its tags, and which portals it is visible on. SERVER-ONLY.
//
// Reads resources + resource_visibility directly. s3_key is never selected
// (only whether one exists), so the S3 invariant in lib/resources.ts holds.
// Filter membership is derived the same way the library derives it:
//   - "Courses"            → naadac_ce = is_naadac_ce flag, course = type
//   - "Resource Type"      → the stored type, labelled as the filter bar does
//   - "Documents" (portal) → DOCUMENT_TYPES umbrella
//   - "Certification Info" → the tenant's curated collections (lib/tenants.ts)
//   - "I Am A…" / "Learn About…" → audience_tags / topic_tags, labelled
// =============================================================================
import { searchCatalog } from '@/lib/admin-catalog';
import { sql } from '@/lib/db';
import type { ReportTable } from '@/lib/portal-admin-export';
import { getTenantConfig, TENANT_SLUGS } from '@/lib/tenants';
import {
  AUDIENCE_TAG_LABELS, DOCUMENT_TYPES, DURATION_LABELS, FILTER_GROUPS,
  RESOURCE_TYPE_LABELS, TOPIC_TAG_LABELS,
  type AudienceTag, type ResourceType, type TopicTag,
} from '@/types';

export interface CatalogRow {
  id: string;
  course_code: string | null;
  title: string;
  slug: string;
  type: ResourceType;
  published: boolean;
  internal: boolean;
  is_naadac_ce: boolean;
  ceu_credits: number | string | null;
  naadac_skill_groups: string[] | null;
  duration_minutes: number | null;
  audience_tags: string[] | null;
  topic_tags: string[] | null;
  search_keywords: string[] | null;
  moodle_course_id: number | null;
  vimeo_id: string | null;
  external_url: string | null;
  has_file: boolean;
  event_date: string | null;
  published_at: string | null;
  updated_at: string | null;
  /** From resource_visibility: one entry per surface, with its staff-only flag. */
  portals: Array<{ slug: string; internal: boolean }> | null;
}

export interface CatalogSurface { slug: string; name: string }

/**
 * Surfaces in display order: FGI first, then the tenant portals, named as the
 * `tenants` table names them ("Colorado Recovery Housing", "SCARR") — the
 * short names Jennifer uses, not the long portal titles in lib/tenants.ts.
 */
export async function getCatalogSurfaces(): Promise<CatalogSurface[]> {
  const rows = (await sql`SELECT slug, name FROM tenants ORDER BY slug`) as CatalogSurface[];
  const byName = new Map(rows.map((r) => [r.slug, r.name]));
  const portals = [...new Set([...TENANT_SLUGS, ...rows.map((r) => r.slug).filter((s) => s !== 'fgi')])];
  return [
    { slug: 'fgi', name: 'Fletcher Group' },
    ...portals.map((slug) => ({ slug, name: byName.get(slug) ?? getTenantConfig(slug)?.name ?? slug })),
  ];
}

const join = (xs: string[]) => xs.join('; ');
const yesNo = (v: boolean) => (v ? 'Yes' : 'No');
const date = (v: string | null): Date | null => (v ? new Date(v) : null);

const audienceLabel = (t: string) => AUDIENCE_TAG_LABELS[t as AudienceTag] ?? t;
const topicLabel = (t: string) => TOPIC_TAG_LABELS[t as TopicTag] ?? t;

/** The "Resource Type" filter-bar label (reads "External Resources" for non_fgi). */
function resourceTypeFilterLabel(type: ResourceType): string {
  const group = FILTER_GROUPS.find((g) => g.title === 'Resource Type');
  return group?.labels?.[type] ?? RESOURCE_TYPE_LABELS[type] ?? type;
}

function durationBand(mins: number | null): string {
  if (mins === null || mins === undefined) return '';
  if (mins <= 15) return DURATION_LABELS.under_15;
  if (mins <= 30) return DURATION_LABELS['16_30'];
  if (mins <= 60) return DURATION_LABELS['31_60'];
  if (mins <= 90) return DURATION_LABELS['61_90'];
  if (mins <= 120) return DURATION_LABELS['91_120'];
  return DURATION_LABELS['121_plus'];
}

/** slug → ["Colorado Recovery Housing: Videos", "SCARR: Videos", …] */
function collectionIndex(): Map<string, string[]> {
  const idx = new Map<string, string[]>();
  for (const slug of TENANT_SLUGS) {
    const cfg = getTenantConfig(slug);
    const collections = cfg?.v3?.collections ?? {};
    for (const { label, slugs } of Object.values(collections)) {
      for (const s of slugs) idx.set(s, [...(idx.get(s) ?? []), `${cfg?.name ?? slug}: ${label}`]);
    }
  }
  return idx;
}

export async function getCatalogRows(): Promise<CatalogRow[]> {
  const rows = await sql`
    SELECT r.id, r.course_code, r.title, r.slug, r.type::text AS type, r.published, r.internal,
           r.is_naadac_ce, r.ceu_credits, r.naadac_skill_groups, r.duration_minutes,
           r.audience_tags, r.topic_tags, r.search_keywords, r.moodle_course_id,
           r.vimeo_id, r.external_url, (r.s3_key IS NOT NULL) AS has_file,
           r.event_date, r.published_at, r.updated_at,
           (SELECT json_agg(json_build_object('slug', t.slug, 'internal', rv.internal) ORDER BY t.slug)
              FROM resource_visibility rv JOIN tenants t ON t.id = rv.tenant_id
             WHERE rv.resource_id = r.id) AS portals
    FROM resources r
    ORDER BY r.type, r.title`;
  return rows as CatalogRow[];
}

// -----------------------------------------------------------------------------
// Catalog filters (Jennifer, Monday "catalog view": "filter by title, type,
// portal, each filter bar section (e.g., i am a...), tags, keywords, naadac,
// or any combination and see the report before having to download").
// The whole catalog is a few hundred rows, so filtering happens in memory on
// the rows already fetched — no dynamic SQL, and the on-screen preview and the
// download can never disagree because both run filterCatalogRows.
// -----------------------------------------------------------------------------

export const DURATION_BANDS = Object.keys(DURATION_LABELS) as Array<keyof typeof DURATION_LABELS>;

export interface CatalogFilters {
  /** Word anywhere in the item's text (title, description, abstract, citation, keywords, tags, ID). */
  q: string;
  /** Title contains. */
  title: string;
  /** Search keywords contain. */
  keyword: string;
  types: string[];
  /** Surface slugs; an item matches when it is on ANY of them. */
  portals: string[];
  audience: string[];
  topics: string[];
  durations: string[];
  /** Certification Info collection labels ("<Portal>: <Checkbox>"). */
  certInfo: string[];
  naadac: '' | 'yes' | 'no';
  published: '' | 'yes' | 'no';
}

type Param = string | string[] | undefined;
const list = (v: Param): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const first = (v: Param): string => (list(v)[0] ?? '').trim().slice(0, 100);
const yn = (v: string): '' | 'yes' | 'no' => (v === 'yes' || v === 'no' ? v : '');

export function parseCatalogFilters(p: Record<string, Param>): CatalogFilters {
  return {
    q: first(p.q),
    title: first(p.title),
    keyword: first(p.keyword),
    types: list(p.type).filter((t) => t in RESOURCE_TYPE_LABELS),
    portals: list(p.portal).filter((s) => /^[a-z0-9-]{1,40}$/.test(s)),
    audience: list(p.audience).filter((t) => t in AUDIENCE_TAG_LABELS),
    topics: list(p.topic).filter((t) => t in TOPIC_TAG_LABELS),
    durations: list(p.duration).filter((d) => d in DURATION_LABELS),
    certInfo: list(p.cert).map((c) => c.trim()).filter((c) => c.length > 0 && c.length <= 160).slice(0, 40),
    naadac: yn(first(p.naadac)),
    published: yn(first(p.published)),
  };
}

export function catalogFilterQuery(f: CatalogFilters, extra: Record<string, string> = {}): string {
  const qs = new URLSearchParams(extra);
  if (f.q) qs.set('q', f.q);
  if (f.title) qs.set('title', f.title);
  if (f.keyword) qs.set('keyword', f.keyword);
  f.types.forEach((v) => qs.append('type', v));
  f.portals.forEach((v) => qs.append('portal', v));
  f.audience.forEach((v) => qs.append('audience', v));
  f.topics.forEach((v) => qs.append('topic', v));
  f.durations.forEach((v) => qs.append('duration', v));
  f.certInfo.forEach((v) => qs.append('cert', v));
  if (f.naadac) qs.set('naadac', f.naadac);
  if (f.published) qs.set('published', f.published);
  return qs.toString();
}

export const hasCatalogFilters = (f: CatalogFilters): boolean => catalogFilterQuery(f) !== '';

function durationKey(mins: number | null): string {
  if (mins === null || mins === undefined) return '';
  if (mins <= 15) return 'under_15';
  if (mins <= 30) return '16_30';
  if (mins <= 60) return '31_60';
  if (mins <= 90) return '61_90';
  if (mins <= 120) return '91_120';
  return '121_plus';
}

/** Every Certification Info checkbox across the portals, as "<Portal>: <Checkbox>". */
export function certInfoOptions(): string[] {
  return [...new Set([...collectionIndex().values()].flat())].sort();
}

/**
 * Apply the filters. Groups combine with AND; inside a multi-select group an
 * item matches on ANY ticked value. `wordHits` is the id set from the
 * all-text word search when `q` is set (null = no word filter).
 */
export function filterCatalogRows(rows: CatalogRow[], f: CatalogFilters, wordHits: Set<string> | null): CatalogRow[] {
  const has = (hay: string | null | undefined, needle: string) => (hay ?? '').toLowerCase().includes(needle.toLowerCase());
  const any = (mine: string[] | null, wanted: string[]) => wanted.length === 0 || (mine ?? []).some((v) => wanted.includes(v));
  const collections = f.certInfo.length ? collectionIndex() : null;
  return rows.filter((r) => {
    if (wordHits && !wordHits.has(r.id)) return false;
    if (f.title && !has(r.title, f.title)) return false;
    if (f.keyword && !(r.search_keywords ?? []).some((k) => has(k, f.keyword))) return false;
    if (f.types.length && !f.types.includes(r.type) && !(f.types.includes('naadac_ce') && r.is_naadac_ce)) return false;
    if (f.portals.length && !(r.portals ?? []).some((p) => f.portals.includes(p.slug))) return false;
    if (!any(r.audience_tags, f.audience)) return false;
    if (!any(r.topic_tags, f.topics)) return false;
    if (f.durations.length && !f.durations.includes(durationKey(r.duration_minutes))) return false;
    if (collections && !(collections.get(r.slug) ?? []).some((c) => f.certInfo.includes(c))) return false;
    if (f.naadac && (f.naadac === 'yes') !== r.is_naadac_ce) return false;
    if (f.published && (f.published === 'yes') !== r.published) return false;
    return true;
  });
}

/** Plain-language list of what is being filtered on — shown on the page and put in the workbook. */
export function describeCatalogFilters(f: CatalogFilters, surfaces: CatalogSurface[]): string[] {
  const out: string[] = [];
  const names = (slugs: string[]) => slugs.map((s) => surfaces.find((x) => x.slug === s)?.name ?? s).join(' or ');
  if (f.q) out.push(`Contains “${f.q}”`);
  if (f.title) out.push(`Title contains “${f.title}”`);
  if (f.keyword) out.push(`Keyword contains “${f.keyword}”`);
  if (f.types.length) out.push(`Type: ${f.types.map((t) => RESOURCE_TYPE_LABELS[t as ResourceType] ?? t).join(' or ')}`);
  if (f.portals.length) out.push(`On: ${names(f.portals)}`);
  if (f.audience.length) out.push(`I Am A: ${f.audience.map(audienceLabel).join(' or ')}`);
  if (f.topics.length) out.push(`Learn About: ${f.topics.map(topicLabel).join(' or ')}`);
  if (f.durations.length) out.push(`Duration: ${f.durations.map((d) => DURATION_LABELS[d as keyof typeof DURATION_LABELS]).join(' or ')}`);
  if (f.certInfo.length) out.push(`Certification Info: ${f.certInfo.join(' or ')}`);
  if (f.naadac) out.push(f.naadac === 'yes' ? 'NAADAC CE only' : 'Not NAADAC CE');
  if (f.published) out.push(f.published === 'yes' ? 'Published only' : 'Unpublished only');
  return out;
}

export function catalogTable(rows: CatalogRow[], surfaces: CatalogSurface[]): ReportTable {
  const collections = collectionIndex();

  const header = [
    'ID', 'Title', 'Type', 'Published', 'Staff only (all portals)',
    'Portals',
    ...surfaces.map((s) => s.name),
    'Filter: Courses', 'Filter: Resource Type', 'Filter: Documents (portal)',
    'Filter: Certification Info (portal)', 'Filter: Duration',
    'I Am A…', 'I Want To Learn About…',
    'Audience tags (keys)', 'Topic tags (keys)', 'Search keywords',
    'NAADAC CE', 'CE hours', 'NAADAC skill groups', 'Duration (mins)',
    'Moodle course ID', 'Vimeo ID', 'External URL', 'PDF / file',
    'Event date', 'Published date', 'Last updated', 'Slug', 'Database ID',
  ];

  const data = rows.map((r) => {
    const portals = r.portals ?? [];
    const on = (slug: string) => portals.find((p) => p.slug === slug);
    const portalNames = surfaces
      .filter((s) => on(s.slug))
      .map((s) => `${s.name}${on(s.slug)?.internal ? ' (staff only)' : ''}`);
    const courses = [
      r.is_naadac_ce ? RESOURCE_TYPE_LABELS.naadac_ce : '',
      r.type === 'course' ? RESOURCE_TYPE_LABELS.course : '',
    ].filter(Boolean);
    const audience = r.audience_tags ?? [];
    const topics = r.topic_tags ?? [];
    return [
      r.course_code ?? '', r.title, RESOURCE_TYPE_LABELS[r.type] ?? r.type,
      yesNo(r.published), yesNo(r.internal),
      portalNames.length ? join(portalNames) : 'None (not visible anywhere)',
      ...surfaces.map((s) => (on(s.slug) ? (on(s.slug)?.internal ? 'Staff only' : 'Yes') : '')),
      join(courses), resourceTypeFilterLabel(r.type),
      yesNo(DOCUMENT_TYPES.includes(r.type)),
      join(collections.get(r.slug) ?? []), durationBand(r.duration_minutes),
      join(audience.map(audienceLabel)), join(topics.map(topicLabel)),
      join(audience), join(topics), join(r.search_keywords ?? []),
      yesNo(r.is_naadac_ce),
      r.ceu_credits !== null && r.ceu_credits !== undefined ? Number(r.ceu_credits) : null,
      join(r.naadac_skill_groups ?? []), r.duration_minutes,
      r.moodle_course_id, r.vimeo_id ?? '', r.external_url ?? '', yesNo(r.has_file),
      date(r.event_date), date(r.published_at), date(r.updated_at), r.slug, r.id,
    ];
  });

  return { sheet: 'Catalog', header, rows: data };
}

/** Second sheet: every filter checkbox on every surface and the key it maps to. */
export function filterKeyTable(): ReportTable {
  const rows: ReportTable['rows'] = [];
  const documentTypes = DOCUMENT_TYPES.map((t) => RESOURCE_TYPE_LABELS[t]).join(', ');

  for (const g of FILTER_GROUPS) {
    for (const item of g.items) {
      if (typeof item === 'string') {
        const label = g.labels?.[item] ?? (
          g.param === 'type' ? RESOURCE_TYPE_LABELS[item as ResourceType] ?? item
          : g.param === 'audience' ? audienceLabel(item) : topicLabel(item));
        const portalLabel = g.tenantLabels?.[item];
        const shownOn = g.hidden?.includes(item) ? 'Hidden (no items yet)'
          : g.tenantOnly ? 'Portals only'
          : g.hideOnTenant || g.excludeOnTenant?.includes(item) ? 'Fletcher Group only' : 'All';
        rows.push([
          g.title,
          label + (portalLabel && portalLabel !== label ? ` (portals: ${portalLabel})` : ''),
          `${g.param} = ${item}`,
          shownOn,
          item === 'naadac_ce' ? 'Matches the "NAADAC CE" column, not a stored type' : '',
        ]);
      } else {
        rows.push([
          g.title, item.label, `${item.param} = ${item.value}`,
          item.tenantOnly || g.tenantOnly ? 'Portals only' : 'All',
          item.value === 'document' ? `Types: ${documentTypes}`
          : item.param === 'collection' ? 'Curated list per portal — see "Filter: Certification Info (portal)"' : '',
        ]);
      }
    }
  }
  return { sheet: 'Filter key', header: ['Filter group', 'Checkbox', 'Key', 'Shown on', 'Notes'], rows };
}

/**
 * The workbook. With filters, the Catalog sheet holds only the matching items
 * and a third sheet records which filters produced it.
 */
export async function getCatalogTables(filters?: CatalogFilters): Promise<ReportTable[]> {
  const [all, surfaces] = await Promise.all([getCatalogRows(), getCatalogSurfaces()]);
  if (!filters || !hasCatalogFilters(filters)) return [catalogTable(all, surfaces), filterKeyTable()];
  const wordHits = filters.q ? new Set((await searchCatalog(filters.q, 5000)).map((h) => h.id)) : null;
  const rows = filterCatalogRows(all, filters, wordHits);
  return [
    catalogTable(rows, surfaces),
    filterKeyTable(),
    {
      sheet: 'Filters used',
      header: ['Filter'],
      rows: [...describeCatalogFilters(filters, surfaces).map((d) => [d]), [`${rows.length} of ${all.length} items`]],
    },
  ];
}
