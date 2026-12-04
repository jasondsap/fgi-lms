import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  BTN, CARD, Empty, NUM, SectionTitle, TD, TH, fmtDateTime,
} from '@/components/admin/activity-ui';
import MonthlyReportMail from '@/components/admin/MonthlyReportMail';
import ReportAssistant from '@/components/admin/ReportAssistant';
import { RATING_ITEMS } from '@/lib/evaluation-items';
import {
  REPORT_PRESETS, SURFACES, SURFACE_LABEL, getMonthlyReport, monthOptions, parseReportRequest, reportDefinitions,
  reportQuery, scopeSurfaces, trafficSplit,
  type EvaluationSummary, type ReportBy, type ReportPreset, type ReportRequest, type ReportScope, type Split,
  type Surface, type TrendRow,
} from '@/lib/monthly-report';
import { listSubscriptions } from '@/lib/monthly-report-mail';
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
function SplitHead({ first, scope }: { first: string; scope: ReportScope }) {
  return (
    <>
      <th style={TH}>{first}</th>
      {scopeSurfaces(scope).map((s) => <th key={s} style={{ ...TH, textAlign: 'right' }}>{SURFACE_LABEL[s]}</th>)}
      {scope === 'all' && <th style={TOTAL_TH}>Total</th>}
    </>
  );
}

/** One row of a split table. `fmt` lets evaluation averages render as 7.9 instead of 8. */
function SplitRow({
  label, split, note, muted, scope, fmt = (v) => nf.format(v),
}: { label: React.ReactNode; split: Split | null; note?: string; muted?: boolean; scope: ReportScope; fmt?: (v: number) => string }) {
  const color = muted ? 'var(--text-muted)' : undefined;
  return (
    <tr>
      <td style={{ ...TD, color }}>
        {label}
        {note && <div style={{ ...MUTED, fontSize: '12px' }}>{note}</div>}
      </td>
      {scopeSurfaces(scope).map((s) => <td key={s} style={{ ...NUM, color }}>{split ? fmt(split[s]) : '—'}</td>)}
      {scope === 'all' && <td style={{ ...TOTAL_TD, color }}>{split ? fmt(split.total) : '—'}</td>}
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

const pill = (active: boolean): React.CSSProperties => ({
  ...BTN, padding: '6px 12px', fontSize: '12.5px',
  background: active ? 'var(--fgi-navy)' : '#fff',
  borderColor: active ? 'var(--fgi-navy)' : 'var(--border-color)',
  color: active ? '#fff' : 'var(--text-secondary)',
});
const CTRL_LABEL: React.CSSProperties = {
  fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em',
  color: 'var(--text-muted)', flex: '0 0 92px',
};
const DATE_FIELD: React.CSSProperties = {
  padding: '5px 8px', fontSize: '13px', fontFamily: 'inherit', background: '#fff',
  border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)',
};

/**
 * Everything that chooses what the report shows (11-29-26): the period (a
 * month or any date range), which portal columns, how those columns are
 * counted, and Jennifer's two standing reports as one-click presets. All
 * plain links and one GET form, so the page stays server-rendered.
 */
function Controls({ req, boxes }: { req: ReportRequest; boxes: boolean }) {
  const { window: w, by, scope } = req;
  const base = '/admin/reports/monthly';
  // The evaluations layout is a display choice, so it rides along on every link.
  const keep: Record<string, string> = boxes ? { ev: 'boxes' } : {};
  const to = (change: Partial<ReportRequest>) => `${base}?${reportQuery({ ...req, ...change }, keep)}`;
  const month = (key: string) => `${base}?${reportQuery({ ...req, window: { ...w, key, range: undefined } }, keep)}`;
  const preset = (k: ReportPreset) => to({ by: REPORT_PRESETS[k].by, scope: REPORT_PRESETS[k].scope });
  const isPreset = (k: ReportPreset) => by === REPORT_PRESETS[k].by && scope === REPORT_PRESETS[k].scope;
  const row: React.CSSProperties = { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' };
  const scopes: Array<{ value: ReportScope; label: string }> = [
    { value: 'all', label: 'All portals' },
    ...SURFACES.map((x) => ({ value: x as ReportScope, label: `${SURFACE_LABEL[x]} only` })),
  ];
  const counts: Array<{ value: ReportBy; label: string }> = [
    { value: 'activity', label: 'Where it happened' },
    { value: 'home', label: 'Registrant (home portal)' },
  ];
  return (
    <div className="no-print" style={{ ...CARD, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={row}>
        <span style={CTRL_LABEL}>Report</span>
        {(Object.keys(REPORT_PRESETS) as ReportPreset[]).map((k) => (
          <Link key={k} href={preset(k)} style={pill(isPreset(k))}>{REPORT_PRESETS[k].label}</Link>
        ))}
      </div>
      <div style={row}>
        <span style={CTRL_LABEL}>Month</span>
        {!w.range && w.prev !== w.key && <Link href={month(w.prev)} style={pill(false)} aria-label="Previous month">←</Link>}
        {monthOptions().slice(0, 6).reverse().map((m) => (
          <Link key={m.key} href={month(m.key)} style={pill(!w.range && m.key === w.key)}>
            {m.label.replace(/ \d{4}$/, '')}
          </Link>
        ))}
        {!w.range && w.next && <Link href={month(w.next)} style={pill(false)} aria-label="Next month">→</Link>}
      </div>
      <form method="get" action={base} style={row}>
        <span style={CTRL_LABEL}>Date range</span>
        {by === 'home' && <input type="hidden" name="by" value="home" />}
        {scope !== 'all' && <input type="hidden" name="scope" value={scope} />}
        {boxes && <input type="hidden" name="ev" value="boxes" />}
        <input type="date" name="from" required defaultValue={w.range?.from ?? w.since} aria-label="From" style={DATE_FIELD} />
        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>to</span>
        <input type="date" name="to" required defaultValue={w.range?.to ?? w.lastDay} aria-label="To" style={DATE_FIELD} />
        <button type="submit" style={{ ...pill(Boolean(w.range)), cursor: 'pointer' }}>Show range</button>
        <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>A range longer than one month adds a month-by-month table.</span>
      </form>
      <div style={row}>
        <span style={CTRL_LABEL}>Portal</span>
        {scopes.map((x) => <Link key={x.value} href={to({ scope: x.value })} style={pill(scope === x.value)}>{x.label}</Link>)}
      </div>
      <div style={row}>
        <span style={CTRL_LABEL}>Count by</span>
        {counts.map((x) => <Link key={x.value} href={to({ by: x.value })} style={pill(by === x.value)}>{x.label}</Link>)}
      </div>
    </div>
  );
}

/** Month-by-month figures for one column of the report. */
function TrendTable({ rows, col }: { rows: TrendRow[]; col: Surface | 'total' }) {
  const metrics: Array<[string, (m: TrendRow) => number]> = [
    ['New registrations', (m) => m.registrations[col]],
    ['Active accounts', (m) => m.activeUsers[col]],
    ['Views', (m) => m.views[col]],
    ['Downloads', (m) => m.downloads[col]],
    ['Shares', (m) => m.shares[col]],
    ['Podcast plays', (m) => m.plays[col]],
    ['Course completions', (m) => m.courseCompletions[col]],
    ['Evaluations', (m) => m.evaluations[col]],
  ];
  return (
    <Table minWidth="760px" head={<>
      <th style={TH}>Month</th>
      {metrics.map(([label]) => <th key={label} style={{ ...TH, textAlign: 'right' }}>{label}</th>)}
    </>}>
      {rows.map((m) => (
        <tr key={m.key}>
          <td style={{ ...TD, whiteSpace: 'nowrap' }}>{m.label}</td>
          {metrics.map(([label, get]) => <td key={label} style={NUM}>{nf.format(get(m))}</td>)}
        </tr>
      ))}
    </Table>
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
}: { searchParams: { month?: string; from?: string; to?: string; by?: string; scope?: string; ev?: string } }) {
  const viewer = await getViewer();
  if (viewer.role !== 'admin' || !viewer.userId) notFound();

  const req = parseReportRequest(searchParams);
  const boxes = searchParams.ev === 'boxes';
  const evHref = (asBoxes: boolean) =>
    `/admin/reports/monthly?${reportQuery(req, asBoxes ? { ev: 'boxes' } : {})}#evaluations`;
  const { window: month, scope } = req;
  const cols = scopeSurfaces(scope);
  const [r, subscribed] = await Promise.all([
    getMonthlyReport(month, req.by),
    listSubscriptions(viewer.userId).catch(() => [] as ReportPreset[]),
  ]);
  const byHome = r.by === 'home';
  const period = month.range ? 'in this period' : 'this month';
  const scopeName = scope === 'all' ? 'FGI, CARR and SCARR' : `${SURFACE_LABEL[scope]} only`;
  const ev = r.evaluations.summary;
  const evSplit = (k: keyof Pick<EvaluationSummary, 'responses' | 'users' | 'items' | 'may_contact' | 'with_text'>): Split =>
    ({ fgi: ev.fgi[k], colorado: ev.colorado[k], scarr: ev.scarr[k], total: ev.total[k] });
  const ratingSplit = (k: (typeof RATING_ITEMS)[number]['key']): Split =>
    ({ fgi: ev.fgi[k] ?? NaN, colorado: ev.colorado[k] ?? NaN, scarr: ev.scarr[k] ?? NaN, total: ev.total[k] ?? NaN });
  const ratingFmt = (v: number) => (Number.isNaN(v) ? '—' : v.toFixed(1));
  const exportHref = (format: 'xlsx' | 'csv') => `/api/admin/reports/monthly/export?${reportQuery(req, { format })}`;
  const trafficError = r.traffic && 'error' in r.traffic ? r.traffic.error : null;
  // Lists that carry a portal on each row only show the portals in scope.
  const otherTexts = r.registrations.otherTexts.filter((x) => cols.includes(x.surface));
  const evalItems = r.evaluations.byItem.filter((x) => cols.includes(x.surface));
  const evalComments = r.evaluations.comments.filter((x) => cols.includes(x.surface));
  const evCol: Surface | 'total' = scope === 'all' ? 'total' : scope;
  const evalResponses = ev[evCol].responses;
  const portalHead = byHome ? 'Home portal' : 'Portal';
  const showCross = scope === 'all' || scope === 'fgi';
  const cross = r.crossPortal;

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
            {month.range ? 'Report' : 'Monthly Report'} <span style={{ color: 'var(--fgi-blue)' }}>· {month.label}</span>
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '4px 0 0', lineHeight: 1.5 }}>
            {month.isCurrent ? (month.range ? 'Up to today. ' : 'Month to date. ') : ''}
            {month.range ? 'A custom date range' : 'One calendar month'} — {scopeName}, counted by{' '}
            <strong>{byHome ? 'registrant (home portal)' : 'where the activity happened'}</strong>.
            Staff and admin accounts are excluded from every figure.
            <a href="#definitions" style={{ color: 'var(--fgi-blue)', marginLeft: '6px' }}>How each number is counted ↓</a>
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <a href={exportHref('xlsx')} style={{ ...BTN, background: 'var(--fgi-blue)', color: '#fff' }}>Download Excel</a>
          <a href={exportHref('csv')} style={BTN}>Download CSV</a>
        </div>
      </div>

      <Controls req={req} boxes={boxes} />
      <MonthlyReportMail
        query={reportQuery(req)}
        presets={(Object.keys(REPORT_PRESETS) as ReportPreset[]).map((k) => ({ key: k, label: REPORT_PRESETS[k].label }))}
        subscribed={subscribed}
      />
      {/* key: a different report is a different conversation. */}
      <ReportAssistant key={reportQuery(req)} query={reportQuery(req)} periodLabel={month.label} />

      {/* ── Summary ── */}
      <SectionTitle aside={<span style={MUTED}>{month.label}</span>}>Summary</SectionTitle>
      {trafficError && (
        <div role="alert" style={{ ...CARD, padding: '12px 16px', borderLeft: '4px solid #b3261e', fontSize: '13.5px', marginBottom: '10px' }}>{trafficError}</div>
      )}
      <Table minWidth="640px" head={<SplitHead scope={scope} first="Metric" />}>
        <SplitRow scope={scope} label="Site visitors" note="Vercel — browsers, signed in or not, each counted once per day and the days added up; always by page address" split={trafficSplit(r.traffic, 'visitors')} />
        <SplitRow scope={scope} label="Page views" note="Vercel — always by page address" split={trafficSplit(r.traffic, 'pageviews')} />
        <SplitRow scope={scope} label="New registrations" note="By the site registered through" split={r.registrations.total} />
        <SplitRow scope={scope} label="Active accounts" note="Signed-in learners with any logged action; Total counts a person once" split={r.activity.activeUsers} />
        <SplitRow scope={scope} label="Resource views" split={r.activity.views} />
        <SplitRow scope={scope} label="Downloads" split={r.activity.downloads} />
        <SplitRow scope={scope} label="Shares" split={r.activity.shares} />
        <SplitRow scope={scope} label="Podcast plays" note="Episodes live in the FGI library; history from Oct 1, 2026" split={r.activity.plays} />
        <SplitRow scope={scope} label="Course completions" note="Completed Moodle courses" split={r.activity.courseCompletions} />
        <SplitRow scope={scope} label="People who completed a course" muted split={r.activity.completers} />
        <SplitRow scope={scope} label="Evaluation responses" split={evSplit('responses')} />
        <SplitRow scope={scope} label="Evaluation respondents" muted split={evSplit('users')} />
      </Table>

      {/* ── Month by month (ranges longer than one month) ── */}
      {r.trend.length > 0 && (
        <>
          <SectionTitle aside={<span style={MUTED}>A partial first or last month holds only the days in the range</span>}>
            Month by month
          </SectionTitle>
          {scope === 'all' ? (
            <>
              <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-secondary)', margin: '0 0 6px' }}>All portals (Total)</h3>
              <TrendTable rows={r.trend} col="total" />
              {SURFACES.map((s) => (
                <details key={s} style={{ marginTop: '8px' }}>
                  <summary style={{ fontSize: '13px', color: 'var(--fgi-blue)', cursor: 'pointer' }}>{SURFACE_LABEL[s]} month by month</summary>
                  <div style={{ marginTop: '8px' }}><TrendTable rows={r.trend} col={s} /></div>
                </details>
              ))}
            </>
          ) : <TrendTable rows={r.trend} col={scope} />}
        </>
      )}

      {/* ── Registrations ── */}
      <SectionTitle aside={<span style={MUTED}>
        {r.registrations.excludedStaff > 0 && `${r.registrations.excludedStaff} staff/admin account${r.registrations.excludedStaff === 1 ? '' : 's'} registered ${period}, excluded`}
      </span>}>
        New registrations · &#34;I am a…&#34;
      </SectionTitle>
      <Table minWidth="640px" head={<SplitHead scope={scope} first="Category — select all that apply, so picks exceed people" />}>
        {r.registrations.byRole.map((x) => <SplitRow scope={scope} key={x.role} label={x.label} split={x.users} />)}
        <SplitRow scope={scope} label="Picked more than one category" muted split={r.registrations.multiRole} />
        <SplitRow scope={scope} label={<strong>New registrations</strong>} split={r.registrations.total} />
      </Table>
      {otherTexts.length > 0 && (
        <details style={{ marginTop: '8px' }}>
          <summary style={{ fontSize: '13px', color: 'var(--fgi-blue)', cursor: 'pointer' }}>
            &#34;Other&#34; answers in their own words ({otherTexts.length})
          </summary>
          <ul style={{ fontSize: '13px', lineHeight: 1.7, color: 'var(--text-secondary)', margin: '8px 0 0', paddingLeft: '20px' }}>
            {otherTexts.map((x, i) => <li key={i}><Portal s={x.surface} /> {x.text}</li>)}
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
      <SectionTitle aside={evalResponses > 0 && (
        <span className="no-print" style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <span style={MUTED}>View</span>
          <Link href={evHref(false)} scroll={false} style={pill(!boxes)} aria-current={!boxes ? 'true' : undefined}>Table</Link>
          <Link href={evHref(true)} scroll={false} style={pill(boxes)} aria-current={boxes ? 'true' : undefined}>Boxes</Link>
        </span>
      )}>
        <span id="evaluations">Evaluations</span>
      </SectionTitle>
      {evalResponses === 0 ? <Empty>No evaluations submitted {period}.</Empty> : (
        <>
          {boxes ? (
            <>
              <p style={{ ...MUTED, margin: '0 0 8px' }}>
                {[
                  [evSplit('responses'), 'responses'], [evSplit('users'), 'people'], [evSplit('items'), 'items'],
                  [evSplit('may_contact'), 'may be contacted'], [evSplit('with_text'), 'wrote comments'],
                ].map(([sp, label]) => `${nf.format((sp as Split)[evCol])} ${label}`).join(' · ')}
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                {RATING_ITEMS.map((i) => {
                  const sp = ratingSplit(i.key);
                  return (
                    <div key={i.key} style={{ ...CARD, padding: '14px 16px' }}>
                      <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--fgi-navy)', lineHeight: 1.1 }}>
                        {ratingFmt(sp[evCol])}
                        <span style={{ fontSize: '12.5px', fontWeight: 400, color: 'var(--text-muted)' }}> / 10</span>
                      </div>
                      <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.45, marginTop: '6px' }}>{i.prompt}</div>
                      {scope === 'all' && (
                        <div style={{ ...MUTED, fontSize: '12px', marginTop: '8px' }}>
                          {cols.map((s) => `${SURFACE_LABEL[s]} ${ratingFmt(sp[s])}`).join(' · ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
          <Table minWidth="640px" head={<SplitHead scope={scope} first="Average rating (0–10)" />}>
            {RATING_ITEMS.map((i) => <SplitRow scope={scope} key={i.key} label={i.prompt} split={ratingSplit(i.key)} fmt={ratingFmt} />)}
            <SplitRow scope={scope} label="Responses" split={evSplit('responses')} />
            <SplitRow scope={scope} label="People who responded" note="Total counts a person once" muted split={evSplit('users')} />
            <SplitRow scope={scope} label="Items evaluated" muted split={evSplit('items')} />
            <SplitRow scope={scope} label="May be contacted" muted split={evSplit('may_contact')} />
            <SplitRow scope={scope} label="Wrote comments" muted split={evSplit('with_text')} />
          </Table>
          )}

          <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-secondary)', margin: '14px 0 6px' }}>By item</h3>
          <Table minWidth="760px" head={<>
            <th style={TH}>{portalHead}</th>
            <th style={TH}>Item</th>
            <th style={TH}>Type</th>
            <th style={{ ...TH, textAlign: 'right' }}>Responses</th>
            {RATING_ITEMS.map((i) => <th key={i.key} style={{ ...TH, textAlign: 'right' }} title={i.prompt}>{RATING_SHORT[i.key]}</th>)}
          </>}>
            {evalItems.map((e) => (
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
          {evalComments.length > 0 && (
            <details style={{ marginTop: '8px' }}>
              <summary style={{ fontSize: '13px', color: 'var(--fgi-blue)', cursor: 'pointer' }}>
                Written comments ({evalComments.length})
              </summary>
              <div style={{ ...CARD, marginTop: '8px', overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
                  <thead><tr>
                    <th style={TH}>Submitted</th><th style={TH}>{portalHead}</th><th style={TH}>Item</th>
                    <th style={TH}>Liked</th><th style={TH}>Did not like</th><th style={TH}>Suggestions</th>
                  </tr></thead>
                  <tbody>
                    {evalComments.map((c, i) => (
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
      <SectionTitle aside={<span style={MUTED}>Signed-in learners · top 15 per portal{byHome ? ' · by what each portal\u2019s registrants used' : ''}</span>}>Most-used resources</SectionTitle>
      {cols.map((s) => (
        <div key={s} style={{ marginBottom: '14px' }}>
          <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-secondary)', margin: '0 0 6px' }}>
            {SURFACE_LABEL[s]}
            <span style={{ fontWeight: 400 }}>
              {' '}— {nf.format(r.activity.views[s])} views · {nf.format(r.activity.downloads[s])} downloads · {nf.format(r.activity.shares[s])} shares · {nf.format(r.activity.courseCompletions[s])} course completions
            </span>
          </h3>
          {r.activity.topResources[s].length === 0 ? <Empty>No signed-in learner activity {byHome ? 'by' : 'on'} {SURFACE_LABEL[s]}{byHome ? ' registrants' : ''} {period}.</Empty> : (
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

      {/* ── Portal members using the FGI library ── */}
      {showCross && (
        <>
          <SectionTitle aside={<span style={MUTED}>CARR and SCARR registrants, on the FGI side</span>}>
            Portal members using the FGI library
          </SectionTitle>
          {cross.summary.every((x) => x.people === 0) ? (
            <Empty>No CARR or SCARR registrant used the FGI library {period}.</Empty>
          ) : (
            <>
              <Table minWidth="720px" head={<>
                <th style={TH}>Home portal</th>
                {['People', 'Views', 'Downloads', 'Shares', 'Podcast plays', 'Course completions', 'Evaluations'].map((h) => (
                  <th key={h} style={{ ...TH, textAlign: 'right' }}>{h}</th>
                ))}
              </>}>
                {cross.summary.map((x) => (
                  <tr key={x.home}>
                    <td style={TD}>{SURFACE_LABEL[x.home]}</td>
                    <td style={{ ...NUM, fontWeight: 700 }}>{nf.format(x.people)}</td>
                    <td style={NUM}>{nf.format(x.views)}</td>
                    <td style={NUM}>{nf.format(x.downloads)}</td>
                    <td style={NUM}>{nf.format(x.shares)}</td>
                    <td style={NUM}>{nf.format(x.plays)}</td>
                    <td style={NUM}>{nf.format(x.completions)}</td>
                    <td style={NUM}>{nf.format(x.evaluations)}</td>
                  </tr>
                ))}
              </Table>
              <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '12px' }}>
                <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                  <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-secondary)', margin: '0 0 6px' }}>
                    Who they are — &#34;I am a…&#34; (select all that apply)
                  </h3>
                  <Table head={<>
                    <th style={TH}>Category</th>
                    <th style={{ ...TH, textAlign: 'right' }}>{SURFACE_LABEL.colorado}</th>
                    <th style={{ ...TH, textAlign: 'right' }}>{SURFACE_LABEL.scarr}</th>
                  </>}>
                    {cross.byRole.map((b) => (
                      <tr key={b.role}>
                        <td style={TD}>{b.label}</td>
                        <td style={NUM}>{nf.format(b.colorado)}</td>
                        <td style={NUM}>{nf.format(b.scarr)}</td>
                      </tr>
                    ))}
                  </Table>
                </div>
                <div style={{ flex: '2 1 440px', minWidth: 0 }}>
                  <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-secondary)', margin: '0 0 6px' }}>
                    What they opened in the FGI library — top 15 per portal
                  </h3>
                  <Table minWidth="520px" head={<>
                    <th style={TH}>Home portal</th>
                    <th style={TH}>Resource</th>
                    <th style={TH}>Type</th>
                    <th style={{ ...TH, textAlign: 'right' }}>Unique viewers</th>
                    <th style={{ ...TH, textAlign: 'right' }}>Views</th>
                    <th style={{ ...TH, textAlign: 'right' }}>Downloads</th>
                  </>}>
                    {cross.top.map((x) => (
                      <tr key={`${x.home}-${x.id}`}>
                        <td style={TD}><Portal s={x.home} /></td>
                        <td style={TD}>
                          <Link href={`/admin/activity/resource/${x.id}`} style={{ color: 'var(--fgi-blue)' }}>{x.title}</Link>
                          {x.course_code && <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}> · {x.course_code}</span>}
                        </td>
                        <td style={{ ...TD, whiteSpace: 'nowrap' }}>{typeLabel(x.type)}</td>
                        <td style={{ ...NUM, fontWeight: 700 }}>{nf.format(x.viewers)}</td>
                        <td style={NUM}>{nf.format(x.views)}</td>
                        <td style={NUM}>{nf.format(x.downloads)}</td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </div>
            </>
          )}
        </>
      )}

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
          {reportDefinitions(r.by).map((d) => (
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
