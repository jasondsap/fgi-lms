// =============================================================================
// Monthly report as flat tables (10-1-26; FGI / CARR / SCARR split 10-2-26) —
// one sheet per section for Excel, the same sections stacked for CSV.
// SERVER-ONLY (shares the exceljs writers in portal-admin-export).
// =============================================================================
import { RATING_ITEMS } from '@/lib/evaluation-items';
import {
  REPORT_DEFINITIONS, SURFACES, SURFACE_LABEL, trafficSplit,
  type MonthlyReport, type Split,
} from '@/lib/monthly-report';
import { tableToCsv, type Cell, type ReportTable } from '@/lib/portal-admin-export';
import { RESOURCE_TYPE_LABELS, type ResourceType } from '@/types';

const typeLabel = (t: string | null) => (t ? RESOURCE_TYPE_LABELS[t as ResourceType] ?? t : '');
const orBlank = (v: number | null | undefined): Cell => (v === null || v === undefined ? '' : v);

/** The four number columns every split table shares. */
const SPLIT_HEAD = [...SURFACES.map((s) => SURFACE_LABEL[s]), 'Total'];
const splitCells = (s: Split | null): Cell[] =>
  s ? [s.fgi, s.colorado, s.scarr, s.total] : ['', '', '', ''];

export function monthlyReportTables(r: MonthlyReport): ReportTable[] {
  const t = r.traffic && !('error' in r.traffic) ? r.traffic : null;
  const ev = r.evaluations.summary;
  const evSplit = (k: 'responses' | 'users' | 'items' | 'may_contact' | 'with_text'): Split =>
    ({ fgi: ev.fgi[k], colorado: ev.colorado[k], scarr: ev.scarr[k], total: ev.total[k] });

  const summary: ReportTable = {
    sheet: 'Summary',
    header: ['Metric', ...SPLIT_HEAD, 'Notes'],
    rows: [
      ['Report month', r.month.label, '', '', '', 'Calendar month, UTC'],
      ['Generated', new Date(r.generatedAt), '', '', '', ''],
      ['Site visitors (Vercel)', ...splitCells(trafficSplit(r.traffic, 'visitors')), t ? 'Browsers, not accounts; each counted once for the month' : 'Vercel analytics unavailable'],
      ['Page views (Vercel)', ...splitCells(trafficSplit(r.traffic, 'pageviews')), 'Portal columns by page address'],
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
      ...RATING_ITEMS.map((i) => [
        `Avg: ${i.prompt}`, orBlank(ev.fgi[i.key]), orBlank(ev.colorado[i.key]), orBlank(ev.scarr[i.key]), orBlank(ev.total[i.key]), '0-10 scale',
      ] as Cell[]),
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
    rows: r.registrations.otherTexts.map((x) => [SURFACE_LABEL[x.surface], x.text]),
  };

  const podcast: ReportTable = {
    sheet: 'Podcast',
    header: ['Item', 'Unique listeners (pressed play)', 'Plays', 'Unique viewers (opened page)', 'Page opens'],
    rows: r.podcast.map((p) => [p.title, p.players, p.plays, p.openers, p.opens]),
  };

  const evalItems: ReportTable = {
    sheet: 'Evaluations by item',
    header: ['Portal', 'Item', 'ID', 'Type', 'Responses', ...RATING_ITEMS.map((i) => `${i.prompt} (avg 0-10)`)],
    rows: r.evaluations.byItem.map((e) => [
      SURFACE_LABEL[e.surface], e.title, e.course_code ?? '', typeLabel(e.type), e.responses,
      ...RATING_ITEMS.map((i) => e[i.key]),
    ]),
  };

  const comments: ReportTable = {
    sheet: 'Evaluation comments',
    header: ['Submitted', 'Portal', 'Item', 'What did you LIKE?', 'What did you NOT LIKE?', 'Other topics or suggestions'],
    rows: r.evaluations.comments.map((c) => [
      new Date(c.created_at), SURFACE_LABEL[c.surface], c.title, c.liked ?? '', c.disliked ?? '', c.future_topics ?? '',
    ]),
  };

  const top: ReportTable = {
    sheet: 'Top resources',
    header: ['Portal', 'Item', 'ID', 'Type', 'Unique viewers', 'Views', 'Downloads', 'Shares', 'Course completions'],
    rows: SURFACES.flatMap((s) => r.activity.topResources[s].map((x) => [
      SURFACE_LABEL[s], x.title, x.course_code ?? '', typeLabel(x.type), x.viewers, x.views, x.downloads, x.shares, x.completions,
    ] as Cell[])),
  };

  const definitions: ReportTable = {
    sheet: 'Definitions',
    header: ['Term', 'How it is counted'],
    rows: REPORT_DEFINITIONS.map((d) => [d.term, d.definition]),
  };

  const tables = [summary, roles, other, podcast, evalItems, comments, top];
  if (t) {
    const dim = (sheet: string, label: string, rows: typeof t.devices): ReportTable => ({
      sheet, header: [label, 'Page views', 'Visitors'], rows: rows.map((d) => [d.key, d.pageviews, d.visitors]),
    });
    tables.push(dim('Devices', 'Device', t.devices), dim('Top pages', 'Path', t.topPages), dim('Countries', 'Country', t.countries));
  }
  tables.push(definitions);
  return tables;
}

/** All sections in one CSV, each under its sheet name, blank line between. */
export function monthlyReportCsv(tables: ReportTable[]): string {
  return tables.map((t) => `${t.sheet}\r\n${tableToCsv(t)}`).join('\r\n');
}
