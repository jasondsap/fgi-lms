import { Suspense } from 'react';
import FilterSidebar from '@/components/library/FilterSidebar';
import AskLibrary from '@/components/library/AskLibrary';
import ResourceGrid from '@/components/library/ResourceGrid';
import SearchBar from '@/components/library/SearchBar';
import HeroVisual from '@/components/home/HeroVisual';
import LatestHighlights, { type HighlightTile } from '@/components/home/LatestHighlights';
import ContactButton from '@/components/layout/ContactButton';
import { getSession } from '@/auth';
import { getCompletedResourceIds } from '@/lib/progress';
import { canSeeAdminOnly, canSeeInternal, getViewer } from '@/lib/viewer';
import { getFeaturedHighlight, getLatestByType, getPublicResources } from '@/lib/resources';
import { filterQuery, loadedPages, parseVisibility } from '@/lib/query';
import type { ResourceListParams, ResourceType, AudienceTag, TopicTag } from '@/types';

// Resource Type is a multi-select in the sidebar, so this arrives as a string
// when one box is ticked and an array when several are.
function normalizeType(v: string | string[] | undefined) {
  if (!v) return undefined;
  return (Array.isArray(v) ? v : [v]) as ResourceType[];
}

// The search snippet Jason wants Google to show (8-31-26) — the home-page
// welcome copy, with the bare domain as canonical so every filtered/query
// variant of the home URL consolidates onto fgilearn.org.
export const metadata = {
  title: 'Fletcher Group Learning Resource Center',
  description: 'Welcome! Your one-stop, no-cost library for building stronger recovery housing and support programs — courses, guides, webinars, podcasts, NAADAC CE opportunities, research, and more. Whether you’re opening your first recovery home, leading an established program, working as a peer or recovery support provider, or a community partner, there’s something here for you.',
  alternates: { canonical: '/' },
};

interface PageProps {
  searchParams: { [key: string]: string | string[] | undefined };
}

export default async function HomePage({ searchParams }: PageProps) {
  const params: ResourceListParams = {
    type:     normalizeType(searchParams.type),
    duration: (searchParams.duration as any)           || undefined,
    search:   (searchParams.search   as string)        || undefined,
    match:    (searchParams.match    as 'any' | 'all') || 'any',
    page:     parseInt((searchParams.page as string)   || '1', 10),
    per_page: 12,
  };
  // ?loaded=N (Back-navigation restore) — see /library; ?page keeps precedence.
  const loaded = loadedPages(searchParams);
  if (loaded > 1 && !searchParams.page) {
    params.page = 1;
    params.per_page = 12 * loaded;
  }

  if (searchParams.audience) {
    params.audience = (
      Array.isArray(searchParams.audience) ? searchParams.audience : [searchParams.audience]
    ) as AudienceTag[];
  }
  if (searchParams.topic) {
    params.topic = (
      Array.isArray(searchParams.topic) ? searchParams.topic : [searchParams.topic]
    ) as TopicTag[];
  }

  // Call DB directly — no internal HTTP fetch
  const viewer = await getViewer();
  params.includeInternal = canSeeInternal(viewer, 'fgi');
  params.includeAdminOnly = canSeeAdminOnly(viewer);
  // Staff Only filter — the sidebar group and the filter itself are both
  // limited to viewers who may see internal items (FGI staff and admins).
  params.visibility = parseVisibility(searchParams.visibility);
  const data = await getPublicResources(params);
  const query = filterQuery(searchParams);
  const session = await getSession();
  const completedIds = session?.user?.id ? await getCompletedResourceIds(session.user.id) : [];

  // "Latest Highlights": newest podcast, newest webinar, and a pinned third
  // tile (getFeaturedHighlight — the Social Model of Recovery video since
  // 9-27-26, falling back to the newest Learning Brief). A type with no
  // visible rows simply drops its tile.
  const [latestPodcast, latestWebinar, featured] = await Promise.all([
    getLatestByType('podcast'),
    getLatestByType('webinar'),
    getFeaturedHighlight(),
  ]);

  const highlights: HighlightTile[] = [
    latestPodcast && {
      label: 'Podcast', title: latestPodcast.title,
      href: `/resource/${latestPodcast.slug}`,
      naadac: Boolean(latestPodcast.is_naadac_ce),
      icon: '/images/category-cards/podcast.webp',
    },
    latestWebinar && {
      label: 'Webinar', title: latestWebinar.title,
      href: `/resource/${latestWebinar.slug}`,
      naadac: Boolean(latestWebinar.is_naadac_ce),
      icon: '/images/category-cards/webinar.webp',
    },
    featured && {
      label: featured.label, title: featured.title,
      href: `/resource/${featured.slug}`,
      naadac: Boolean(featured.is_naadac_ce),
      icon: featured.icon,
    },
  ].filter(Boolean) as HighlightTile[];

  return (
    <div>
      {/* ── Hero (8-10-26 mockup) ── */}
      <section className="gutter" style={{
        background: 'var(--fgi-hero)',
        borderBottomRightRadius: '60px',
      }}>
        <div className="home-hero-grid" style={{ maxWidth: 'var(--max-width)', margin: '0 auto' }}>
          {/* Left: welcome copy. The mockup gives the artwork the full height of
              the blue band, so the top padding lives on this column only. */}
          <div className="home-hero-copy">
            <div style={{
              fontSize: '24px', fontWeight: 400, color: 'var(--fgi-navy)',
              lineHeight: 1.2, marginBottom: '2px',
            }}>
              Learning Resource Center
            </div>

            <h1 className="hero-title" style={{
              fontWeight: 700, color: 'var(--fgi-navy)',
              margin: '0 0 1.9rem', lineHeight: 1.1,
              textShadow: '3px 3px 0 rgba(22,61,91,0.13)',
            }}>
              Welcome!
            </h1>

            <p style={{
              marginBottom: '1.4rem', fontSize: '17px', lineHeight: 1.65,
              color: 'var(--fgi-navy)',
            }}>
              Your one-stop, no-cost library for building stronger recovery housing and support
              programs &mdash;{' '}
              <strong>courses, guides, webinars, podcasts, NAADAC CE opportunities, research,
              and more.</strong>
            </p>
            <p style={{
              marginBottom: '1.9rem', fontSize: '17px', lineHeight: 1.65,
              color: 'var(--fgi-navy)',
            }}>
              Whether you&#x2019;re opening your first recovery home, leading an established program,
              working as a peer or recovery support provider, or a community partner, there&#x2019;s
              something here for you.
            </p>

            {/* Explore • Learn • Grow — gold dots (Jennifer, burn-down 9-28: "change blue dots to yellow") */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              borderLeft: '4px solid var(--fgi-gold)', paddingLeft: '16px',
              fontSize: '22px', fontWeight: 700, color: 'var(--fgi-navy)',
            }}>
              <span>Explore</span>
              <span aria-hidden style={{
                width: '9px', height: '9px', borderRadius: '50%',
                background: 'var(--fgi-gold)', flexShrink: 0,
              }} />
              <span>Learn</span>
              <span aria-hidden style={{
                width: '9px', height: '9px', borderRadius: '50%',
                background: 'var(--fgi-gold)', flexShrink: 0,
              }} />
              <span>Grow</span>
            </div>
          </div>

          {/* Right: Who We Are video + ripple + photo bubbles */}
          <HeroVisual />
        </div>
      </section>

      {/* ── Latest Highlights — overlaps the hero band ── */}
      <LatestHighlights tiles={highlights} />

      {/* ── Learning Center Support bar ── */}
      <section className="gutter" style={{
        background: 'var(--fgi-band)',
        paddingTop: '1.4rem', paddingBottom: '1.4rem',
        marginTop: '0.5rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '1.25rem',
        flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>
          Learning Center Support
        </span>
        <ContactButton />
      </section>

      {/* ── Library ── */}
      <section className="gutter" style={{ background: '#ffffff', paddingTop: '2.25rem', paddingBottom: '4rem' }}>
        <div className="library-layout" style={{ maxWidth: 'var(--max-width)', margin: '0 auto' }}>
          <Suspense fallback={<div style={{ width: '220px', flexShrink: 0 }} />}>
            <FilterSidebar total={data.total} targetPath="/" staffFilters={params.includeInternal} />
          </Suspense>

          <div style={{ flex: 1, minWidth: 0 }}>
            <SearchBar defaultValue={params.search} targetPath="/" />

            {/* key resets the accumulated list whenever a filter changes */}
            <ResourceGrid
              key={query}
              initial={data.resources}
              startPage={loaded > 1 && !searchParams.page ? loaded : (params.page ?? 1)}
              perPage={12}
              apiQuery={query}
              fallbackBase="/"
              fallbackQuery={query}
              total={data.total}
              completedIds={completedIds}
            />
          </div>
        </div>
      </section>
      <AskLibrary />
    </div>
  );
}
