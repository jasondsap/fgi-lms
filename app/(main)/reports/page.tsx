import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  BTN, CARD, Empty, NUM, SectionTitle, Stat, TD, TH, fmtDate, fmtDateTime,
} from '@/components/admin/activity-ui';
import { RATING_ITEMS } from '@/lib/evaluation-items';
import { requireSignIn } from '@/lib/lockdown';
import { monthOptions, parseReportRequest, reportQuery } from '@/lib/monthly-report';
import { getReportAccess, getStaffReport, typeLabel } from '@/lib/staff-reports';
import { getViewer } from '@/lib/viewer';

export const metadata: Metadata = { title: 'My Reports — FGI Learning Resource Center' };
export const dynamic = 'force-dynamic';

const nf = new Intl.NumberFormat('en-US');
const score = (v: number | null) => (v === null ? '—' : v.toFixed(1));
const pill = (active: boolean): React.CSSProperties => ({
  ...BTN, padding: '6px 12px', fontSize: '12.5px',
  background: active ? 'var(--fgi-navy)' : '#fff',
  borderColor: active ? 'var(--fgi-navy)' : 'var(--border-color)',
  color: active ? '#fff' : 'var(--text-secondary)',
});
const DATE_FIELD: React.CSSProperties = {
  padding: '5px 8px', fontSize: '13px', fontFamily: 'inherit', background: '#fff',
  border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)',
};
const RATING_SHORT: Record<(typeof RATING_ITEMS)[number]['key'], string> = {
  made_sense: 'Made sense', can_apply: 'Can apply', presented_well: 'Presented well',
  overall_impression: 'Overall', would_recommend: 'Recommend',
};

/**
 * My Reports (Jennifer, Monday "Role/staff permissions", 11-29-26): a staff
 * member's usage report for the content types an FGI admin has given them —
 * webinars for one person, podcasts for another. Counts, ratings and
 * anonymous comments only; no learner is named. Anyone without a grant gets
 * a 404, so the page leaks nothing. The types come from the grant, never
 * from the address bar.
 */
export default async function MyReportsPage({
  searchParams,
}: { searchParams: { month?: string; from?: string; to?: string } }) {
  await requireSignIn('/', '/reports');
  const viewer = await getViewer();
  const access = await getReportAccess(viewer.userId);
  if (!access) notFound();

  const req = parseReportRequest({ month: searchParams.month, from: searchParams.from, to: searchParams.to });
  const w = req.window;
  const r = await getStaffReport(access, w);
  const base = '/reports';
  const month = (key: string) => `${base}?${reportQuery({ ...req, window: { ...w, key, range: undefined } })}`;
  const exportHref = (format: 'xlsx' | 'csv') => `/api/reports/export?${reportQuery(req, { format })}`;
  const what = access.types.map(typeLabel).join(', ');
  const hasPlays = r.totals.plays > 0 || access.types.includes('podcast');
  const hasCompletions = r.totals.completions > 0;

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '2.5rem 1.5rem 4rem' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fgi-navy)', margin: 0 }}>
            My Reports <span style={{ color: 'var(--fgi-blue)' }}>· {w.label}</span>
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '4px 0 0', lineHeight: 1.5, maxWidth: '70ch' }}>
            {w.isCurrent ? (w.range ? 'Up to today. ' : 'Month to date. ') : ''}
            How people used <strong>{what}</strong> across the Learning Resource Center and its portals.
            Signed-in learners only — Fletcher Group staff are not counted, and no one is named.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <a href={exportHref('xlsx')} style={{ ...BTN, background: 'var(--fgi-blue)', color: '#fff' }}>Download Excel</a>
          <a href={exportHref('csv')} style={BTN}>Download CSV</a>
        </div>
      </div>

      <div className="no-print" style={{ ...CARD, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
          {monthOptions().slice(0, 6).reverse().map((m) => (
            <Link key={m.key} href={month(m.key)} style={pill(!w.range && m.key === w.key)}>
              {m.label.replace(/ \d{4}$/, '')}
            </Link>
          ))}
        </div>
        <form method="get" action={base} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Or a date range:</span>
          <input type="date" name="from" required defaultValue={w.range?.from ?? w.since} aria-label="From" style={DATE_FIELD} />
          <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>to</span>
          <input type="date" name="to" required defaultValue={w.range?.to ?? w.lastDay} aria-label="To" style={DATE_FIELD} />
          <button type="submit" style={{ ...pill(Boolean(w.range)), cursor: 'pointer' }}>Show range</button>
        </form>
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '16px' }}>
        <Stat label="Items" value={nf.format(r.totals.items)} />
        <Stat label="People" value={nf.format(r.totals.people)} />
        <Stat label="Views" value={nf.format(r.totals.views)} />
        <Stat label="Downloads" value={nf.format(r.totals.downloads)} />
        <Stat label="Shares" value={nf.format(r.totals.shares)} />
        {hasPlays && <Stat label="Plays" value={nf.format(r.totals.plays)} />}
        {hasCompletions && <Stat label="Completions" value={nf.format(r.totals.completions)} />}
        <Stat label="Evaluations" value={nf.format(r.totals.evaluations)} />
      </div>

      <SectionTitle aside={<span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>Most viewed first · items with no activity are listed too</span>}>
        By item
      </SectionTitle>
      {r.items.length === 0 ? <Empty>No published items of this kind yet.</Empty> : (
        <div style={{ ...CARD, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
            <thead><tr>
              <th style={TH}>Item</th>
              <th style={TH}>Type</th>
              <th style={TH}>Date</th>
              <th style={{ ...TH, textAlign: 'right' }}>Unique viewers</th>
              <th style={{ ...TH, textAlign: 'right' }}>Views</th>
              <th style={{ ...TH, textAlign: 'right' }}>Downloads</th>
              <th style={{ ...TH, textAlign: 'right' }}>Shares</th>
              {hasPlays && <th style={{ ...TH, textAlign: 'right' }}>Plays</th>}
              {hasCompletions && <th style={{ ...TH, textAlign: 'right' }}>Completions</th>}
              <th style={{ ...TH, textAlign: 'right' }}>Evaluations</th>
              <th style={{ ...TH, textAlign: 'right' }}>Overall (0–10)</th>
            </tr></thead>
            <tbody>
              {r.items.map((i) => (
                <tr key={i.id}>
                  <td style={TD}>
                    <Link href={`/resource/${i.slug}`} style={{ color: 'var(--fgi-blue)' }}>{i.title}</Link>
                    {i.course_code && <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}> · {i.course_code}</span>}
                  </td>
                  <td style={{ ...TD, whiteSpace: 'nowrap' }}>{typeLabel(i.type)}</td>
                  <td style={{ ...TD, whiteSpace: 'nowrap' }}>{fmtDate(i.published_on)}</td>
                  <td style={{ ...NUM, fontWeight: 700 }}>{nf.format(i.viewers)}</td>
                  <td style={NUM}>{nf.format(i.views)}</td>
                  <td style={NUM}>{nf.format(i.downloads)}</td>
                  <td style={NUM}>{nf.format(i.shares)}</td>
                  {hasPlays && <td style={NUM}>{nf.format(i.plays)}</td>}
                  {hasCompletions && <td style={NUM}>{nf.format(i.completions)}</td>}
                  <td style={NUM}>{nf.format(i.eval_responses)}</td>
                  <td style={NUM}>{score(i.eval_overall)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {r.evaluations && (
        <>
          <SectionTitle aside={<span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>Average ratings, 0–10</span>}>
            Evaluations
          </SectionTitle>
          {r.evaluations.byItem.length === 0 ? <Empty>No evaluations submitted for these items in this period.</Empty> : (
            <div style={{ ...CARD, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px' }}>
                <thead><tr>
                  <th style={TH}>Item</th>
                  <th style={{ ...TH, textAlign: 'right' }}>Responses</th>
                  {RATING_ITEMS.map((i) => <th key={i.key} style={{ ...TH, textAlign: 'right' }} title={i.prompt}>{RATING_SHORT[i.key]}</th>)}
                </tr></thead>
                <tbody>
                  {r.evaluations.byItem.map((e) => (
                    <tr key={`${e.title}-${e.course_code}`}>
                      <td style={TD}>
                        {e.title}
                        {e.course_code && <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}> · {e.course_code}</span>}
                      </td>
                      <td style={{ ...NUM, fontWeight: 700 }}>{nf.format(e.responses)}</td>
                      {RATING_ITEMS.map((i) => <td key={i.key} style={NUM}>{score(e[i.key])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {r.evaluations.comments.length > 0 && (
            <details style={{ marginTop: '8px' }}>
              <summary style={{ fontSize: '13px', color: 'var(--fgi-blue)', cursor: 'pointer' }}>
                Written comments ({r.evaluations.comments.length}) — shown without names
              </summary>
              <div style={{ ...CARD, marginTop: '8px', overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px' }}>
                  <thead><tr>
                    <th style={TH}>Submitted</th><th style={TH}>Item</th>
                    <th style={TH}>Liked</th><th style={TH}>Did not like</th><th style={TH}>Suggestions</th>
                  </tr></thead>
                  <tbody>
                    {r.evaluations.comments.map((c, i) => (
                      <tr key={i}>
                        <td style={{ ...TD, whiteSpace: 'nowrap' }}>{fmtDateTime(c.created_at)}</td>
                        <td style={TD}>{c.title}</td>
                        <td style={TD}>{c.liked ?? ''}</td>
                        <td style={TD}>{c.disliked ?? ''}</td>
                        <td style={TD}>{c.future_topics ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}

      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '22px 0 0', lineHeight: 1.6 }}>
        Views, downloads and shares are counted for signed-in learners. View history starts Aug 29, 2026; downloads and
        shares Sep 17, 2026; podcast plays Oct 1, 2026. Plays on Spotify, Apple and other platforms are not visible here.
        Months and days are in UTC. Need a different report? Ask a Learning Resource Center admin.
      </p>
    </div>
  );
}
