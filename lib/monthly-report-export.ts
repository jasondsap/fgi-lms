// =============================================================================
// Monthly report as flat tables (10-1-26; FGI / CARR / SCARR split 10-2-26;
// date ranges, by-registrant counting, portal scope, month-by-month and the
// cross-portal sheets 11-29-26) — one sheet per section for Excel, the same
// sections stacked for CSV. SERVER-ONLY (shares the exceljs writers in
// portal-admin-export).
// =============================================================================
import { RATING_ITEMS } from '@/lib/evaluation-items';
import {
  SURFACE_LABEL, reportDefinitions, scopeSurfaces, trafficSplit,
  type MonthlyReport, type ReportScope, type Split,
} from '@/lib/monthly-report';
import { tableToCsv, type Cell, type ReportTable } from '@/lib/portal-admin-export';
import { RESOURCE_TYPE_LABELS, type ResourceType } from '@/types';

const typeLabel = (t: string | null) => (t ? RESOURCE_TYPE_LABELS[t as ResourceType] ?? t : '');

export function monthlyReportTables(r: MonthlyReport, scope: ReportScope = 'all'): ReportTable[] {
  const cols = scopeSurfaces(scope);
  const showTotal = scope === 'all';
  /** The number columns every split table shares — one portal, or all three and a Total. */
  const SPLIT_HEAD = [...cols.map((s) => SURFACE_LABEL[s]), ...(showTotal ? ['Total'] : [])];
  const blanks = SPLIT_HEAD.map(() => '' as Cell);
  const splitCells = (s: Split | null): Cell[] =>
    (s ? [...cols.map((c) => s[c] as Cell), ...(showTotal ? [s.total as Cell] : [])] : blanks);
  const inScope = <T extends { surface: (typeof cols)[number] }>(rows: T[]) => rows.filter((x) => cols.includes(x.surface));

  const t = r.traffic && !('error' in r.traffic) ? r.traffic : null;
  const ev = r.evaluations.summary;
  const evSplit = (k: 'responses' | 'users' | 'items' | 'may_contact' | 'with_text'): Split =>
    ({ fgi: ev.fgi[k], colorado: ev.colorado[k], scarr: ev.scarr[k], total: ev.total[k] });
  const ratingCells = (k: (typeof RATING_ITEMS)[number]['key']): Cell[] => [
    ...cols.map((c) => (ev[c][k] ?? '') as Cell), ...(showTotal ? [(ev.total[k] ?? '') as Cell] : []),
  ];
  const meta = (label: string, value: Cell, note = ''): Cell[] => [label, value, ...blanks.slice(1), note];
  const byHome = r.by === 'home';

  const summary: ReportTable = {
    sheet: 'Summary',
    header: ['Metric', ...SPLIT_HEAD, 'Notes'],
    rows: [
      meta(r.month.range ? 'Report period' : 'Report month', r.month.label, r.month.range ? 'Both days included, UTC' : 'Calendar month, UTC'),
      meta('Portal columns counted by', byHome ? 'Registrant (home portal)' : 'Where it happened',
        byHome ? 'Everything a person does counts under the site they registered through' : 'Activity counts under the portal it happened on'),
      meta('Generated', new Date(r.generatedAt)),
      ['Site visitors (Vercel)', ...splitCells(trafficSplit(r.traffic, 'visitors')), t ? 'Browsers, not accounts; each counted once per day and the days added up. Always by page address' : 'Vercel analytics unavailable'],
      ['Page views (Vercel)', ...splitCells(trafficSplit(r.traffic, 'pageviews')), 'Always by page address'],
      ['New registrations', ...splitCells(r.registrations.total), `By site registered through. Staff/admin accounts excluded: ${r.registrations.excludedStaff}`],
      ['Active accounts', ...splitCells(r.activity.activeUsers), 'Learners with any logged action; Total counts a person once'],
      ['Resource views', ...splitCells(r.activity.views), 'History from Aug 29, 2026'],
      ['Downloads', ...splitCells(r.activity.downloads), 'History from Sep 17, 2026'],
      ['Shares', ...splitCells(r.activity.shares), 'History from Sep 17, 2026'],
      ['Podcast plays', ...splitCells(r.activity.plays), 'History from Oct 1, 2026; episodes are FGI library items'],
      ['Course completions', ...splitCells(r.activity.courseCompletions), 'Completed Moodle courses'],
      ['People who completed a course', ...splitCells(r.activity.completers), 'Total counts a person once'],
      ['Evaluation responses', ...splitCells(evSplit('responses')), ''],
      ['Evaluation respondents', ...splitCells(evSplit('users')), 'Total counts a person once'],
      ['Items evaluated', ...splitCells(evSplit('items')), ''],
      ...RATING_ITEMS.map((i) => [`Avg: ${i.prompt}`, ...ratingCells(i.key), '0-10 scale'] as Cell[]),
      ['Evaluations: may contact', ...splitCells(evSplit('may_contact')), ''],
      ['Evaluations: with written comments', ...splitCells(evSplit('with_text')), ''],
    ],
  };

  const roles: ReportTable = {
    sheet: 'I am a',
    header: ['I am a…', ...SPLIT_HEAD],
    rows: [
      ...r.registrations.byRole.map((x) => [x.label, ...splitCells(x.users)] as Cell[]),
      ['(picked more than one)', ...splitCells(r.registrations.multiRole)],
      ['New registrations', ...splitCells(r.registrations.total)],
    ],
  };

  const other: ReportTable = {
    sheet: 'Other (free text)',
    header: ['Registered through', '"Other" answer'],
    rows: inScope(r.registrations.otherTexts).map((x) => [SURFACE_LABEL[x.surface], x.text]),
  };

  const podcast: ReportTable = {
    sheet: 'Podcast',
    header: ['Item', 'Unique listeners (pressed play)', 'Plays', 'Unique viewers (opened page)', 'Page opens'],
    rows: r.podcast.map((p) => [p.title, p.players, p.plays, p.openers, p.opens]),
  };

  const portalHead = byHome ? 'Home portal' : 'Portal';
  const evalItems: ReportTable = {
    sheet: 'Evaluations by item',
    header: [portalHead, 'Item', 'ID', 'Type', 'Responses', ...RATING_ITEMS.map((i) => `${i.prompt} (avg 0-10)`)],
    rows: inScope(r.evaluations.byItem).map((e) => [
      SURFACE_LABEL[e.surface], e.title, e.course_code ?? '', typeLabel(e.type), e.responses,
      ...RATING_ITEMS.map((i) => e[i.key]),
    ]),
  };

  const comments: ReportTable = {
    sheet: 'Evaluation comments',
    header: ['Submitted', portalHead, 'Item', 'What did you LIKE?', 'What did you NOT LIKE?', 'Other topics or suggestions'],
    rows: inScope(r.evaluations.comments).map((c) => [
      new Date(c.created_at), SURFACE_LABEL[c.surface], c.title, c.liked ?? '', c.disliked ?? '', c.future_topics ?? '',
    ]),
  };

  const top: ReportTable = {
    sheet: 'Top resources',
    header: [portalHead, 'Item', 'ID', 'Type', 'Unique viewers', 'Views', 'Downloads', 'Shares', 'Course completions'],
    rows: cols.flatMap((s) => r.activity.topResources[s].map((x) => [
      SURFACE_LABEL[s], x.title, x.course_code ?? '', typeLabel(x.type), x.viewers, x.views, x.downloads, x.shares, x.completions,
    ] as Cell[])),
  };

  const tables = [summary, roles, other, podcast, evalItems, comments, top];

  // Month by month — one block of rows per column shown.
  if (r.trend.length > 0) {
    const keys: Array<'fgi' | 'colorado' | 'scarr' | 'total'> = [...cols, ...(showTotal ? ['total' as const] : [])];
    tables.splice(1, 0, {
      sheet: 'Month by month',
      header: ['Portal', 'Month', 'New registrations', 'Active accounts', 'Resource views', 'Downloads', 'Shares', 'Podcast plays', 'Course completions', 'Evaluation responses'],
      rows: keys.flatMap((k) => r.trend.map((m) => [
        k === 'total' ? 'Total' : SURFACE_LABEL[k], m.label,
        m.registrations[k], m.activeUsers[k], m.views[k], m.downloads[k], m.shares[k], m.plays[k],
        m.courseCompletions[k], m.evaluations[k],
      ] as Cell[])),
    });
  }

  // Portal members on the FGI side — relevant to the whole-platform and FGI views.
  if (scope === 'all' || scope === 'fgi') {
    const x = r.crossPortal;
    tables.push({
      sheet: 'Portal members in FGI library',
      header: ['Home portal', 'People', 'Resource views', 'Downloads', 'Shares', 'Podcast plays', 'Course completions', 'Evaluations'],
      rows: x.summary.map((s) => [SURFACE_LABEL[s.home], s.people, s.views, s.downloads, s.shares, s.plays, s.completions, s.evaluations]),
    }, {
      sheet: 'Portal members - I am a',
      header: ['I am a…', SURFACE_LABEL.colorado, SURFACE_LABEL.scarr],
      rows: x.byRole.map((b) => [b.label, b.colorado, b.scarr]),
    }, {
      sheet: 'Portal members - resources',
      header: ['Home portal', 'Item', 'ID', 'Type', 'Unique viewers', 'Views', 'Downloads'],
      rows: x.top.map((i) => [SURFACE_LABEL[i.home], i.title, i.course_code ?? '', typeLabel(i.type), i.viewers, i.views, i.downloads]),
    });
  }

  if (t) {
    const dim = (sheet: string, label: string, rows: typeof t.devices): ReportTable => ({
      sheet, header: [label, 'Page views', 'Visitors'], rows: rows.map((d) => [d.key, d.pageviews, d.visitors]),
    });
    tables.push(dim('Devices', 'Device', t.devices), dim('Top pages', 'Path', t.topPages), dim('Countries', 'Country', t.countries));
  }
  tables.push({
    sheet: 'Definitions',
    header: ['Term', 'How it is counted'],
    rows: reportDefinitions(r.by).map((d) => [d.term, d.definition]),
  });
  return tables;
}

/** All sections in one CSV, each under its sheet name, blank line between. */
export function monthlyReportCsv(tables: ReportTable[]): string {
  return tables.map((t) => `${t.sheet}\r\n${tableToCsv(t)}`).join('\r\n');
}

/** File name stem for a report: fgi-monthly-report-2026-10[-fgi][-by-registrant]. */
export function monthlyReportFileBase(r: MonthlyReport, scope: ReportScope): string {
  return `fgi-monthly-report-${r.month.key}${scope === 'all' ? '' : `-${SURFACE_LABEL[scope].toLowerCase()}`}${r.by === 'home' ? '-by-registrant' : ''}`;
}
