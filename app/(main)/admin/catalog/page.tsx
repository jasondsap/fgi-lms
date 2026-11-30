import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import MultiPick from '@/components/portal-admin/MultiPick';
import { searchCatalog, type CatalogHit } from '@/lib/admin-catalog';
import {
  DURATION_BANDS, catalogFilterQuery, certInfoOptions, describeCatalogFilters, filterCatalogRows,
  getCatalogRows, getCatalogSurfaces, hasCatalogFilters, parseCatalogFilters,
} from '@/lib/catalog-export';
import { getViewer } from '@/lib/viewer';
import {
  AUDIENCE_TAG_LABELS, DURATION_LABELS, RESOURCE_TYPE_LABELS, TOPIC_TAG_LABELS,
  type AudienceTag, type ResourceType, type TopicTag,
} from '@/types';

export const metadata: Metadata = { title: 'Catalog — Admin — FGI Learning Resource Center' };
export const dynamic = 'force-dynamic';

const TH: React.CSSProperties = {
  textAlign: 'left', fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
  letterSpacing: '0.06em', color: 'var(--text-muted)', padding: '8px 10px',
  borderBottom: '2px solid var(--border-color)', whiteSpace: 'nowrap',
};
const TD: React.CSSProperties = {
  fontSize: '13.5px', padding: '9px 10px', borderBottom: '1px solid var(--border-color)', verticalAlign: 'top',
};
const BTN: React.CSSProperties = {
  display: 'inline-block', background: 'var(--fgi-navy)', color: '#ffffff', textDecoration: 'none',
  fontSize: '13.5px', fontWeight: 700, padding: '8px 16px', borderRadius: '999px',
};
const FIELD: React.CSSProperties = {
  padding: '8px 12px', fontSize: '13.5px', fontFamily: 'inherit', boxSizing: 'border-box',
  border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)',
  background: '#fff', color: 'var(--text-primary)',
};
const LABEL: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: '4px',
  fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
  letterSpacing: '0.06em', color: 'var(--text-muted)',
};
const ACCENT = 'var(--fgi-navy)';
/** Rows shown on screen; the download always carries every match. */
const PREVIEW_LIMIT = 300;

/**
 * Admin catalog. 10-12-26 (Jennifer's burn-down): the whole-library Excel /
 * CSV export and a literal word search. 11-29-26 (Monday "catalog view"):
 * filters — title, type, portal, every filter-bar section, tags, keywords,
 * NAADAC, in any combination — with the matching items listed on the page
 * before anything is downloaded, and the download honouring the same filters.
 */
export default async function AdminCatalogPage({
  searchParams,
}: { searchParams: Record<string, string | string[] | undefined> }) {
  const viewer = await getViewer();
  if (viewer.role !== 'admin') notFound();

  const filters = parseCatalogFilters(searchParams);
  const filtered = hasCatalogFilters(filters);
  const [all, surfaces, hits] = await Promise.all([
    getCatalogRows(),
    getCatalogSurfaces(),
    filters.q ? searchCatalog(filters.q, 5000) : Promise.resolve([] as CatalogHit[]),
  ]);
  const hitById = new Map(hits.map((h) => [h.id, h]));
  const rows = filterCatalogRows(all, filters, filters.q ? new Set(hitById.keys()) : null);
  const shown = rows.slice(0, PREVIEW_LIMIT);
  const summary = describeCatalogFilters(filters, surfaces);
  const query = catalogFilterQuery(filters);
  const exportHref = (format?: 'csv') =>
    `/api/admin/catalog/export${query || format ? '?' : ''}${catalogFilterQuery(filters, format ? { format } : {})}`;
  const surfaceName = (slug: string) => surfaces.find((s) => s.slug === slug)?.name ?? slug;
  const labels = (keys: string[] | null, map: Record<string, string>) => (keys ?? []).map((k) => map[k] ?? k).join('; ');

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '2.5rem 1.5rem 4rem' }}>
      <p style={{ fontSize: '13px', margin: '0 0 8px' }}>
        <Link href="/admin" style={{ color: 'var(--fgi-blue)' }}>← Admin</Link>
      </p>
      <h1 style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fgi-navy)', margin: '0 0 4px' }}>Catalog</h1>
      <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '0 0 18px' }}>
        Every item in the library — ID, type, filters, tags, and which portals it&#39;s on. Filter it here, check
        the list, then download exactly what you see.
      </p>

      <form
        // Uncontrolled inputs keep their value across a same-route navigation,
        // so "Clear filters" must remount the form.
        key={query}
        method="get" action="/admin/catalog"
        style={{
          background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)', padding: '14px 16px',
          display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'flex-end',
        }}
      >
        <label style={{ ...LABEL, flex: '1 1 200px' }}>
          Word anywhere
          <input type="search" name="q" defaultValue={filters.q} placeholder="e.g. DEI" style={FIELD} />
        </label>
        <label style={{ ...LABEL, flex: '1 1 200px' }}>
          Title contains
          <input type="search" name="title" defaultValue={filters.title} style={FIELD} />
        </label>
        <label style={{ ...LABEL, flex: '1 1 170px' }}>
          Keyword contains
          <input type="search" name="keyword" defaultValue={filters.keyword} style={FIELD} />
        </label>
        <div style={LABEL}>
          Type
          <MultiPick
            name="type" label="Types" accent={ACCENT} selected={filters.types}
            options={(Object.keys(RESOURCE_TYPE_LABELS) as ResourceType[]).map((t) => ({ value: t, label: RESOURCE_TYPE_LABELS[t] }))}
          />
        </div>
        <div style={LABEL}>
          Portal
          <MultiPick
            name="portal" label="Portals" accent={ACCENT} selected={filters.portals}
            options={surfaces.map((s) => ({ value: s.slug, label: s.name }))}
          />
        </div>
        <div style={LABEL}>
          I Am A…
          <MultiPick
            name="audience" label="I Am A" accent={ACCENT} searchable selected={filters.audience}
            options={(Object.keys(AUDIENCE_TAG_LABELS) as AudienceTag[]).map((t) => ({ value: t, label: AUDIENCE_TAG_LABELS[t] }))}
          />
        </div>
        <div style={LABEL}>
          I Want To Learn About…
          <MultiPick
            name="topic" label="Topics" accent={ACCENT} searchable selected={filters.topics}
            options={(Object.keys(TOPIC_TAG_LABELS) as TopicTag[]).map((t) => ({ value: t, label: TOPIC_TAG_LABELS[t] }))}
          />
        </div>
        <div style={LABEL}>
          Duration
          <MultiPick
            name="duration" label="Durations" accent={ACCENT} selected={filters.durations}
            options={DURATION_BANDS.map((d) => ({ value: d, label: DURATION_LABELS[d] }))}
          />
        </div>
        <div style={LABEL}>
          Certification Info
          <MultiPick
            name="cert" label="Cert. info" accent={ACCENT} selected={filters.certInfo}
            options={certInfoOptions().map((c) => ({ value: c, label: c }))}
          />
        </div>
        <label style={LABEL}>
          NAADAC CE
          <select name="naadac" defaultValue={filters.naadac} style={FIELD}>
            <option value="">Any</option>
            <option value="yes">NAADAC CE only</option>
            <option value="no">Not NAADAC CE</option>
          </select>
        </label>
        <label style={LABEL}>
          Published
          <select name="published" defaultValue={filters.published} style={FIELD}>
            <option value="">Any</option>
            <option value="yes">Published</option>
            <option value="no">Unpublished</option>
          </select>
        </label>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button type="submit" style={{ ...BTN, border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>Apply</button>
          {filtered && (
            <Link href="/admin/catalog" style={{ fontSize: '13px', color: 'var(--fgi-blue)', textDecoration: 'underline' }}>
              Clear filters
            </Link>
          )}
        </div>
        <p style={{ flexBasis: '100%', margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Filters combine: an item must match every filter you set, and any one of the choices ticked inside a
          filter. &ldquo;Word anywhere&rdquo; is an exact, case-insensitive match in the title, description, abstract,
          citation, search keywords, tags or ID. Unpublished and staff-only items are included.
        </p>
      </form>

      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', margin: '18px 0 10px' }}>
        <strong style={{ fontSize: '15px', color: 'var(--fgi-navy)' }}>
          {filtered ? `${rows.length} of ${all.length} items match` : `${all.length} items`}
        </strong>
        <a href={exportHref()} style={BTN}>Download Excel</a>
        <a href={exportHref('csv')} style={{ ...BTN, background: 'var(--fgi-blue)' }}>Download CSV</a>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
          {filtered ? 'The download holds exactly these items, with every column.' : 'Catalog (one row per item) and Filter key (every checkbox → key → surface).'}
        </span>
      </div>
      {summary.length > 0 && (
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '0 0 10px' }}>{summary.join(' · ')}</p>
      )}

      {rows.length === 0 ? (
        <div style={{
          background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)', padding: '2.5rem 1.5rem', textAlign: 'center',
          fontSize: '14px', color: 'var(--text-secondary)',
        }}>
          No items match these filters.
        </div>
      ) : (
        <div style={{ overflowX: 'auto', background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: '980px' }}>
            <thead>
              <tr>
                <th style={TH}>ID</th><th style={TH}>Title</th><th style={TH}>Type</th><th style={TH}>Portals</th>
                <th style={TH}>I Am A…</th><th style={TH}>Learn About…</th><th style={TH}>Keywords</th>
                <th style={TH}>NAADAC</th><th style={TH}>Mins</th><th style={TH}>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const hit = hitById.get(r.id);
                const portals = r.portals ?? [];
                return (
                  <tr key={r.id}>
                    <td style={{ ...TD, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{r.course_code ?? '—'}</td>
                    <td style={{ ...TD, minWidth: '240px' }}>
                      <Link href={`/resource/${r.slug}`} style={{ color: 'var(--fgi-blue)', fontWeight: 600 }}>{r.title}</Link>
                      {hit && (
                        <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                          <em>Found in {hit.matched.join(', ')}</em>{hit.snippet ? ` — ${hit.snippet}` : ''}
                        </div>
                      )}
                    </td>
                    <td style={{ ...TD, whiteSpace: 'nowrap' }}>{RESOURCE_TYPE_LABELS[r.type] ?? r.type}</td>
                    <td style={TD}>
                      {portals.length === 0 ? '—' : portals.map((p) => `${surfaceName(p.slug)}${p.internal ? ' (staff only)' : ''}`).join(', ')}
                    </td>
                    <td style={TD}>{labels(r.audience_tags, AUDIENCE_TAG_LABELS)}</td>
                    <td style={TD}>{labels(r.topic_tags, TOPIC_TAG_LABELS)}</td>
                    <td style={{ ...TD, fontSize: '12.5px', color: 'var(--text-secondary)' }}>{(r.search_keywords ?? []).join(', ')}</td>
                    <td style={{ ...TD, whiteSpace: 'nowrap' }}>
                      {r.is_naadac_ce ? `Yes${r.ceu_credits !== null && r.ceu_credits !== undefined ? ` · ${Number(r.ceu_credits)} CE` : ''}` : ''}
                    </td>
                    <td style={{ ...TD, textAlign: 'right' }}>{r.duration_minutes ?? ''}</td>
                    <td style={{ ...TD, whiteSpace: 'nowrap' }}>{r.published ? 'Published' : 'Unpublished'}{r.internal ? ' · Internal' : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > shown.length && (
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '10px 0 0' }}>
          Showing the first {shown.length} of {rows.length}. Narrow the filters, or download to get them all.
        </p>
      )}
    </div>
  );
}
