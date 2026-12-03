// =============================================================================
// POST /api/admin/report-assistant — "ask a question about the report"
// (Jennifer, Monday "free text search": "report version of fletch - ask ai
// data bot for data feedback", 11-29-26). FGI admins only.
//
// Safety properties, in the spirit of /api/help-assistant:
// - The model never queries anything. This route builds the SAME report the
//   page shows (getMonthlyReport, for the period / counting / portal on
//   screen), hands it over as data, and the model answers from that alone.
//   So an answer can only restate or do arithmetic on numbers an admin can
//   already see on the page.
// - No learner is in the data: it is counts, averages, item titles and
//   category labels. The free-text parts of the report (evaluation comments,
//   "Other" registration answers) are deliberately left out before sending.
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import {
  SURFACE_LABEL, getMonthlyReport, parseReportRequest, reportDefinitions, type MonthlyReport, type ReportRequest,
} from '@/lib/monthly-report';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MODEL = 'claude-opus-5-5';
const MAX_TURNS = 8;
const MAX_CHARS = 800;

const SYSTEM = `You answer questions from Fletcher Group staff about one usage report for the Fletcher Group Learning Resource Center. You are given that report as JSON, with the definitions of how each number is counted.

Rules:
- Answer ONLY from the report data provided. Never estimate, extrapolate to other periods, or bring in outside figures. If the report does not contain what is asked (another time period, a named person, something not tracked), say plainly that this report does not show it, and say what it does show that is closest.
- Lead with the answer and the number. Then one or two short sentences of context if useful. No preamble.
- When you compare or add numbers, show the figures you used so the reader can check them against the page.
- Use the report's own names: FGI, CARR (the Colorado portal) and SCARR (the South Carolina portal). Say which period and which counting method the numbers are for when it matters.
- Respect the definitions. In particular: counts of people in a Total are de-duplicated and can be less than the sum of the portal columns; "I am a" categories are multi-select and add past the number of people; site visitors come from a different system than accounts and are not comparable to them, and they are daily visitors added up (a browser returning on another day counts again), not unique people for the period.
- Plain text only, American English, no markdown symbols. Keep it under 150 words unless a list of items is asked for.`;

const SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string', description: 'The answer, in plain text.' },
    in_report: { type: 'boolean', description: 'False when the report data did not contain what was asked.' },
  },
  required: ['answer', 'in_report'],
  additionalProperties: false,
} as const;

/** The report as the model sees it: stable key order, no free text written by learners, no timestamps. */
function reportData(r: MonthlyReport, req: ReportRequest): string {
  const traffic = r.traffic && !('error' in r.traffic) ? r.traffic : null;
  return JSON.stringify({
    period: r.month.label,
    period_is_partial_to_date: r.month.isCurrent,
    portal_columns_counted_by: r.by === 'home' ? 'registrant home portal' : 'where the activity happened',
    portals_shown_on_screen: req.scope === 'all' ? 'FGI, CARR, SCARR and Total' : `${SURFACE_LABEL[req.scope]} only`,
    column_keys: { fgi: 'FGI', colorado: 'CARR', scarr: 'SCARR', total: 'Total' },
    registrations: {
      new_registrations: r.registrations.total,
      staff_admin_accounts_excluded: r.registrations.excludedStaff,
      picked_more_than_one_category: r.registrations.multiRole,
      i_am_a: r.registrations.byRole.map((x) => ({ category: x.label, people: x.users })),
    },
    activity: {
      active_accounts: r.activity.activeUsers,
      resource_views: r.activity.views,
      downloads: r.activity.downloads,
      shares: r.activity.shares,
      podcast_plays: r.activity.plays,
      course_completions: r.activity.courseCompletions,
      people_who_completed_a_course: r.activity.completers,
      most_used_resources_top_15_per_portal: r.activity.topResources,
    },
    podcast_episodes: r.podcast.map((p) => ({
      title: p.title, unique_listeners: p.players, plays: p.plays, unique_page_viewers: p.openers, page_opens: p.opens,
    })),
    evaluations: {
      summary_by_portal: r.evaluations.summary,
      by_item: r.evaluations.byItem.map(({ resource_id: _id, ...rest }) => rest),
      written_comments: 'not included here — read them on the page',
    },
    month_by_month: r.trend,
    portal_members_using_the_fgi_library: r.crossPortal,
    site_traffic_vercel: traffic ?? 'unavailable',
    definitions: reportDefinitions(r.by),
  });
}

export async function POST(request: NextRequest) {
  try {
    const viewer = await getViewer();
    if (viewer.role !== 'admin') return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json({ error: 'The assistant is not set up on this site.' }, { status: 503 });
    }

    const body = await request.json();
    const incoming: Array<{ role: string; content: string }> = Array.isArray(body.messages) ? body.messages : [];
    const messages = incoming
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-MAX_TURNS)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content.slice(0, MAX_CHARS) }));
    if (!messages.length || messages[messages.length - 1].role !== 'user') {
      return NextResponse.json({ error: 'No question provided.' }, { status: 400 });
    }

    // The same reader the page uses, so the answer is about what is on screen.
    const req = parseReportRequest(Object.fromEntries(new URLSearchParams(String(body.query ?? '').slice(0, 300)).entries()));
    const report = await getMonthlyReport(req.window, req.by);

    const client = new Anthropic();
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: [
        { type: 'text', text: SYSTEM },
        // The data block is identical for follow-up questions on the same
        // report, so it is cached for the length of a short conversation.
        { type: 'text', text: `REPORT DATA:\n${reportData(report, req)}`, cache_control: { type: 'ephemeral' } },
      ],
      messages,
    });

    if (response.stop_reason === 'refusal') {
      return NextResponse.json({ error: 'The assistant could not answer that one. Try rephrasing it.' }, { status: 422 });
    }
    const text = response.content.find((b) => b.type === 'text');
    if (!text || text.type !== 'text') {
      return NextResponse.json({ error: 'No answer came back — please try again.' }, { status: 502 });
    }
    let parsed: { answer?: string; in_report?: boolean };
    try {
      parsed = JSON.parse(text.text);
    } catch {
      console.error('[report-assistant] non-JSON response', text.text.slice(0, 300));
      return NextResponse.json({ error: 'Could not read the answer — please try again.' }, { status: 502 });
    }
    return NextResponse.json({
      answer: String(parsed.answer ?? '').slice(0, 3000),
      inReport: parsed.in_report !== false,
      period: req.window.label,
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: 'Busy right now — try again in a moment.' }, { status: 429 });
    }
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('[report-assistant] bad ANTHROPIC_API_KEY');
      return NextResponse.json({ error: 'The assistant is not set up on this site.' }, { status: 503 });
    }
    if (err instanceof Anthropic.APIError) {
      console.error('[report-assistant] API error', err.status, err.message);
      return NextResponse.json({ error: 'The assistant is unavailable right now — please try again.' }, { status: 502 });
    }
    console.error('[report-assistant]', err);
    return NextResponse.json({ error: 'Something went wrong — please try again.' }, { status: 500 });
  }
}
