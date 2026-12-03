// =============================================================================
// Monthly report (Jennifer, 10-1-26; rebuilt 10-2-26). SERVER-ONLY.
// =============================================================================
// Jennifer files a monthly report on the Learning Resource Center. Her 10-2
// feedback on the first cut: she needs every number separated by FGI, SCARR
// and CARR, and the first cut's figures disagreed with the other admin pages.
// Definitions she settled with Jason (10-2-26):
//   • A portal column means activity ON that portal (the surface the event was
//     logged from), not the person's home portal. Registrations are the one
//     exception — they are credited to the site the person registered through.
//   • FGI staff and admin accounts are excluded from EVERY number here.
//   • "Completions" are completed Moodle courses (user_course_progress), never
//     the per-video 'complete' events the certification mirror writes.
//   • Vercel traffic stays in, split by path prefix. Visitors are daily
//     uniques added up — Vercel's visitor id resets each day, so visits/count
//     for a range equals the sum of the days (12-3-26 probe; the first cut
//     assumed a true monthly unique count).
// Every query is bounded by [since, until) in UTC. Data origins (the page
// repeats them): view history starts 8-29-26, share/download 9-17-26,
// podcast 'play' 10-1-26; registrations, evaluations and course completions
// are complete from launch.
// =============================================================================
import { sql } from './db';
import {
  getRangeTotals, getTopBy, vercelAnalyticsEnabled, type DimRow,
} from './vercel-analytics';
import { USER_ROLE_LABELS, type UserRole } from '@/types';

// -----------------------------------------------------------------------------
// Surfaces
// -----------------------------------------------------------------------------

/** Column order everywhere: FGI, CARR, SCARR, then Total. */
export const SURFACES = ['fgi', 'colorado', 'scarr'] as const;
export type Surface = (typeof SURFACES)[number];

/** Jennifer's names: the Colorado tenant is "CARR" in her report. */
export const SURFACE_LABEL: Record<Surface, string> = { fgi: 'FGI', colorado: 'CARR', scarr: 'SCARR' };

/** One number per surface plus the total. See REPORT_DEFINITIONS for when Total ≠ sum. */
export interface Split { fgi: number; colorado: number; scarr: number; total: number }

export const zeroSplit = (): Split => ({ fgi: 0, colorado: 0, scarr: 0, total: 0 });

const isSurface = (s: unknown): s is Surface => (SURFACES as readonly string[]).includes(String(s));

/**
 * Fold `{surface, n}` rows into a Split. An unknown surface value (none exist
 * today — the column is constrained) lands in FGI so nothing is dropped.
 * `total` is the sum unless the caller supplies a de-duplicated one.
 */
function toSplit(rows: Array<{ surface: string | null; n: number }>, total?: number): Split {
  const s = zeroSplit();
  for (const r of rows) {
    const key: Surface = isSurface(r.surface) ? r.surface : 'fgi';
    s[key] += Number(r.n ?? 0);
  }
  s.total = total ?? s.fgi + s.colorado + s.scarr;
  return s;
}

// -----------------------------------------------------------------------------
// Month window
// -----------------------------------------------------------------------------

export interface MonthWindow {
  /** 'YYYY-MM' */
  key: string;
  /** 'September 2026' */
  label: string;
  /** First day, 'YYYY-MM-DD' (inclusive). */
  since: string;
  /** First day of the next month, 'YYYY-MM-DD' (exclusive) — for SQL. */
  until: string;
  /** Last day of the month, 'YYYY-MM-DD' (inclusive) — for Vercel, whose `until` includes the whole day named. */
  lastDay: string;
  /** Same as `key` when already at the earliest month. */
  prev: string;
  /** null when this is the current month. */
  next: string | null;
  isCurrent: boolean;
  /** Set for a custom date range (11-29-26): first and last day, both inclusive. */
  range?: { from: string; to: string };
}

/** Earliest month that can hold anything — first registrations landed July 2026. */
const FIRST_MONTH = '2026-07';

const pad = (n: number) => String(n).padStart(2, '0');
const monthKey = (y: number, m: number) => `${y}-${pad(m)}`;

function shift(y: number, m: number, by: number): [number, number] {
  const idx = y * 12 + (m - 1) + by;
  return [Math.floor(idx / 12), (idx % 12) + 1];
}

/**
 * Parse a 'YYYY-MM' query value. Default is the previous calendar month — the
 * one the report is about — unless a month is named. Clamped to
 * [FIRST_MONTH, this month] so a typo can't build an empty or future report.
 */
export function parseMonth(raw: string | undefined, now = new Date()): MonthWindow {
  const curY = now.getUTCFullYear();
  const curM = now.getUTCMonth() + 1;
  const current = monthKey(curY, curM);

  let y: number; let m: number;
  const match = /^(\d{4})-(\d{2})$/.exec(raw ?? '');
  if (match && Number(match[2]) >= 1 && Number(match[2]) <= 12) {
    y = Number(match[1]); m = Number(match[2]);
  } else {
    [y, m] = shift(curY, curM, -1);
  }
  let key = monthKey(y, m);
  if (key < FIRST_MONTH) {
    [y, m] = FIRST_MONTH.split('-').map(Number) as [number, number];
    key = FIRST_MONTH;
  }
  if (key > current) { y = curY; m = curM; key = current; }

  const [ny, nm] = shift(y, m, 1);
  const [py, pm] = shift(y, m, -1);
  const prevKey = monthKey(py, pm);
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  // Day 0 of the next month is the last day of this one.
  const lastDay = new Date(Date.UTC(ny, nm - 1, 0)).toISOString().slice(0, 10);
  return {
    key, label,
    since: `${key}-01`,
    until: `${monthKey(ny, nm)}-01`,
    lastDay,
    prev: prevKey >= FIRST_MONTH ? prevKey : key,
    next: key < current ? monthKey(ny, nm) : null,
    isCurrent: key === current,
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

/**
 * A custom date range (Jennifer, 10-13-26: "month-by-month and then for any
 * given date range"). Both days are inclusive. Returns null unless both are
 * real dates; swapped ends are put in order, and the range is clamped to
 * [first month, today]. The result is a MonthWindow, so every query runs on
 * it unchanged.
 */
export function parseRange(from: string | undefined, to: string | undefined, now = new Date()): MonthWindow | null {
  if (!from || !to || !DAY.test(from) || !DAY.test(to)) return null;
  if (Number.isNaN(Date.parse(`${from}T00:00:00Z`)) || Number.isNaN(Date.parse(`${to}T00:00:00Z`))) return null;
  let a = from; let b = to;
  if (a > b) [a, b] = [b, a];
  const today = now.toISOString().slice(0, 10);
  if (a < `${FIRST_MONTH}-01`) a = `${FIRST_MONTH}-01`;
  if (b > today) b = today;
  if (a > b) a = b;
  const next = new Date(Date.parse(`${b}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const key = `${a}_${b}`;
  return {
    key, label: `${dayLabel(a)} – ${dayLabel(b)}`,
    since: a, until: next, lastDay: b,
    prev: key, next: null, isCurrent: b === today,
    range: { from: a, to: b },
  };
}

/** The calendar months a window touches, oldest first ('YYYY-MM'). */
export function monthsIn(w: MonthWindow): string[] {
  const out: string[] = [];
  let [y, m] = w.since.slice(0, 7).split('-').map(Number) as [number, number];
  const last = w.lastDay.slice(0, 7);
  for (;;) {
    const k = monthKey(y, m);
    if (k > last) break;
    out.push(k);
    [y, m] = shift(y, m, 1);
  }
  return out;
}

/** Available months, newest first, for the picker. */
export function monthOptions(now = new Date()): Array<{ key: string; label: string }> {
  const out: Array<{ key: string; label: string }> = [];
  let w = parseMonth(monthKey(now.getUTCFullYear(), now.getUTCMonth() + 1), now);
  for (;;) {
    out.push({ key: w.key, label: w.label });
    if (w.prev === w.key) break;
    w = parseMonth(w.prev, now);
  }
  return out;
}

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface RoleCount { role: string; label: string; users: Split }

export interface RegistrationSection {
  /** Learner accounts that completed registration in the month, by the site they registered through. */
  total: Split;
  /** Staff / admin accounts registered in the month, excluded from everything. */
  excludedStaff: number;
  /** "I am a…" picks — multi-select, so these sum past `total`. */
  byRole: RoleCount[];
  /** How many of `total` ticked more than one category. */
  multiRole: Split;
  /** Free-text "Other" answers, most recent first. */
  otherTexts: Array<{ surface: Surface; text: string }>;
}

export interface PodcastRow {
  id: string;
  slug: string;
  title: string;
  /** Distinct signed-in learners who pressed play. */
  players: number;
  plays: number;
  /** Distinct signed-in learners who opened the page. */
  openers: number;
  opens: number;
}

export type EvalRatingKey = 'made_sense' | 'can_apply' | 'presented_well' | 'overall_impression' | 'would_recommend';

export interface EvaluationSummary extends Record<EvalRatingKey, number | null> {
  responses: number;
  users: number;
  items: number;
  may_contact: number;
  with_text: number;
}

export interface EvaluationItemRow extends Record<EvalRatingKey, number> {
  surface: Surface;
  resource_id: string | null;
  title: string;
  course_code: string | null;
  type: string | null;
  responses: number;
}

export interface EvaluationComment {
  surface: Surface;
  created_at: string;
  title: string;
  liked: string | null;
  disliked: string | null;
  future_topics: string | null;
}

export interface TopResourceRow {
  surface: Surface;
  id: string;
  title: string;
  type: string;
  course_code: string | null;
  viewers: number;
  views: number;
  downloads: number;
  shares: number;
  /** Completed Moodle courses for this resource on this surface. */
  completions: number;
}

export interface ActivitySection {
  /** Distinct learners with any logged action; Total counts a person once across portals. */
  activeUsers: Split;
  views: Split;
  downloads: Split;
  shares: Split;
  plays: Split;
  /** Moodle courses completed in the month (user_course_progress.completed_at). */
  courseCompletions: Split;
  /** Distinct learners who completed at least one course; Total de-duplicated. */
  completers: Split;
  topResources: Record<Surface, TopResourceRow[]>;
}

export interface TrafficTotals { pageviews: number; visitors: number }

export interface TrafficSection {
  /** Per-portal path-prefix totals plus the site-wide total (visitors de-duplicated by Vercel within a day). */
  totals: Record<Surface | 'total', TrafficTotals>;
  devices: DimRow[];
  topPages: DimRow[];
  countries: DimRow[];
}

/** One calendar month of a longer range — the month-by-month table. */
export interface TrendRow {
  key: string;
  label: string;
  registrations: Split;
  activeUsers: Split;
  views: Split;
  downloads: Split;
  shares: Split;
  plays: Split;
  courseCompletions: Split;
  evaluations: Split;
}

export type PortalHome = 'colorado' | 'scarr';

/**
 * Portal members using the FGI library (Jennifer, 10-13-26): people whose home
 * portal is CARR or SCARR, and what they did on the FGI side.
 */
export interface CrossPortalSection {
  summary: Array<{
    home: PortalHome; people: number; views: number; downloads: number; shares: number;
    plays: number; completions: number; evaluations: number;
  }>;
  /** "I am a…" of those people — multi-select, so picks can exceed people. */
  byRole: Array<{ role: string; label: string; colorado: number; scarr: number }>;
  /** What they opened, most-viewed first, up to 15 per home portal. */
  top: Array<{
    home: PortalHome; id: string; title: string; type: string; course_code: string | null;
    viewers: number; views: number; downloads: number;
  }>;
}

/**
 * How the portal columns are assigned (Jason, 11-29-26: offer both).
 * 'activity' — where it happened (the 10-2 rule). 'home' — the person's home
 * portal, i.e. the site they registered through, wherever they were at the time.
 */
export type ReportBy = 'activity' | 'home';

export interface MonthlyReport {
  month: MonthWindow;
  by: ReportBy;
  generatedAt: string;
  /** Empty unless the window spans more than one calendar month. */
  trend: TrendRow[];
  crossPortal: CrossPortalSection;
  registrations: RegistrationSection;
  podcast: PodcastRow[];
  evaluations: {
    summary: Record<Surface | 'total', EvaluationSummary>;
    byItem: EvaluationItemRow[];
    comments: EvaluationComment[];
  };
  activity: ActivitySection;
  /** null when Vercel isn't configured; `{ error }` when the API call failed. */
  traffic: TrafficSection | { error: string } | null;
}

// -----------------------------------------------------------------------------
// Definitions — shown on the page and exported as their own sheet, so the
// report carries its own glossary wherever it goes.
// -----------------------------------------------------------------------------

const COLUMNS_BY_ACTIVITY = {
  term: 'FGI / CARR / SCARR columns — counted by where it happened',
  definition: 'FGI is fgilearn.org outside the two portals; CARR is the Colorado portal (/colorado); SCARR is the South Carolina portal (/scarr). '
    + 'Activity is credited to the portal where it happened, not to the person\'s home portal — someone who registered through SCARR and reads something in the FGI library counts under FGI for that view.',
};
const COLUMNS_BY_HOME = {
  term: 'FGI / CARR / SCARR columns — counted by registrant',
  definition: 'Each column is the people who registered through that site (their home portal): FGI is fgilearn.org, CARR is the Colorado portal, SCARR is the South Carolina portal. '
    + 'Everything a person does counts under their home portal wherever they did it — a SCARR registrant reading something in the FGI library counts under SCARR. '
    + 'Site visitors and page views are the exception: Vercel cannot see accounts, so those two rows are always by page address.',
};

/** The glossary for a report, matching how its columns were counted. */
export function reportDefinitions(by: ReportBy): Array<{ term: string; definition: string }> {
  return [by === 'home' ? COLUMNS_BY_HOME : COLUMNS_BY_ACTIVITY, ...REPORT_DEFINITIONS_REST];
}

const REPORT_DEFINITIONS_REST: Array<{ term: string; definition: string }> = [
  {
    term: 'Total',
    definition: 'Counts of things (views, downloads, shares, plays, completions, registrations, responses) add across the three columns. '
      + 'Counts of people (active accounts, evaluation respondents) count each person once, so Total can be less than the sum of the columns when someone used more than one portal. '
      + 'Site visitors work the same way within a day: a browser that opens two portals on one day is in both columns and once in Total.',
  },
  {
    term: 'Staff and admin accounts',
    definition: 'FGI staff and admin accounts are left out of every number on this report. The Users and Activity admin pages include them, so their figures run higher.',
  },
  {
    term: 'Site visitors / Page views',
    definition: 'From Vercel Web Analytics. Counts browsers, signed in or not, including landing pages. A visitor is counted once per day, and the days are added up: someone who comes on three different days counts three times, so this is not a count of unique people for the period. '
      + 'Portal columns are by page address (/colorado…, /scarr…); everything else is FGI. Admin pages are left out. Not comparable to account counts.',
  },
  {
    term: 'New registrations',
    definition: 'Learner accounts that completed registration during the month, by the site they registered through (their home portal). The one number credited to the home portal rather than to where activity happened.',
  },
  {
    term: '"I am a…"',
    definition: 'Chosen at registration, select all that apply. Category counts add past the registrations total because one person can pick several.',
  },
  {
    term: 'Active accounts',
    definition: 'Signed-in learners with at least one logged action in the month — opening a resource, downloading, sharing, pressing play, or completing a course.',
  },
  {
    term: 'Resource views',
    definition: 'Every signed-in open of a resource page. The same person opening the same page twice is two views. History starts Aug 29, 2026.',
  },
  {
    term: 'Downloads / Shares',
    definition: 'Clicks on a Download button or the Share pill while signed in. History starts Sep 17, 2026.',
  },
  {
    term: 'Podcast plays',
    definition: 'Signed-in presses of play on an episode or the trailer; "unique listeners" counts each person once per episode. History starts Oct 1, 2026 — earlier months show page opens only. '
      + 'Podcast episodes live in the FGI library, so there is no portal split. Plays on Spotify, Apple, and other platforms are not visible here.',
  },
  {
    term: 'Course completions',
    definition: 'Moodle courses a learner finished during the month (every tracked activity done), credited to the portal the course was taken on. '
      + 'Matches the Completions tile on Portal Reports. Watching through a single video is not a completion.',
  },
  {
    term: 'Evaluations',
    definition: 'Course and resource evaluations submitted during the month, by the portal they were submitted on. Ratings are averages on a 0–10 scale.',
  },
  {
    term: 'Portal members using the FGI library',
    definition: 'People whose home portal is CARR or SCARR and who did something on the FGI side (outside their portal) in the period: who they are ("I am a…"), what they opened, and their counts. '
      + 'This section is the same whichever way the columns are counted.',
  },
  {
    term: 'Month and date boundaries',
    definition: 'Calendar months and days in UTC (Coordinated Universal Time), so late-evening Eastern activity on the last day lands in the next day or month. '
      + 'A custom date range includes both the first and the last day named.',
  },
];

// -----------------------------------------------------------------------------
// Queries
// -----------------------------------------------------------------------------

const n = (v: unknown): number => Number(v ?? 0);
const avg = (v: unknown): number | null =>
  v === null || v === undefined ? null : Math.round(Number(v) * 10) / 10;
const surf = (v: unknown): Surface => (isSurface(v) ? v : 'fgi');

/**
 * Accounts that count as learners for reporting: not FGI staff, not admins.
 * Portal Admins (tenant_admin) are state-organization people and stay in.
 * Hardcoded fragment, never user input.
 */
const LEARNER_ROLES = "('learner', 'tenant_admin')";
/** Subquery fragment: learner account ids. */
const LEARNERS = `(SELECT id FROM users WHERE role IN ${LEARNER_ROLES})`;

type SplitRow = { surface: string | null; n: number };

/**
 * The SQL expression a row's portal column comes from. `alias` is a table
 * alias written in this file, `by` one of two literals — never user input.
 * 'home' looks the person's home portal up instead of reading where the row
 * was logged.
 */
const surfaceOf = (by: ReportBy, alias: string): string => (by === 'home'
  ? `(SELECT COALESCE(hu.registered_surface, 'fgi') FROM users hu WHERE hu.id = ${alias}.user_id)`
  : `COALESCE(${alias}.surface, 'fgi')`);

async function registrations(w: MonthWindow): Promise<RegistrationSection> {
  const [bySurface, staff, byRole, multi, other] = await Promise.all([
    sql(
      `SELECT COALESCE(registered_surface, 'fgi') AS surface, COUNT(*)::int AS n
       FROM users
       WHERE registration_completed_at >= $1 AND registration_completed_at < $2
         AND role IN ${LEARNER_ROLES}
       GROUP BY 1`,
      [w.since, w.until],
    ),
    sql(
      `SELECT COUNT(*)::int AS n FROM users
       WHERE registration_completed_at >= $1 AND registration_completed_at < $2
         AND role NOT IN ${LEARNER_ROLES}`,
      [w.since, w.until],
    ),
    sql(
      `SELECT ur.role, COALESCE(u.registered_surface, 'fgi') AS surface, COUNT(DISTINCT ur.user_id)::int AS n
       FROM user_roles ur JOIN users u ON u.id = ur.user_id
       WHERE u.registration_completed_at >= $1 AND u.registration_completed_at < $2
         AND u.role IN ${LEARNER_ROLES}
       GROUP BY 1, 2`,
      [w.since, w.until],
    ),
    sql(
      `SELECT surface, COUNT(*)::int AS n FROM (
         SELECT ur.user_id, COALESCE(u.registered_surface, 'fgi') AS surface
         FROM user_roles ur JOIN users u ON u.id = ur.user_id
         WHERE u.registration_completed_at >= $1 AND u.registration_completed_at < $2
           AND u.role IN ${LEARNER_ROLES}
         GROUP BY ur.user_id, u.registered_surface HAVING COUNT(*) > 1
       ) x GROUP BY 1`,
      [w.since, w.until],
    ),
    sql(
      `SELECT COALESCE(registered_surface, 'fgi') AS surface, role_other FROM users
       WHERE registration_completed_at >= $1 AND registration_completed_at < $2
         AND role IN ${LEARNER_ROLES}
         AND role_other IS NOT NULL AND btrim(role_other) <> ''
       ORDER BY registration_completed_at DESC`,
      [w.since, w.until],
    ),
  ]);
  // Every category appears, even at zero, in a stable order (by total).
  const roleMap = new Map<string, SplitRow[]>();
  for (const r of byRole as Array<{ role: string; surface: string; n: number }>) {
    roleMap.set(r.role, [...(roleMap.get(r.role) ?? []), r]);
  }
  const roles: RoleCount[] = (Object.keys(USER_ROLE_LABELS) as UserRole[])
    .map((role) => ({ role, label: USER_ROLE_LABELS[role], users: toSplit(roleMap.get(role) ?? []) }))
    .sort((a, b) => b.users.total - a.users.total);
  return {
    total: toSplit(bySurface as SplitRow[]),
    excludedStaff: n((staff[0] as { n: number }).n),
    byRole: roles,
    multiRole: toSplit(multi as SplitRow[]),
    otherTexts: (other as Array<{ surface: string; role_other: string }>)
      .map((r) => ({ surface: surf(r.surface), text: r.role_other.trim() })),
  };
}

/**
 * Every published podcast row, newest first, with the month's plays and page
 * opens by learners (zeros kept). Episodes are FGI library items, so no split.
 */
async function podcast(w: MonthWindow): Promise<PodcastRow[]> {
  const rows = await sql(
    `SELECT r.id, r.slug, r.title,
            COUNT(DISTINCT e.user_id) FILTER (WHERE e.event = 'play')::int AS players,
            COUNT(e.id)               FILTER (WHERE e.event = 'play')::int AS plays,
            COUNT(DISTINCT e.user_id) FILTER (WHERE e.event = 'view')::int AS openers,
            COUNT(e.id)               FILTER (WHERE e.event = 'view')::int AS opens
     FROM resources r
     LEFT JOIN user_resource_events e
       ON e.resource_id = r.id AND e.created_at >= $1 AND e.created_at < $2
      AND e.user_id IN ${LEARNERS}
     WHERE r.type = 'podcast' AND r.published = TRUE
     GROUP BY r.id, r.slug, r.title, r.event_date, r.published_at
     ORDER BY COALESCE(r.event_date, r.published_at) DESC NULLS LAST, r.title`,
    [w.since, w.until],
  );
  return rows as PodcastRow[];
}

const emptyEvalSummary = (): EvaluationSummary => ({
  responses: 0, users: 0, items: 0, may_contact: 0, with_text: 0,
  made_sense: null, can_apply: null, presented_well: null, overall_impression: null, would_recommend: null,
});

function evalSummary(s: Record<string, unknown>): EvaluationSummary {
  return {
    responses: n(s.responses), users: n(s.users), items: n(s.items),
    made_sense: avg(s.made_sense), can_apply: avg(s.can_apply), presented_well: avg(s.presented_well),
    overall_impression: avg(s.overall_impression), would_recommend: avg(s.would_recommend),
    may_contact: n(s.may_contact), with_text: n(s.with_text),
  };
}

/** The summary SELECT list, shared by the per-surface and the total query. */
const EVAL_SUMMARY_COLS = `
  COUNT(*)::int AS responses,
  COUNT(DISTINCT e.user_id)::int AS users,
  COUNT(DISTINCT COALESCE(e.resource_id::text, e.resource_slug))::int AS items,
  AVG(e.made_sense) AS made_sense, AVG(e.can_apply) AS can_apply,
  AVG(e.presented_well) AS presented_well, AVG(e.overall_impression) AS overall_impression,
  AVG(e.would_recommend) AS would_recommend,
  COUNT(*) FILTER (WHERE e.may_contact)::int AS may_contact,
  COUNT(*) FILTER (WHERE e.liked IS NOT NULL OR e.disliked IS NOT NULL OR e.future_topics IS NOT NULL)::int AS with_text`;

async function evaluations(w: MonthWindow, by: ReportBy): Promise<MonthlyReport['evaluations']> {
  const S = surfaceOf(by, 'e');
  const [bySurface, total, byItem, comments] = await Promise.all([
    sql(
      `SELECT ${S} AS surface, ${EVAL_SUMMARY_COLS}
       FROM evaluation_responses e
       WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}
       GROUP BY 1`,
      [w.since, w.until],
    ),
    sql(
      `SELECT ${EVAL_SUMMARY_COLS}
       FROM evaluation_responses e
       WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}`,
      [w.since, w.until],
    ),
    sql(
      `SELECT ${S} AS surface, e.resource_id, COALESCE(r.title, e.resource_slug) AS title, r.course_code, r.type::text AS type,
              COUNT(*)::int AS responses,
              ROUND(AVG(e.made_sense)::numeric, 1)::float AS made_sense,
              ROUND(AVG(e.can_apply)::numeric, 1)::float AS can_apply,
              ROUND(AVG(e.presented_well)::numeric, 1)::float AS presented_well,
              ROUND(AVG(e.overall_impression)::numeric, 1)::float AS overall_impression,
              ROUND(AVG(e.would_recommend)::numeric, 1)::float AS would_recommend
       FROM evaluation_responses e
       LEFT JOIN resources r ON r.id = e.resource_id
       WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}
       GROUP BY 1, e.resource_id, COALESCE(r.title, e.resource_slug), r.course_code, r.type
       ORDER BY 1, responses DESC, title`,
      [w.since, w.until],
    ),
    sql(
      `SELECT ${S} AS surface, e.created_at, COALESCE(r.title, e.resource_slug) AS title, e.liked, e.disliked, e.future_topics
       FROM evaluation_responses e
       LEFT JOIN resources r ON r.id = e.resource_id
       WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}
         AND (e.liked IS NOT NULL OR e.disliked IS NOT NULL OR e.future_topics IS NOT NULL)
       ORDER BY e.created_at DESC`,
      [w.since, w.until],
    ),
  ]);
  const summary = {
    fgi: emptyEvalSummary(), colorado: emptyEvalSummary(), scarr: emptyEvalSummary(),
    total: evalSummary(total[0] as Record<string, unknown>),
  };
  for (const row of bySurface as Array<Record<string, unknown>>) summary[surf(row.surface)] = evalSummary(row);
  return {
    summary,
    byItem: (byItem as Array<Omit<EvaluationItemRow, 'surface'> & { surface: string }>)
      .map((e) => ({ ...e, surface: surf(e.surface) })),
    comments: (comments as Array<Omit<EvaluationComment, 'created_at' | 'surface'> & { created_at: Date | string; surface: string }>)
      .map((c) => ({ ...c, surface: surf(c.surface), created_at: new Date(c.created_at).toISOString() })),
  };
}

/** How many of each surface's most-used resources to list. */
const TOP_PER_SURFACE = 15;

async function activity(w: MonthWindow, by: ReportBy): Promise<ActivitySection> {
  const SE = surfaceOf(by, 'e');
  const SP = surfaceOf(by, 'p');
  const [bySurface, total, completions, completionsTotal, top] = await Promise.all([
    sql(
      `SELECT ${SE} AS surface,
              COUNT(DISTINCT e.user_id)::int AS active_users,
              COUNT(*) FILTER (WHERE e.event = 'view')::int     AS views,
              COUNT(*) FILTER (WHERE e.event = 'download')::int AS downloads,
              COUNT(*) FILTER (WHERE e.event = 'share')::int    AS shares,
              COUNT(*) FILTER (WHERE e.event = 'play')::int     AS plays
       FROM user_resource_events e
       WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}
       GROUP BY 1`,
      [w.since, w.until],
    ),
    // Active accounts across the whole site: a person on two portals counts once.
    sql(
      `SELECT COUNT(DISTINCT user_id)::int AS active_users FROM (
         SELECT user_id FROM user_resource_events
         WHERE created_at >= $1 AND created_at < $2 AND user_id IN ${LEARNERS}
         UNION ALL
         SELECT user_id FROM user_course_progress
         WHERE completed_at >= $1 AND completed_at < $2 AND user_id IN ${LEARNERS}
       ) x`,
      [w.since, w.until],
    ),
    sql(
      `SELECT ${SP} AS surface, COUNT(*)::int AS n, COUNT(DISTINCT p.user_id)::int AS completers
       FROM user_course_progress p
       WHERE p.completed_at >= $1 AND p.completed_at < $2 AND p.user_id IN ${LEARNERS}
       GROUP BY 1`,
      [w.since, w.until],
    ),
    sql(
      `SELECT COUNT(DISTINCT user_id)::int AS completers
       FROM user_course_progress
       WHERE completed_at >= $1 AND completed_at < $2 AND user_id IN ${LEARNERS}`,
      [w.since, w.until],
    ),
    // Most-used resources per surface. Views come from the event log, course
    // completions from the Moodle mirror — both keyed by (resource, surface).
    sql(
      `WITH ev AS (
         SELECT ${SE} AS surface, e.resource_id,
                COUNT(DISTINCT e.user_id) FILTER (WHERE e.event = 'view')::int AS viewers,
                COUNT(*) FILTER (WHERE e.event = 'view')::int     AS views,
                COUNT(*) FILTER (WHERE e.event = 'download')::int AS downloads,
                COUNT(*) FILTER (WHERE e.event = 'share')::int    AS shares
         FROM user_resource_events e
         WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}
         GROUP BY 1, e.resource_id
       ), cp AS (
         SELECT ${SP} AS surface, p.resource_id, COUNT(*)::int AS completions
         FROM user_course_progress p
         WHERE p.completed_at >= $1 AND p.completed_at < $2 AND p.user_id IN ${LEARNERS}
         GROUP BY 1, p.resource_id
       ), merged AS (
         SELECT COALESCE(ev.surface, cp.surface) AS surface,
                COALESCE(ev.resource_id, cp.resource_id) AS resource_id,
                COALESCE(ev.viewers, 0) AS viewers, COALESCE(ev.views, 0) AS views,
                COALESCE(ev.downloads, 0) AS downloads, COALESCE(ev.shares, 0) AS shares,
                COALESCE(cp.completions, 0) AS completions
         FROM ev FULL OUTER JOIN cp ON cp.surface = ev.surface AND cp.resource_id = ev.resource_id
       ), ranked AS (
         SELECT m.*, ROW_NUMBER() OVER (
           PARTITION BY m.surface ORDER BY m.viewers DESC, m.views DESC, m.completions DESC
         ) AS rn
         FROM merged m
       )
       SELECT x.surface, r.id, r.title, r.type::text AS type, r.course_code,
              x.viewers, x.views, x.downloads, x.shares, x.completions
       FROM ranked x JOIN resources r ON r.id = x.resource_id
       WHERE x.rn <= $3
       ORDER BY x.surface, x.rn`,
      [w.since, w.until, TOP_PER_SURFACE],
    ),
  ]);
  const rows = bySurface as Array<{ surface: string; active_users: number; views: number; downloads: number; shares: number; plays: number }>;
  const pick = (k: 'active_users' | 'views' | 'downloads' | 'shares' | 'plays') =>
    rows.map((r) => ({ surface: r.surface, n: Number(r[k]) }));
  const comp = completions as Array<{ surface: string; n: number; completers: number }>;
  const topResources: Record<Surface, TopResourceRow[]> = { fgi: [], colorado: [], scarr: [] };
  for (const t of top as Array<Omit<TopResourceRow, 'surface'> & { surface: string }>) {
    topResources[surf(t.surface)].push({ ...t, surface: surf(t.surface) });
  }
  return {
    activeUsers: toSplit(pick('active_users'), n((total[0] as { active_users: number }).active_users)),
    views: toSplit(pick('views')),
    downloads: toSplit(pick('downloads')),
    shares: toSplit(pick('shares')),
    plays: toSplit(pick('plays')),
    courseCompletions: toSplit(comp),
    completers: toSplit(
      comp.map((c) => ({ surface: c.surface, n: c.completers })),
      n((completionsTotal[0] as { completers: number }).completers),
    ),
    topResources,
  };
}

/**
 * Vercel path filters per surface. Portal pages all live under their prefix;
 * everything else (library, resource pages, account, landing) is FGI. Admin
 * pages are dropped from every figure — Vercel can't tell staff from
 * learners, but only staff see /admin, so this is the closest match to
 * "staff excluded everywhere". OData syntax is what the Web Analytics API
 * accepts (10-2-26 probe).
 */
const NOT_ADMIN = "not startswith(requestPath, '/admin')";
const TRAFFIC_FILTER: Record<Surface | 'total', string> = {
  total: NOT_ADMIN,
  colorado: `startswith(requestPath, '/colorado') and ${NOT_ADMIN}`,
  scarr: `startswith(requestPath, '/scarr') and ${NOT_ADMIN}`,
  fgi: `not startswith(requestPath, '/colorado') and not startswith(requestPath, '/scarr') and ${NOT_ADMIN}`,
};

/**
 * Vercel Web Analytics for the month. Vercel's `until` includes the whole day
 * named, so the bound is the month's last day — passing the first of the next
 * month (as the first cut did) added a day.
 */
async function traffic(w: MonthWindow): Promise<MonthlyReport['traffic']> {
  if (!vercelAnalyticsEnabled) return null;
  try {
    const [total, fgi, colorado, scarr, devices, topPages, countries] = await Promise.all([
      getRangeTotals(w.since, w.lastDay, TRAFFIC_FILTER.total),
      getRangeTotals(w.since, w.lastDay, TRAFFIC_FILTER.fgi),
      getRangeTotals(w.since, w.lastDay, TRAFFIC_FILTER.colorado),
      getRangeTotals(w.since, w.lastDay, TRAFFIC_FILTER.scarr),
      getTopBy('deviceType', w.since, w.lastDay, 4, TRAFFIC_FILTER.total),
      getTopBy('requestPath', w.since, w.lastDay, 15, TRAFFIC_FILTER.total),
      getTopBy('country', w.since, w.lastDay, 8, TRAFFIC_FILTER.total),
    ]);
    // Vercel returns dimension rows in its own order with an "Others" bucket;
    // sort by views so the tables read top-down, Others last.
    const byViews = (rows: DimRow[]) => [...rows].sort((a, b) =>
      (a.key === 'Others' ? 1 : 0) - (b.key === 'Others' ? 1 : 0) || b.pageviews - a.pageviews);
    return {
      totals: { fgi, colorado, scarr, total },
      devices: byViews(devices), topPages: byViews(topPages), countries: byViews(countries),
    };
  } catch (err) {
    console.error('[monthly-report] vercel', err);
    return { error: 'Could not load traffic from Vercel — the token may be invalid or expired.' };
  }
}

/** 'YYYY-MM' of a timestamp column, in UTC. Fixed fragment. */
const monthOf = (col: string) => `to_char(date_trunc('month', ${col} AT TIME ZONE 'UTC'), 'YYYY-MM')`;

/**
 * Month-by-month figures across a longer window (Jennifer, 10-13-26). One row
 * per calendar month the window touches; a partial first or last month holds
 * only the days inside the window. Empty for a single month.
 */
async function trend(w: MonthWindow, by: ReportBy): Promise<TrendRow[]> {
  const months = monthsIn(w);
  if (months.length < 2) return [];
  const SE = surfaceOf(by, 'e');
  const SP = surfaceOf(by, 'p');
  const args = [w.since, w.until];
  const [reg, ev, evTotal, comp, evals] = await Promise.all([
    sql(
      `SELECT ${monthOf('u.registration_completed_at')} AS m, COALESCE(u.registered_surface, 'fgi') AS surface, COUNT(*)::int AS n
       FROM users u
       WHERE u.registration_completed_at >= $1 AND u.registration_completed_at < $2 AND u.role IN ${LEARNER_ROLES}
       GROUP BY 1, 2`, args),
    sql(
      `SELECT ${monthOf('e.created_at')} AS m, ${SE} AS surface,
              COUNT(DISTINCT e.user_id)::int AS active_users,
              COUNT(*) FILTER (WHERE e.event = 'view')::int     AS views,
              COUNT(*) FILTER (WHERE e.event = 'download')::int AS downloads,
              COUNT(*) FILTER (WHERE e.event = 'share')::int    AS shares,
              COUNT(*) FILTER (WHERE e.event = 'play')::int     AS plays
       FROM user_resource_events e
       WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}
       GROUP BY 1, 2`, args),
    // Active accounts per month across the whole site — a person counts once.
    sql(
      `SELECT m, COUNT(DISTINCT user_id)::int AS n FROM (
         SELECT ${monthOf('e.created_at')} AS m, e.user_id FROM user_resource_events e
         WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}
         UNION ALL
         SELECT ${monthOf('p.completed_at')} AS m, p.user_id FROM user_course_progress p
         WHERE p.completed_at >= $1 AND p.completed_at < $2 AND p.user_id IN ${LEARNERS}
       ) x GROUP BY 1`, args),
    sql(
      `SELECT ${monthOf('p.completed_at')} AS m, ${SP} AS surface, COUNT(*)::int AS n
       FROM user_course_progress p
       WHERE p.completed_at >= $1 AND p.completed_at < $2 AND p.user_id IN ${LEARNERS}
       GROUP BY 1, 2`, args),
    sql(
      `SELECT ${monthOf('e.created_at')} AS m, ${SE} AS surface, COUNT(*)::int AS n
       FROM evaluation_responses e
       WHERE e.created_at >= $1 AND e.created_at < $2 AND e.user_id IN ${LEARNERS}
       GROUP BY 1, 2`, args),
  ]);
  type Row = { m: string; surface: string; n: number };
  const of = (rows: unknown, m: string, key = 'n'): SplitRow[] =>
    (rows as Array<Record<string, unknown>>).filter((r) => r.m === m)
      .map((r) => ({ surface: r.surface as string, n: Number(r[key] ?? 0) }));
  const totalActive = new Map((evTotal as Row[]).map((r) => [r.m, Number(r.n)]));
  return months.map((m) => ({
    key: m,
    label: new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    registrations: toSplit(of(reg, m)),
    activeUsers: toSplit(of(ev, m, 'active_users'), totalActive.get(m) ?? 0),
    views: toSplit(of(ev, m, 'views')),
    downloads: toSplit(of(ev, m, 'downloads')),
    shares: toSplit(of(ev, m, 'shares')),
    plays: toSplit(of(ev, m, 'plays')),
    courseCompletions: toSplit(of(comp, m)),
    evaluations: toSplit(of(evals, m)),
  }));
}

/** CARR / SCARR registrants and what they did on the FGI side in the window. */
async function crossPortal(w: MonthWindow): Promise<CrossPortalSection> {
  const args = [w.since, w.until];
  /** Learners whose home portal is one of the two state portals. Fixed fragment. */
  const PORTAL_HOME = `u.role IN ${LEARNER_ROLES} AND u.registered_surface IN ('colorado', 'scarr')`;
  const [ev, comp, evals, roles, top] = await Promise.all([
    sql(
      `SELECT u.registered_surface AS home,
              COUNT(DISTINCT e.user_id)::int AS people,
              COUNT(*) FILTER (WHERE e.event = 'view')::int     AS views,
              COUNT(*) FILTER (WHERE e.event = 'download')::int AS downloads,
              COUNT(*) FILTER (WHERE e.event = 'share')::int    AS shares,
              COUNT(*) FILTER (WHERE e.event = 'play')::int     AS plays
       FROM user_resource_events e JOIN users u ON u.id = e.user_id
       WHERE e.created_at >= $1 AND e.created_at < $2 AND COALESCE(e.surface, 'fgi') = 'fgi' AND ${PORTAL_HOME}
       GROUP BY 1`, args),
    sql(
      `SELECT u.registered_surface AS home, COUNT(*)::int AS n
       FROM user_course_progress p JOIN users u ON u.id = p.user_id
       WHERE p.completed_at >= $1 AND p.completed_at < $2 AND COALESCE(p.surface, 'fgi') = 'fgi' AND ${PORTAL_HOME}
       GROUP BY 1`, args),
    sql(
      `SELECT u.registered_surface AS home, COUNT(*)::int AS n
       FROM evaluation_responses e JOIN users u ON u.id = e.user_id
       WHERE e.created_at >= $1 AND e.created_at < $2 AND COALESCE(e.surface, 'fgi') = 'fgi' AND ${PORTAL_HOME}
       GROUP BY 1`, args),
    sql(
      `SELECT ur.role, u.registered_surface AS home, COUNT(DISTINCT ur.user_id)::int AS n
       FROM user_roles ur JOIN users u ON u.id = ur.user_id
       WHERE ${PORTAL_HOME} AND EXISTS (
         SELECT 1 FROM user_resource_events e
         WHERE e.user_id = u.id AND e.created_at >= $1 AND e.created_at < $2 AND COALESCE(e.surface, 'fgi') = 'fgi')
       GROUP BY 1, 2`, args),
    sql(
      `WITH x AS (
         SELECT u.registered_surface AS home, e.resource_id,
                COUNT(DISTINCT e.user_id) FILTER (WHERE e.event = 'view')::int AS viewers,
                COUNT(*) FILTER (WHERE e.event = 'view')::int     AS views,
                COUNT(*) FILTER (WHERE e.event = 'download')::int AS downloads
         FROM user_resource_events e JOIN users u ON u.id = e.user_id
         WHERE e.created_at >= $1 AND e.created_at < $2 AND COALESCE(e.surface, 'fgi') = 'fgi' AND ${PORTAL_HOME}
         GROUP BY 1, 2
       ), ranked AS (
         SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x.home ORDER BY x.viewers DESC, x.views DESC, x.downloads DESC) AS rn FROM x
       )
       SELECT k.home, r.id, r.title, r.type::text AS type, r.course_code, k.viewers, k.views, k.downloads
       FROM ranked k JOIN resources r ON r.id = k.resource_id
       WHERE k.rn <= $3
       ORDER BY k.home, k.rn`, [...args, TOP_PER_SURFACE]),
  ]);
  const homes: PortalHome[] = ['colorado', 'scarr'];
  const count = (rows: unknown, home: PortalHome) =>
    n((rows as Array<{ home: string; n: number }>).find((r) => r.home === home)?.n);
  const evRows = ev as Array<Record<string, unknown>>;
  const roleRows = roles as Array<{ role: string; home: string; n: number }>;
  return {
    summary: homes.map((home) => {
      const e = evRows.find((r) => r.home === home) ?? {};
      return {
        home, people: n(e.people), views: n(e.views), downloads: n(e.downloads), shares: n(e.shares),
        plays: n(e.plays), completions: count(comp, home), evaluations: count(evals, home),
      };
    }),
    byRole: (Object.keys(USER_ROLE_LABELS) as UserRole[])
      .map((role) => ({
        role, label: USER_ROLE_LABELS[role],
        colorado: n(roleRows.find((r) => r.role === role && r.home === 'colorado')?.n),
        scarr: n(roleRows.find((r) => r.role === role && r.home === 'scarr')?.n),
      }))
      .filter((r) => r.colorado + r.scarr > 0)
      .sort((a, b) => (b.colorado + b.scarr) - (a.colorado + a.scarr)),
    top: top as CrossPortalSection['top'],
  };
}

export async function getMonthlyReport(w: MonthWindow, by: ReportBy = 'activity'): Promise<MonthlyReport> {
  const [reg, pod, evals, act, tra, tr, cross] = await Promise.all([
    registrations(w), podcast(w), evaluations(w, by), activity(w, by), traffic(w), trend(w, by), crossPortal(w),
  ]);
  return {
    month: w, by, generatedAt: new Date().toISOString(),
    registrations: reg, podcast: pod, evaluations: evals, activity: act, traffic: tra,
    trend: tr, crossPortal: cross,
  };
}

// -----------------------------------------------------------------------------
// What a report request asks for — shared by the page, the export route, the
// "email me" action and the monthly schedule, so all four read a query the
// same way.
// -----------------------------------------------------------------------------

/** Which portal columns to show. 'all' = FGI, CARR, SCARR and Total. */
export type ReportScope = 'all' | Surface;

export interface ReportRequest { window: MonthWindow; by: ReportBy; scope: ReportScope }

export function parseReportRequest(
  p: { month?: string; from?: string; to?: string; by?: string; scope?: string },
  now = new Date(),
): ReportRequest {
  return {
    window: parseRange(p.from, p.to, now) ?? parseMonth(p.month, now),
    by: p.by === 'home' ? 'home' : 'activity',
    scope: isSurface(p.scope) ? p.scope : 'all',
  };
}

/** The query string that reproduces a request (defaults left out). */
export function reportQuery(r: ReportRequest, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  if (r.window.range) { q.set('from', r.window.range.from); q.set('to', r.window.range.to); }
  else q.set('month', r.window.key);
  if (r.by === 'home') q.set('by', 'home');
  if (r.scope !== 'all') q.set('scope', r.scope);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

/**
 * Jennifer's two standing reports (10-13-26). HRSA: FGI registrants only,
 * counted by registrant so nothing from the portals is mixed in. Board and
 * Leadership: the whole platform, broken down by portal.
 */
export const REPORT_PRESETS = {
  hrsa: { label: 'HRSA (FGI only)', by: 'home', scope: 'fgi' },
  board: { label: 'Board & Leadership (all portals)', by: 'activity', scope: 'all' },
} as const satisfies Record<string, { label: string; by: ReportBy; scope: ReportScope }>;
export type ReportPreset = keyof typeof REPORT_PRESETS;
export const isReportPreset = (v: unknown): v is ReportPreset => v === 'hrsa' || v === 'board';

/** The surfaces a scope shows, in column order. */
export const scopeSurfaces = (scope: ReportScope): Surface[] => (scope === 'all' ? [...SURFACES] : [scope]);

/** Traffic totals as a Split (visitors or pageviews) for the summary table; null when Vercel is unavailable. */
export function trafficSplit(t: MonthlyReport['traffic'], key: keyof TrafficTotals): Split | null {
  if (!t || 'error' in t) return null;
  return { fgi: t.totals.fgi[key], colorado: t.totals.colorado[key], scarr: t.totals.scarr[key], total: t.totals.total[key] };
}
