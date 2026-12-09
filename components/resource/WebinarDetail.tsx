import Link from 'next/link';
import { authEnabled, getSession, signIn } from '@/auth';
import PresenterCard from '@/components/resource/PresenterCard';
import ShellRail, { RAIL_BUTTON, RAIL_LABEL } from '@/components/resource/ShellRail';
import { getRelatedResources } from '@/lib/resources';
import type { Surface } from '@/lib/surface';
import Clamp from '@/components/resource/Clamp';
import CopyId from '@/components/resource/CopyId';
import TrackedLink from '@/components/resource/TrackedLink';
import { ceLabel } from '@/lib/ce';
import { RESOURCE_TYPE_LABELS, type Resource } from '@/types';

/** The webinar drawing from the 8-11-26 illustration set, as on the cards. */
const WEBINAR_ILLUSTRATION = '/images/category-cards/webinar.webp';

/**
 * A date column comes back as either a Date or a 'YYYY-MM-DD' string depending
 * on the driver path. Formatting it through `new Date()` would shift it a day
 * in any timezone west of UTC, so the parts are read off the string directly.
 */
function formatEventDate(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const iso = (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const PANEL = {
  background: 'var(--body-bg)', borderRadius: 'var(--radius-lg)',
  padding: '1.5rem 1.75rem',
};

const PANEL_TITLE = {
  fontSize: '17px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '10px',
};

const PANEL_TEXT = {
  fontSize: '17px', lineHeight: 1.5, color: 'var(--text-primary)',
};

/**
 * Webinar detail page — Jennifer's 8-11-26 webinar shell.
 *
 * The shell is a *launcher*, not a player: the recording lives in a Moodle
 * course (video page + knowledge check + evaluation), which is what earns the
 * CE credit and the certificate, so "Start Webinar" opens the course player
 * rather than embedding Vimeo here (Jason, 8-12).
 *
 * Three of the twelve webinars have a Moodle course today; the other nine are
 * queued behind their question banks. Until one is built its page keeps the
 * inline player it has always had, so no webinar is left with a button that
 * goes nowhere — each swaps over on its own as its course lands.
 */
export default async function WebinarDetail(
  { resource, surface }: { resource: Resource; surface: Surface },
) {
  const presenters = resource.presenters ?? [];
  const materials  = resource.materials ?? [];
  const eventDate  = formatEventDate(resource.event_date ?? resource.published_at);
  const related    = await getRelatedResources(resource, surface.key, 8);

  const inMoodle = Boolean(resource.has_moodle_course);
  // Moodle needs a real user to enrol and to record completion, so the course
  // player is sign-in only — same gate the courses use.
  const gated = inMoodle && authEnabled && !(await getSession());

  const skillGroups: string[] = resource.naadac_skill_groups ?? [];
  const credits = resource.ceu_credits ? Number(resource.ceu_credits) : null;

  const facts = [
    resource.duration_minutes ? `⏱ Approx. ${resource.duration_minutes} min.` : '',
    eventDate ? `Presented ${eventDate}` : '',
  ].filter(Boolean);

  return (
    <div style={{ background: '#ffffff', minHeight: '60vh' }}>
      <div style={{ maxWidth: 'var(--max-width)', margin: '0 auto', padding: '1.5rem 2rem 3rem' }}>

        {/* Breadcrumb — not in the mockup, but the only way back into a
            tenant's own portal from here. */}
        <nav style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
          <Link href={surface.basePath || '/'} style={{ color: surface.primary }}>Home</Link>
          {' / '}
          <Link href={surface.libraryHref} style={{ color: surface.primary }}>Library</Link>
          {' / '}
          <span>{resource.title}</span>
        </nav>

        {/* ── Title and illustration ── */}
        {/* One grid (8-30-26): title, description and body on the left;
            illustration + action rail on the right, spanning both rows, so the
            rail always starts under the illustration however tall the title
            cell is (citation + abstract on link-only publications). */}
        <div className="shell-grid">
          <div className="shell-grid__title" style={{ paddingTop: '0.75rem' }}>
            <h1 style={{
              fontSize: '36px', lineHeight: 1.15, fontWeight: 700,
              fontStretch: '75%', color: 'var(--text-primary)',
            }}>
              {resource.title}
            </h1>

            <div style={{ fontSize: '17px', color: 'var(--text-secondary)', marginTop: '10px' }}>
              {resource.course_code
                ? <CopyId code={resource.course_code} title={resource.title} />
                : RESOURCE_TYPE_LABELS.webinar}
            </div>

            {/* 2rem (Jennifer 8-31): clear air between the ID line and the
                description. */}
            {resource.description && (
              <div style={{ marginTop: '2rem' }}>
                <div style={{ ...PANEL_TITLE }}>Description</div>
                <Clamp text={resource.description} accent={surface.primary} />
              </div>
            )}

          </div>

          <div className="shell-grid__side">

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={WEBINAR_ILLUSTRATION}
            alt=""
            style={{ width: '344px', maxWidth: '100%', height: 'auto', margin: '0 auto' }}
          />
          <ShellRail
            resourceId={resource.id}
            slug={resource.slug}
            title={resource.title}
            description={resource.description}
            surface={surface}
            facts={facts}
            presenters={presenters}
            related={related}
            /* Transcripts and slide decks belong in the Moodle course now
               (Jason, 8-12). They stay listed here only while this webinar has
               no course to hold them, so nothing goes missing mid-migration. */
            extras={
              !inMoodle && materials.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={RAIL_LABEL}>Also included</div>
                  {materials.map((m) => (
                    <TrackedLink
                      key={m.id} resourceId={resource.id} event="download" surfaceKey={surface.key}
                      href={m.download_url} target="_blank" rel="noopener noreferrer"
                      style={{ fontSize: '17px', color: surface.primary, fontWeight: 600 }}
                    >
                      {m.label}
                    </TrackedLink>
                  ))}
                </div>
              ) : null
            }
            action={
              inMoodle && !gated ? (
                <Link
                  href={`${surface.basePath}/course/${resource.slug}`}
                  style={{ ...RAIL_BUTTON, background: surface.primary }}
                >
                  Start Webinar
                </Link>
              ) : gated ? (
                <form
                  action={async () => {
                    'use server';
                    await signIn('cognito', {
                      redirectTo: `${surface.basePath}/course/${resource.slug}`,
                    });
                  }}
                >
                  <button type="submit" style={{ ...RAIL_BUTTON, background: surface.primary }}>
                    Sign In to Start
                  </button>
                  <p style={{
                    fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center',
                    marginTop: '8px', lineHeight: 1.5,
                  }}>
                    A free account lets us track your progress and issue your CE certificate.
                  </p>
                </form>
              ) : null
            }
          />
          </div>


        {/* ── Presenters, CE panels, and the action rail ── */}
          <div className="shell-grid__body" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

            {/* Until this webinar has a Moodle course, the recording still
                plays here — see the component note. */}
            {!inMoodle && resource.vimeo_id && (
              <div style={{
                position: 'relative', paddingTop: '56.25%',
                borderRadius: 'var(--radius-md)', overflow: 'hidden', background: '#111',
              }}>
                <iframe
                  src={`https://player.vimeo.com/video/${resource.vimeo_id}?${resource.vimeo_hash ? `h=${resource.vimeo_hash}&` : ''}badge=0&autopause=0`}
                  frameBorder="0" allow="autoplay; fullscreen; picture-in-picture"
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
                  title={resource.title}
                />
              </div>
            )}

            {presenters.map((p) => (
              <PresenterCard key={p.id} presenter={p} accent={surface.primary} />
            ))}

            {/* Featured book / sponsor card (8-30-26: Jay Davidson's "Miracle on
                Market" on the Healing Place webinar). Data-driven off the sponsor
                fields; renders wherever they are set on a webinar row. Below the
                bio, book image at 90px (8-31-26, Jason: −40%). */}
            {resource.sponsor_text && (
              <div style={{
                background: '#ffffff', border: '1px solid var(--border-color)',
                borderRadius: '8px', padding: '1.5rem', display: 'grid',
                gridTemplateColumns: resource.sponsor_logo_url ? '1fr 90px' : '1fr',
                gap: '1.75rem', alignItems: 'center',
              }}>
                <div style={{ fontSize: '15px', lineHeight: 1.6, color: 'var(--text-body-dark)' }}>
                  {resource.sponsor_text}
                  {resource.sponsor_url && (
                    <a
                      href={resource.sponsor_url} target="_blank" rel="noopener noreferrer"
                      style={{ display: 'block', marginTop: '10px', fontWeight: 700, color: surface.primary }}
                    >
                      Learn more →
                    </a>
                  )}
                </div>
                {resource.sponsor_logo_url && (
                  <a href={resource.sponsor_url ?? '#'} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resource.sponsor_logo_url} alt=""
                      style={{ width: '100%', maxWidth: '90px', height: 'auto', display: 'block', margin: '0 auto', borderRadius: '4px', boxShadow: '0 2px 10px rgba(0,0,0,0.18)' }}
                    />
                  </a>
                )}
              </div>
            )}

            {/* Certificate panel. Wording is Jennifer's (10-19-26 email): how to
                earn the certificate and the two places to download it. */}
            {inMoodle && (
              <div style={PANEL}>
                <div style={PANEL_TITLE}>Certificate of Completion Details</div>
                <p style={PANEL_TEXT}>
                  To earn a Certificate of Completion, you will need to successfully complete
                  all required course activities, including any knowledge checks and evaluations.
                </p>
                <p style={{ ...PANEL_TEXT, marginTop: '1rem' }}>
                  Once completed, you can access and download your certificate in either of
                  the following ways:
                </p>
                <ul style={{ ...PANEL_TEXT, margin: '0.5rem 0 0', paddingLeft: '1.25rem' }}>
                  <li>
                    <strong>Within the course:</strong> Click &ldquo;Download Your
                    Certificate&rdquo; on the left side of the course content bar after the
                    &ldquo;Evaluation&rdquo; section.
                  </li>
                  <li style={{ marginTop: '0.5rem' }}>
                    <strong>From your profile:</strong> Click your profile circle in the
                    upper-right corner, select &ldquo;My Resources,&rdquo; scroll to the
                    &ldquo;Completed&rdquo; section, and click &ldquo;View certificate.&rdquo;
                  </li>
                </ul>
              </div>
            )}

            {resource.is_naadac_ce && (
              <div style={PANEL}>
                <div style={PANEL_TITLE}>NAADAC CE Details</div>
                <p style={PANEL_TEXT}>
                  This course has been approved by Fletcher Group, Inc., as a NAADAC Approved
                  Education Provider, for <strong>{ceLabel(credits)}</strong>. NAADAC Provider
                  {' '}#242360, Fletcher Group, Inc., is responsible for all aspects of their
                  programming.
                </p>
                {/* Per-webinar wording Jennifer owes us; the line stays off
                    until naadac_skill_groups is populated. */}
                {skillGroups.length > 0 && (
                  <p style={{ ...PANEL_TEXT, marginTop: '1rem' }}>
                    And aligns with NAADAC Skill Group(s):<br />
                    {skillGroups.join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
