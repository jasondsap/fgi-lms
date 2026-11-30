import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  BTN, CARD, Empty, NUM, SectionTitle, TD, TH, fmtDateTime,
} from '@/components/admin/activity-ui';
import { RATING_ITEMS } from '@/lib/evaluation-items';
import {
  REPORT_DEFINITIONS, SURFACES, SURFACE_LABEL, getMonthlyReport, monthOptions, parseMonth, trafficSplit,
  type EvaluationSummary, type MonthlyReport, type Split, type Surface,
} from '@/lib/monthly-report';
import type { DimRow } from '@/lib/vercel-analytics';
import { getViewer } from '@/lib/viewer';
import { RESOURCE_TYPE_LABELS, type ResourceType } from '@/types';

export const metadata: Metadata = { title: 'Monthly Report — FGI Learning Resource Center' };
export const dynamic = 'force-dynamic';

const nf = new Intl.NumberFormat('en-US');
const typeLabel = (t: string | null) => (t ? RESOURCE_TYPE_LABELS[t as ResourceType] ?? t : '');
const score = (v: number | null) => (v === null ? '—' : v.toFixed(1));

/** Short column heads for the five rating items — the prompts are sentences. */
const RATING_SHORT: Record<(typeof RATING_ITEMS)[number]['key'], string> = {
  made_sense: 'Made sense',
  can_apply: 'Can apply',
  presented_well: 'Presented well',
  overall_impression: 'Overall',
  would_recommend: 'Recommend',
};

const TOTAL_TH: React.CSSProperties = { ...TH, textAlign: 'right', borderLeft: '1px solid var(--border-color)' };
const TOTAL_TD: React.CSSProperties = { ...NUM, fontWeight: 700, borderLeft: '1px solid var(--border-color)' };
const MUTED: React.CSSProperties = { fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: 1.5 };

function Table({ head, children, minWidth }: { head: React.ReactNode; children: React.ReactNode; minWidth?: string }) {
  return (
    <div style={{ ...CARD, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth }}>
        <thead><tr>{head}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** The FGI · CARR · SCARR · Total column heads every split table shares. */
function SplitHead({ first }: { first: string }) {
  return (
    <>
      <th style={TH}>{first}</th>
      {SURFACES.map((s) => <th key={s} style={{ ...TH, textAlign: 'right' }}>{SURFACE_LABEL[s]}</th>)}
      <th style={TOTAL_TH}>Total</th>
    </>
  );
}

/** One row of a split table. `fmt` lets evaluation averages render as 7.9 instead of 8. */
function SplitRow({
  label, split, note, muted, fmt = (v) => nf.format(v),
}: { label: React.ReactNode; split: Split | null; note?: string; muted?: boolean; fmt?: (v: number) => string }) {
  const color = muted ? 'var(--text-muted)' : undefined;
  return (
    <tr>
      <td style={{ ...TD, color }}>
        {label}
        {note && <div style={{ ...MUTED, fontSize: '12px' }}>{note}</div>}
      </td>
      {SURFACES.map((s) => <td key={s} style={{ ...NUM, color }}>{split ? fmt(split[s]) : '—'}</td>)}
      <td style={{ ...TOTAL_TD, color }}>{split ? fmt(split.total) : '—'}</td>
    </tr>
  );
}

function DimTable({ title, rows, keyLabel }: { title: string; rows: DimRow[]; keyLabel: string }) {
  return (
    <div style={{ flex: '1 1 300px', minWidth: 0 }}>
      <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-secondary)', margin: '0 0 6px' }}>{title}</h3>
      {rows.length === 0 ? <Empty>Nothing recorded.</Empty> : (
        <Table head={<><th style={TH}>{keyLabel}</th><th style={{ ...TH, textAlign: 'right' }}>Page views</th><th style={{ ...TH, textAlign: 'right' }}>Visitors</th></>}>
          {rows.map((r) => (
            <tr key={r.key}>
              <td style={{ ...TD, maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.key || '(none)'}</td>
              <td style={NUM}>{nf.format(r.pageviews)}</td>
              <td style={NUM}>{nf.format(r.visitors)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function MonthNav({ r }: { r: MonthlyReport }) {
  const { month } = r;
  const pill = (active: boolean): React.CSSProperties => ({
    ...BTN, padding: '6px 12px', fontSize: '12.5px',
    background: active ? 'var(--fgi-navy)' : '#fff',
    borderColor: active ? 'var(--fgi-navy)' : 'var(--border-color)',
    color: active ? '#fff' : 'var(--text-secondary)',
  });
  return (
    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
      {month.prev !== month.key && (
        <Link href={`/admin/reports/monthly?month=${month.prev}`} style={pill(false)} aria-label="Previous month">←</Link>
      )}
      {monthOptions().slice(0, 6).reverse().map((m) => (
        <Link key={m.key} href={`/admin/reports/monthly?month=${m.key}`} style={pill(m.key === month.key)}>
          {m.label.replace(/ \d{4}$/, '')}
        </Link>
      ))}
      {month.next && (
        <Link href={`/admin/reports/monthly?month=${month.next}`} style={pill(false)} aria-label="Next month">→</Link>
      )}
    </div>
  );
}

const PORTAL_PILL: React.CSSProperties = {
  display: 'inline-block', fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em',
  padding: '1px 7px', borderRadius: '999px', background: '#eef1f3', color: '#5f6e7c', whiteSpace: 'nowrap',
};
const Portal = ({ s }: { s: Surface }) => <span style={PORTAL_PILL}>{SURFACE_LABEL[s]}</span>;

/**
 * Monthly report (Jennifer, 10-1-26; split by portal 10-2-26). Her monthly
 * report to FGI leadership needs every figure separated into FGI, CARR and
 * SCARR, so every table here carries those three columns and a Total, with
 * one set of definitions (bottom of the page, and a sheet in the export)
 * saying exactly how each number is counted. Defaults to last month — the
 * one being reported on. Admin only; 404 otherwise, like the rest of /admin.
 */
export default async function MonthlyReportPage({
  searchParams,
}: { searchParams: { month?: string } }) {
  const viewer = await getViewer();
  if (viewer.role !== 'admin') notFound();

  const month = parseMonth(searchParams.month);
  const r = await getMonthlyReport(month);
  const ev = r.evaluations.summary;
  const evSplit = (k: keyof Pick<EvaluationSummary, 'responses' | 'users' | 'items' | 'may_contact' | 'with_text'>): Split =>
    ({ fgi: ev.fgi[k], colorado: ev.colorado[k], scarr: ev.scarr[k], total: ev.total[k] });
  const ratingSplit = (k: (typeof RATING_ITEMS)[number]['key']): Split =>
    ({ fgi: ev.fgi[k] ?? NaN, colorado: ev.colorado[k] ?? NaN, scarr: ev.scarr[k] ?? NaN, total: ev.total[k] ?? NaN });
  const ratingFmt = (v: number) => (Number.isNaN(v) ? '—' : v.toFixed(1));
  const exportHref = (format: 'xlsx' | 'csv') => `/api/admin/reports/monthly/export?month=${month.key}&format=${format}`;
  const trafficError = r.traffic && 'error' in r.traffic ? r.traffic.error : null;

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '2.5rem 1.5rem 4rem' }}>
      <div style={{ marginBottom: '14px' }}>
        <Link href="/admin" style={{ fontSize: '13.5px', color: 'var(--fgi-blue)', textDecoration: 'underline' }}>
          ← Admin
        </Link>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fgi-navy)', margin: 0 }}>
            Monthly Report <span style={{ color: 'var(--fgi-blue)' }}>· {month.label}</span>
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '4px 0 0', lineHeight: 1.5 }}>
            {month.isCurrent ? 'Month to date. ' : ''}
            One calendar month, separated into FGI, CARR and SCARR. Staff and admin accounts are excluded from every figure.
            <a href="#definitions" style={{ color: 'var(--fgi-blue)', marginLeft: '6px' }}>How each number is counted ↓</a>
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <a href={exportHref('xlsx')} style={{ ...BTN, background: 'var(--fgi-blue)', color: '#fff' }}>Download Excel</a>
          <a href={exportHref('csv')} style={BTN}>Download CSV</a>
        </div>
      </div>

      <MonthNav r={r} />

      {/* ── Summary ── */}
      <SectionTitle aside={<span style={MUTED}>{month.label}</span>}>Summary</SectionTitle>
      {trafficError && (
        <div role="alert" style={{ ...CARD, padding: '12px 16px', borderLeft: '4px solid #b3261e', fontSize: '13.5px', marginBottom: '10px' }}>{trafficError}</div>
      )}
      <Table minWidth="640px" head={<SplitHead first="Metric" />}>
        <SplitRow label="Site visitors" note="Vercel — browsers, signed in or not, each counted once for the month" split={trafficSplit(r.traffic, 'visitors')} />
        <SplitRow label="Page views" note="Vercel — portal columns by page address" split={trafficSplit(r.traffic, 'pageviews')} />
        <SplitRow label="New registrations" note="By the site registered through" split={r.registrations.total} />
        <SplitRow label="Active accounts" note="Signed-in learners with any logged action; Total counts a person once" split={r.activity.activeUsers} />
        <SplitRow label="Resource views" split={r.activity.views} />
        <SplitRow label="Downloads" split={r.activity.downloads} />
        <SplitRow label="Shares" split={r.activity.shares} />
        <SplitRow label="Podcast plays" note="Episodes live in the FGI library; history from Oct 1, 2026" split={r.activity.plays} />
        <SplitRow label="Course completions" note="Completed Moodle courses" split={r.activity.courseCompletions} />
        <SplitRow label="People who completed a course" muted split={r.activity.completers} />
        <SplitRow label="Evaluation responses" split={evSplit('responses')} />
        <SplitRow label="Evaluation respondents" muted split={evSplit('users')} />
      </Table>

      {/* ── Registrations ── */}
      <SectionTitle aside={<span style={MUTED}>
        {r.registrations.excludedStaff > 0 && `${r.registrations.excludedStaff} staff/admin account${r.registrations.excludedStaff === 1 ? '' : 's'} registered this month, excluded`}
      </span>}>
        New registrations · &#34;I am a…&#34;
      </SectionTitle>
      <Table minWidth="640px" head={<SplitHead first="Category — select all that apply, so picks exceed people" />}>
        {r.registrations.byRole.map((x) => <SplitRow key={x.role} label={x.label} split={x.users} />)}
        <SplitRow label="Picked more than one category" muted split={r.registrations.multiRole} />
        <SplitRow label={<strong>New registrations</strong>} split={r.registrations.total} />
      </Table>
      {r.registrations.otherTexts.length > 0 && (
        <details style={{ marginTop: '8px' }}>
          <summary style={{ fontSize: '13px', color: 'var(--fgi-blue)', cursor: 'pointer' }}>
            &#34;Other&#34; answers in their own words ({r.registrations.otherTexts.length})
          </summary>
          <ul style={{ fontSize: '13px', lineHeight: 1.7, color: 'var(--text-secondary)', margin: '8px 0 0', paddingLeft: '20px' }}>
            {r.registrations.otherTexts.map((x, i) => <li key={i}><Portal s={x.surface} /> {x.text}</li>)}
          </ul>
        </details>
      )}

      {/* ── Podcast ── */}
      <SectionTitle aside={<span style={MUTED}>FGI library only — no portal split</span>}>Podcast</SectionTitle>
      {r.podcast.length === 0 ? <Empty>No published podcast episodes.</Empty> : (
        <Table minWidth="560px" head={<>
          <th style={TH}>Episode</th>
          <th style={{ ...TH, textAlign: 'right' }}>Unique listeners</th>
          <th style={{ ...TH, textAlign: 'right' }}>Plays</th>
          <th style={{ ...TH, textAlign: 'right' }}>Unique viewers</th>
          <th style={{ ...TH, textAlign: 'right' }}>Page opens</th>
        </>}>
          {r.podcast.map((p) => (
            <tr key={p.id}>
              <td style={TD}><Link href={`/admin/activity/resource/${p.id}`} style={{ color: 'var(--fgi-blue)' }}>{p.title}</Link></td>
              <td style={{ ...NUM, fontWeight: 700 }}>{nf.format(p.players)}</td>
              <td style={NUM}>{nf.format(p.plays)}</td>
              <td style={NUM}>{nf.format(p.openers)}</td>
              <td style={NUM}>{nf.format(p.opens)}</td>
            </tr>
          ))}
        </Table>
      )}
      <p style={{ ...MUTED, margin: '6px 0 0' }}>
        Unique listeners are signed-in learners who started the audio at least once (including the Trailer button on episode pages);
        plays count every start. Unique viewers opened the episode page at least once; page opens count every visit.
        Play tracking began Oct 1, 2026; before that only page opens exist. Plays on Spotify, Apple, and other platforms are not visible here.
      </p>

      {/* ── Evaluations ── */}
      <SectionTitle>Evaluations</SectionTitle>
      {ev.total.responses === 0 ? <Empty>No evaluations submitted this month.</Empty> : (
        <>
          <Table minWidth="640px" head={<SplitHead first="Average rating (0–10)" />}>
            {RATING_ITEMS.map((i) => <SplitRow key={i.key} label={i.prompt} split={ratingSplit(i.key)} fmt={ratingFmt} />)}
            <SplitRow label="Responses" split={evSplit('responses')} />
            <SplitRow label="People who responded" note="Total counts a person once" muted split={evSplit('users')} />
            <SplitRow label="Items evaluated" muted split={evSplit('items')} />
            <SplitRow label="May be contacted" muted split={evSplit('may_contact')} />
            <SplitRow label="Wrote comments" muted split={evSplit('with_text')} />
          </Table>

          <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-secondary)', margin: '14px 0 6px' }}>By item</h3>
          <Table minWidth="760px" head={<>
            <th style={TH}>Portal</th>
            <th style={TH}>Item</th>
            <th style={TH}>Type</th>
            <th style={{ ...TH, textAlign: 'right' }}>Responses</th>
            {RATING_ITEMS.map((i) => <th key={i.key} style={{ ...TH, textAlign: 'right' }} title={i.prompt}>{RATING_SHORT[i.key]}</th>)}
          </>}>
            {r.evaluations.byItem.map((e) => (
              <tr key={`${e.surface}-${e.resource_id ?? e.title}`}>
                <td style={TD}><Portal s={e.surface} /></td>
                <td style={TD}>
                  {e.resource_id
                    ? <Link href={`/admin/activity/resource/${e.resource_id}`} style={{ color: 'var(--fgi-blue)' }}>{e.title}</Link>
                    : e.title}
                  {e.course_code && <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}> · {e.course_code}</span>}
                </td>
                <td style={{ ...TD, whiteSpace: 'nowrap' }}>{typeLabel(e.type)}</td>
                <td style={{ ...NUM, fontWeight: 700 }}>{nf.format(e.responses)}</td>
                {RATING_ITEMS.map((i) => <td key={i.key} style={NUM}>{e[i.key].toFixed(1)}</td>)}
              </tr>
            ))}
          </Table>
          {r.evaluations.comments.length > 0 && (
            <details style={{ marginTop: '8px' }}>
              <summary style={{ fontSize: '13px', color: 'var(--fgi-blue)', cursor: 'pointer' }}>
                Written comments ({r.evaluations.comments.length})
              </summary>
              <div style={{ ...CARD, marginTop: '8px', overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
                  <thead><tr>
                    <th style={TH}>Submitted</th><th style={TH}>Portal</th><th style={TH}>Item</th>
                    <th style={TH}>Liked</th><th style={TH}>Did not like</th><th style={TH}>Suggestions</th>
                  </tr></thead>
                  <tbody>
                    {r.evaluations.comments.map((c, i) => (
                      <tr key={i}>
                        <td style={{ ...TD, whiteSpace: 'nowrap' }}>{fmtDateTime(c.created_at)}</td>
                        <td style={TD}><Portal s={c.surface} /></td>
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

      {/* ── Most-used resources, one table per portal ── */}
      <SectionTitle aside={<span style={MUTED}>Signed-in learners · top 15 per portal</span>}>Most-used resources</SectionTitle>
      {SURFACES.map((s) => (
        <div key={s} style={{ marginBottom: '14px' }}>
          <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-secondary)', margin: '0 0 6px' }}>
            {SURFACE_LABEL[s]}
            <span style={{ fontWeight: 400 }}>
              {' '}— {nf.format(r.activity.views[s])} views · {nf.format(r.activity.downloads[s])} downloads · {nf.format(r.activity.shares[s])} shares · {nf.format(r.activity.courseCompletions[s])} course completions
            </span>
          </h3>
          {r.activity.topResources[s].length === 0 ? <Empty>No signed-in learner activity on {SURFACE_LABEL[s]} this month.</Empty> : (
            <Table minWidth="680px" head={<>
              <th style={TH}>Resource</th>
              <th style={TH}>Type</th>
              <th style={{ ...TH, textAlign: 'right' }}>Unique viewers</th>
              <th style={{ ...TH, textAlign: 'right' }}>Views</th>
              <th style={{ ...TH, textAlign: 'right' }}>Downloads</th>
              <th style={{ ...TH, textAlign: 'right' }}>Shares</th>
              <th style={{ ...TH, textAlign: 'right' }}>Course completions</th>
            </>}>
              {r.activity.topResources[s].map((x) => (
                <tr key={x.id}>
                  <td style={TD}>
                    <Link href={`/admin/activity/resource/${x.id}`} style={{ color: 'var(--fgi-blue)' }}>{x.title}</Link>
                    {x.course_code && <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}> · {x.course_code}</span>}
                  </td>
                  <td style={{ ...TD, whiteSpace: 'nowrap' }}>{typeLabel(x.type)}</td>
                  <td style={{ ...NUM, fontWeight: 700 }}>{nf.format(x.viewers)}</td>
                  <td style={NUM}>{nf.format(x.views)}</td>
                  <td style={NUM}>{nf.format(x.downloads)}</td>
                  <td style={NUM}>{nf.format(x.shares)}</td>
                  <td style={NUM}>{nf.format(x.completions)}</td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      ))}

      {/* ── Traffic ── */}
      <SectionTitle aside={<span style={MUTED}>Vercel · whole site</span>}>Site traffic</SectionTitle>
      {r.traffic === null ? (
        <Empty>Vercel Web Analytics is not configured on this deployment — see the Analytics page for setup.</Empty>
      ) : 'error' in r.traffic ? (
        <div role="alert" style={{ ...CARD, padding: '14px 16px', borderLeft: '4px solid #b3261e', fontSize: '14px' }}>{r.traffic.error}</div>
      ) : (
        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
          <DimTable title="Devices" rows={r.traffic.devices} keyLabel="Device" />
          <DimTable title="Top pages" rows={r.traffic.topPages} keyLabel="Path" />
          <DimTable title="Countries" rows={r.traffic.countries} keyLabel="Country" />
        </div>
      )}

      {/* ── Definitions ── */}
      <SectionTitle>
        <span id="definitions">How each number is counted</span>
      </SectionTitle>
      <div style={{ ...CARD, padding: '4px 16px' }}>
        <dl style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.55 }}>
          {REPORT_DEFINITIONS.map((d) => (
            <div key={d.term} style={{ padding: '10px 0', borderBottom: '1px solid var(--border-color)' }}>
              <dt style={{ fontWeight: 700, color: 'var(--fgi-navy)' }}>{d.term}</dt>
              <dd style={{ margin: '2px 0 0', color: 'var(--text-secondary)' }}>{d.definition}</dd>
            </div>
          ))}
        </dl>
      </div>

      <p style={{ ...MUTED, fontSize: '12px', margin: '22px 0 0', lineHeight: 1.6 }}>
        The same definitions ship as a sheet in the Excel download. Moodle lesson-level detail stays in Moodle.
        Generated {fmtDateTime(r.generatedAt)}.
      </p>
    </div>
  );
}
