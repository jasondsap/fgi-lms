'use client';

import { useState } from 'react';
import ResourceCard, { type NaadacPillStyle } from './ResourceCard';
import type { Resource } from '@/types';

interface Props {
  /** The server-rendered page of results. */
  initial: Resource[];
  /**
   * Which page the accumulated list ends at. Normally 1; a bookmarked or
   * no-JS `?page=N` URL renders page N, and a `?loaded=N` restore renders
   * pages 1..N in one go — either way the counter starts at N or the next
   * click would fetch the wrong page.
   */
  startPage: number;
  perPage: number;
  /** Query string for /api/resources — filters plus tenant, no page/per_page. */
  apiQuery: string;
  /** Path + query used for the no-JS href on the button (e.g. "/colorado?type=course"). */
  fallbackBase: string;
  fallbackQuery: string;
  /** Total matching resources — drives the "Showing N of M" line. */
  total: number;
  /** Link prefix for cards — '' on FGI, '/colorado' or '/scarr'. */
  basePath?: string;
  /** Tenant colour for the cards' NAADAC CE overlay. */
  naadacPill?: NaadacPillStyle;
  /** Resource ids the signed-in learner has completed (checkmark badge). */
  completedIds?: string[];
}

/**
 * What "Load More" had accumulated, per grid, for the life of the tab.
 *
 * Coming Back from a resource is a client-side navigation: Next's router
 * replays the page it cached when the visitor first arrived — the first 12
 * cards — and never asks the server again, so the `?loaded=N` stamp in the URL
 * is not read (Jennifer, still happening 9-2-26: Back landed on the first
 * page's footer and she had to click Load More again). The server only sees
 * the stamp on a full page load. This cache covers the client-side case: the
 * grid remounts with everything that was on screen, in the same render the
 * router does for Back, so the browser's own scroll restoration finds the
 * page tall enough and puts the visitor where they were.
 *
 * Module scope, not sessionStorage: it is empty on a full page load (where
 * the server has already rendered pages 1..N from the stamp), so the first
 * client render always matches the server's HTML.
 */
const loadedCache = new Map<string, { items: Resource[]; page: number }>();

/** Path + filters, order-independent, without the position params. */
function gridKey(pathname: string, query: string): string {
  const qs = new URLSearchParams(query);
  qs.delete('page');
  qs.delete('loaded');
  qs.sort();
  return `${pathname.replace(/\/+$/, '') || '/'}?${qs.toString()}`;
}

/**
 * The accumulated list to remount with, or null. Only when the address bar is
 * this very grid at the stamped depth — i.e. the visitor came Back (or Forward)
 * to the history entry Load More stamped. A fresh visit to the library, or a
 * filter change, has no matching stamp and starts at page 1 as usual.
 */
function restoreFor(key: string, startPage: number) {
  if (typeof window === 'undefined') return null;
  const hit = loadedCache.get(key);
  if (!hit || hit.page <= startPage) return null;
  if (gridKey(window.location.pathname, window.location.search) !== key) return null;
  const stamped = parseInt(new URLSearchParams(window.location.search).get('loaded') ?? '', 10);
  return stamped === hit.page ? hit : null;
}

/**
 * Resource grid with an append-style "Load More" (matching PsychArmor) instead
 * of paging that replaces the results.
 *
 * Progressive enhancement: the button is a real link to `?page=N+1`, so it still
 * works without JS; the click handler intercepts and appends instead.
 *
 * Call sites must pass `key={<current filter query>}` so changing a filter
 * remounts this and resets the accumulated list.
 */
export default function ResourceGrid({
  initial, startPage, perPage, apiQuery, fallbackBase, fallbackQuery, total,
  basePath = '', naadacPill, completedIds = [],
}: Props) {
  const cacheKey = gridKey(fallbackBase, fallbackQuery);
  // Read once, on mount — see loadedCache.
  const [restored] = useState(() => restoreFor(cacheKey, startPage));
  const [items, setItems] = useState<Resource[]>(restored?.items ?? initial);
  const completed = new Set(completedIds);
  const [page, setPage] = useState(restored?.page ?? startPage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasMore = items.length < total;

  function hrefFor(p: number) {
    const qs = new URLSearchParams(fallbackQuery);
    qs.set('page', String(p));
    return `${fallbackBase}?${qs.toString()}`;
  }

  async function loadMore(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    if (loading || !hasMore) return;
    setLoading(true);
    setError(null);
    const next = page + 1;
    try {
      const qs = new URLSearchParams(apiQuery);
      qs.set('page', String(next));
      qs.set('per_page', String(perPage));
      const res = await fetch(`/api/resources?${qs.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      // Belt-and-braces against a resource landing on two pages. `items` is
      // current here: the `loading` guard above allows one request at a time.
      const seen = new Set(items.map((r) => r.id));
      const merged = [...items, ...(data.resources ?? []).filter((r: Resource) => !seen.has(r.id))];
      setItems(merged);
      setPage(next);
      loadedCache.set(cacheKey, { items: merged, page: next });
      // Stamp the depth into the URL (no navigation). A full page load of
      // this entry server-renders pages 1..N from it (8-31-26); a client-side
      // Back matches it against loadedCache above. Keep Next's history state
      // or the router loses its scroll bookkeeping.
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('loaded', String(next));
        window.history.replaceState(window.history.state, '', url);
      } catch { /* URL stamping is a convenience — never break Load More */ }
    } catch {
      setError('Could not load more resources. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (items.length === 0) {
    return (
      <div style={{
        textAlign: 'center', padding: '4rem 2rem',
        color: 'var(--text-muted)', fontSize: '15px',
        background: 'var(--card-bg)', borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border-color)',
      }}>
        No resources found matching your filters.
      </div>
    );
  }

  return (
    <>
      <div className="resource-grid">
        {items.map((resource) => (
          <ResourceCard
            key={resource.id}
            resource={resource}
            basePath={basePath}
            naadacPill={naadacPill}
            completed={completed.has(resource.id)}
          />
        ))}
      </div>

      {/* Count + append-style Load More (8-10-26 mockup: a text link with a
          chevron, not a filled button) */}
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem',
      }}>
        <div style={{ fontSize: '17px', color: 'var(--fgi-navy)' }}>
          Showing <strong>{items.length}</strong> of {total} resources
        </div>

        {hasMore && (
          <a
            href={hrefFor(page + 1)}
            onClick={loadMore}
            aria-busy={loading}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '14px',
              color: 'var(--text-primary)', textDecoration: 'none',
              fontWeight: 700, fontSize: '17px',
              opacity: loading ? 0.65 : 1,
              cursor: loading ? 'default' : 'pointer',
              transition: 'opacity 120ms ease',
            }}
          >
            {loading ? 'Loading…' : 'Load More'}
            <svg width="26" height="14" viewBox="0 0 26 14" fill="none" aria-hidden>
              <path d="M1 1l12 11L25 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </a>
        )}

        {error && (
          <div role="alert" style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
            {error}
          </div>
        )}
      </div>
    </>
  );
}
