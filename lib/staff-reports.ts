// =============================================================================
// Staff reports (Jennifer, Monday "Role/staff permissions", 11-29-26).
// SERVER-ONLY.
//
// Jennifer's list: Erica — webinar report; Tony — podcast report; Richard —
// newsletters & success stories; Robin — evaluations for publications and
// papers. Each is a staff member who should see usage for the content they
// own and nothing else. An FGI admin grants a staff account a set of resource
// types (staff_report_access); that person then gets "My Reports" (/reports).
//
// What a staff report never contains: any learner's name, email or
// organization, and the evaluation "may we contact you" answer or contact
// email. It is counts, ratings and anonymous written comments only. (The
// "people who said yes to contact" list Jennifer raised is deliberately not
// here — she is discussing it with Amy first.)
//
// Like the monthly report, every figure counts learners only: FGI staff and
// admin accounts are left out.
//
// The type list is always the grant read from the database for the signed-in
// person, bound as a parameter — never a value taken from the request.
// =============================================================================
import { sql } from '@/lib/db';
import type { MonthWindow } from '@/lib/monthly-report';
import type { ReportTable } from '@/lib/portal-admin-export';
import { RATING_ITEMS } from '@/lib/evaluation-items';
import { RESOURCE_TYPE_LABELS, type ResourceType } from '@/types';

export interface ReportAccess { types: string[]; evaluations: boolean }

const cleanTypes = (types: unknown): string[] =>
  [...new Set((Array.isArray(types) ? types : []).filter((t): t is string => typeof t === 'string' && t in RESOURCE_TYPE_LABELS))];

/** The signed-in person's grant, or null. Only staff and admin accounts can hold one. */
export async function getReportAccess(userId: string | null): Promise<ReportAccess | null> {
  if (!userId) return null;
  const rows = await sql`
    SELECT a.types, a.evaluations
    FROM staff_report_access a JOIN users u ON u.id = a.user_id
    WHERE a.user_id = ${userId} AND u.role IN ('staff', 'admin')
  `;
  if (!rows[0]) return null;
  const types = cleanTypes(rows[0].types);
  return types.length ? { types, evaluations: Boolean(rows[0].evaluations) } : null;
}

export interface StaffAccessRow {
  id: string; email: string; name: string; types: string[]; evaluations: boolean;
}

/** Every FGI staff account with its grant (empty when none) — the admin page's list. */
export async function listStaffAccess(): Promise<StaffAccessRow[]> {
  const rows = await sql`
    SELECT u.id, u.email,
           trim(coalesce(u.given_name, '') || ' ' || coalesce(u.family_name, '')) AS name,
           coalesce(a.types, '{}') AS types, coalesce(a.evaluations, FALSE) AS evaluations
    FROM users u LEFT JOIN staff_report_access a ON a.user_id = u.id
    WHERE u.role = 'staff'
    ORDER BY lower(coalesce(u.family_name, '')), lower(coalesce(u.given_name, '')), u.email
  `;
  return rows.map((r) => ({
    id: r.id as string, email: r.email as string, name: (r.name as string) || (r.email as string),
    types: cleanTypes(r.types), evaluations: Boolean(r.evaluations),
  }));
}

/** Set (or, with no types, remove) a staff member's grant. Returns false if the account is not FGI staff. */
export async function setReportAccess(input: {
  userId: string; types: string[]; evaluations: boolean; grantedBy: string;
}): Promise<boolean> {
  const types = cleanTypes(input.types);
  const staff = await sql`SELECT 1 FROM users WHERE id = ${input.userId} AND role = 'staff'`;
  if (!staff[0]) return false;
  if (types.length === 0) {
    await sql`DELETE FROM staff_report_access WHERE user_id = ${input.userId}`;
    return true;
  }
  await sql`
    INSERT INTO staff_report_access (user_id, types, evaluations, granted_by)
    VALUES (${input.userId}, ${types}, ${input.evaluations}, ${input.grantedBy})
    ON CONFLICT (user_id) DO UPDATE
      SET types = EXCLUDED.types, evaluations = EXCLUDED.evaluations,
          granted_by = EXCLUDED.granted_by, updated_at = now()
  `;
  return true;
}

// ---- The report -------------------------------------------------------------

/** Learner accounts only — fixed fragment, same rule as lib/monthly-report.ts. */
const LEARNERS = "(SELECT id FROM users WHERE role IN ('learner', 'tenant_admin'))";

export interface StaffItemRow {
  id: string; slug: string; title: string; type: string; course_code: string | null;
  published_on: string | null;
  viewers: number; views: number; downloads: number; shares: number; plays: number;
  completions: number; eval_responses: number; eval_overall: number | null;
}

export interface StaffEvalItem extends Record<(typeof RATING_ITEMS)[number]['key'], number | null> {
  title: string; course_code: string | null; type: string; responses: number;
}

export interface StaffEvalComment {
  created_at: string; title: string; liked: string | null; disliked: string | null; future_topics: string | null;
}

export interface StaffReport {
  window: MonthWindow;
  access: ReportAccess;
  totals: {
    items: number; people: number; views: number; downloads: number; shares: number; plays: number;
    completions: number; evaluations: number;
  };
  items: StaffItemRow[];
  /** null unless the grant includes evaluations. */
  evaluations: { byItem: StaffEvalItem[]; comments: StaffEvalComment[] } | null;
}

const n = (v: unknown) => Number(v ?? 0);
const r1 = (v: unknown): number | null => (v === null || v === undefined ? null : Math.round(Number(v) * 10) / 10);

export async function getStaffReport(access: ReportAccess, w: MonthWindow): Promise<StaffReport> {
  const args = [access.types, w.since, w.until];
  const [items, people] = await Promise.all([
    sql(
      `SELECT r.id, r.slug, r.title, r.type::text AS type, r.course_code,
              COALESCE(r.event_date, r.published_at) AS published_on,
              COALESCE(ev.viewers, 0)::int AS viewers, COALESCE(ev.views, 0)::int AS views,
              COALESCE(ev.downloads, 0)::int AS downloads, COALESCE(ev.shares, 0)::int AS shares,
              COALESCE(ev.plays, 0)::int AS plays, COALESCE(cp.completions, 0)::int AS completions,
              COALESCE(el.responses, 0)::int AS eval_responses, el.overall AS eval_overall
       FROM resources r
       LEFT JOIN (
         SELECT e.resource_id,
                COUNT(DISTINCT e.user_id) FILTER (WHERE e.event = 'view') AS viewers,
                COUNT(*) FILTER (WHERE e.event = 'view')     AS views,
                COUNT(*) FILTER (WHERE e.event = 'download') AS downloads,
                COUNT(*) FILTER (WHERE e.event = 'share')    AS shares,
                COUNT(*) FILTER (WHERE e.event = 'play')     AS plays
         FROM user_resource_events e
         WHERE e.created_at >= $2 AND e.created_at < $3 AND e.user_id IN ${LEARNERS}
         GROUP BY e.resource_id
       ) ev ON ev.resource_id = r.id
       LEFT JOIN (
         SELECT p.resource_id, COUNT(*) AS completions
         FROM user_course_progress p
         WHERE p.completed_at >= $2 AND p.completed_at < $3 AND p.user_id IN ${LEARNERS}
         GROUP BY p.resource_id
       ) cp ON cp.resource_id = r.id
       LEFT JOIN (
         SELECT x.resource_id, COUNT(*) AS responses, AVG(x.overall_impression) AS overall
         FROM evaluation_responses x
         WHERE x.created_at >= $2 AND x.created_at < $3 AND x.user_id IN ${LEARNERS}
         GROUP BY x.resource_id
       ) el ON el.resource_id = r.id
       WHERE r.published = TRUE AND r.type::text = ANY($1::text[])
       ORDER BY COALESCE(ev.views, 0) DESC, COALESCE(ev.plays, 0) DESC, r.title`, args),
    sql(
      `SELECT COUNT(DISTINCT e.user_id)::int AS people
       FROM user_resource_events e JOIN resources r ON r.id = e.resource_id
       WHERE e.created_at >= $2 AND e.created_at < $3 AND e.user_id IN ${LEARNERS}
         AND r.published = TRUE AND r.type::text = ANY($1::text[])`, args),
  ]);
  const rows = (items as Array<Record<string, unknown>>).map((r) => ({
    ...(r as unknown as StaffItemRow),
    published_on: r.published_on ? new Date(r.published_on as string).toISOString() : null,
    eval_overall: r1(r.eval_overall),
  }));
  const sum = (k: keyof StaffItemRow) => rows.reduce((t, r) => t + n(r[k]), 0);

  let evaluations: StaffReport['evaluations'] = null;
  if (access.evaluations) {
    const [byItem, comments] = await Promise.all([
      sql(
        `SELECT r.title, r.course_code, r.type::text AS type, COUNT(*)::int AS responses,
                AVG(x.made_sense) AS made_sense, AVG(x.can_apply) AS can_apply,
                AVG(x.presented_well) AS presented_well, AVG(x.overall_impression) AS overall_impression,
                AVG(x.would_recommend) AS would_recommend
         FROM evaluation_responses x JOIN resources r ON r.id = x.resource_id
         WHERE x.created_at >= $2 AND x.created_at < $3 AND x.user_id IN ${LEARNERS}
           AND r.type::text = ANY($1::text[])
         GROUP BY r.id, r.title, r.course_code, r.type
         ORDER BY responses DESC, r.title`, args),
      // Text only — no user, no contact answer, no contact email.
      sql(
        `SELECT x.created_at, r.title, x.liked, x.disliked, x.future_topics
         FROM evaluation_responses x JOIN resources r ON r.id = x.resource_id
         WHERE x.created_at >= $2 AND x.created_at < $3 AND x.user_id IN ${LEARNERS}
           AND r.type::text = ANY($1::text[])
           AND (x.liked IS NOT NULL OR x.disliked IS NOT NULL OR x.future_topics IS NOT NULL)
         ORDER BY x.created_at DESC
         LIMIT 2000`, args),
    ]);
    evaluations = {
      byItem: (byItem as Array<Record<string, unknown>>).map((e) => ({
        title: e.title as string, course_code: (e.course_code as string) ?? null, type: e.type as string,
        responses: n(e.responses),
        made_sense: r1(e.made_sense), can_apply: r1(e.can_apply), presented_well: r1(e.presented_well),
        overall_impression: r1(e.overall_impression), would_recommend: r1(e.would_recommend),
      })),
      comments: (comments as Array<Record<string, unknown>>).map((c) => ({
        created_at: new Date(c.created_at as string).toISOString(), title: c.title as string,
        liked: (c.liked as string) ?? null, disliked: (c.disliked as string) ?? null,
        future_topics: (c.future_topics as string) ?? null,
      })),
    };
  }

  return {
    window: w, access,
    totals: {
      items: rows.length, people: n((people[0] as { people: number }).people),
      views: sum('views'), downloads: sum('downloads'), shares: sum('shares'), plays: sum('plays'),
      completions: sum('completions'), evaluations: sum('eval_responses'),
    },
    items: rows,
    evaluations,
  };
}

export const typeLabel = (t: string) => RESOURCE_TYPE_LABELS[t as ResourceType] ?? t;

/** The report as sheets for Excel / CSV. */
export function staffReportTables(r: StaffReport): ReportTable[] {
  const tables: ReportTable[] = [
    {
      sheet: 'Summary',
      header: ['Metric', 'Value'],
      rows: [
        ['Period', r.window.label],
        ['Content', r.access.types.map(typeLabel).join(', ')],
        ['Items', r.totals.items],
        ['People who opened any of them', r.totals.people],
        ['Views', r.totals.views], ['Downloads', r.totals.downloads], ['Shares', r.totals.shares],
        ['Plays', r.totals.plays], ['Course completions', r.totals.completions],
        ['Evaluation responses', r.totals.evaluations],
        ['Note', 'Signed-in learners only; FGI staff and admin accounts are excluded.'],
      ],
    },
    {
      sheet: 'By item',
      header: ['Item', 'ID', 'Type', 'Date', 'Unique viewers', 'Views', 'Downloads', 'Shares', 'Plays',
        'Course completions', 'Evaluation responses', 'Overall rating (avg 0-10)'],
      rows: r.items.map((i) => [
        i.title, i.course_code ?? '', typeLabel(i.type), i.published_on ? new Date(i.published_on) : null,
        i.viewers, i.views, i.downloads, i.shares, i.plays, i.completions, i.eval_responses, i.eval_overall,
      ]),
    },
  ];
  if (r.evaluations) {
    tables.push({
      sheet: 'Evaluations by item',
      header: ['Item', 'ID', 'Type', 'Responses', ...RATING_ITEMS.map((i) => `${i.prompt} (avg 0-10)`)],
      rows: r.evaluations.byItem.map((e) => [
        e.title, e.course_code ?? '', typeLabel(e.type), e.responses, ...RATING_ITEMS.map((i) => e[i.key]),
      ]),
    }, {
      sheet: 'Evaluation comments',
      header: ['Submitted', 'Item', 'What did you LIKE?', 'What did you NOT LIKE?', 'Other topics or suggestions'],
      rows: r.evaluations.comments.map((c) => [
        new Date(c.created_at), c.title, c.liked ?? '', c.disliked ?? '', c.future_topics ?? '',
      ]),
    });
  }
  return tables;
}
