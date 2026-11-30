// =============================================================================
// Monthly report by email (Jennifer, 10-13-26). SERVER-ONLY.
//
// Two ways a report is mailed, both to the requester's OWN account email and
// nowhere else — there is no free-text recipient, so learner data can't be
// pointed at an outside address (the same rule as Portal Admin scheduled
// reports, lib/portal-reports.ts):
//   - "Email me this report" on the page: whatever is on screen, now.
//   - A standing subscription to one of the two presets (HRSA, Board &
//     Leadership): sent once after each month ends by the daily cron.
// =============================================================================
import { sql } from '@/lib/db';
import {
  REPORT_PRESETS, SURFACE_LABEL, getMonthlyReport, isReportPreset, parseMonth, scopeSurfaces,
  type MonthlyReport, type ReportPreset, type ReportRequest, type ReportScope,
} from '@/lib/monthly-report';
import { monthlyReportFileBase, monthlyReportTables } from '@/lib/monthly-report-export';
import { sendEmail } from '@/lib/notify';
import { tablesToXlsx } from '@/lib/portal-admin-export';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nf = new Intl.NumberFormat('en-US');
const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL || 'https://fgilearn.org').replace(/\/$/, '');

/** A few headline rows in the body, so the email is useful before the attachment is opened. */
function bodyHtml(r: MonthlyReport, scope: ReportScope, heading: string): string {
  const cols = scopeSurfaces(scope);
  const keys: Array<'fgi' | 'colorado' | 'scarr' | 'total'> = [...cols, ...(scope === 'all' ? ['total' as const] : [])];
  const ev = r.evaluations.summary;
  const rows: Array<[string, (k: (typeof keys)[number]) => number]> = [
    ['New registrations', (k) => r.registrations.total[k]],
    ['Active accounts', (k) => r.activity.activeUsers[k]],
    ['Resource views', (k) => r.activity.views[k]],
    ['Downloads', (k) => r.activity.downloads[k]],
    ['Course completions', (k) => r.activity.courseCompletions[k]],
    ['Evaluation responses', (k) => ev[k].responses],
  ];
  const cell = 'padding: 6px 10px; border-bottom: 1px solid #e3e8ec; font-size: 14px;';
  const head = keys.map((k) => `<th style="${cell} text-align: right;">${k === 'total' ? 'Total' : SURFACE_LABEL[k]}</th>`).join('');
  const body = rows.map(([label, get]) =>
    `<tr><td style="${cell}">${label}</td>${keys.map((k) => `<td style="${cell} text-align: right;">${nf.format(get(k))}</td>`).join('')}</tr>`).join('');
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #1f2d3a; max-width: 640px;">
      <h2 style="color: #163d5b; font-size: 20px; margin: 0 0 4px;">${esc(heading)}</h2>
      <p style="font-size: 14px; color: #52616f; margin: 0 0 16px;">
        ${esc(r.month.label)} · portal columns counted by ${r.by === 'home' ? 'registrant (home portal)' : 'where the activity happened'} ·
        staff and admin accounts excluded.
      </p>
      <table style="border-collapse: collapse; width: 100%; margin: 0 0 18px;">
        <thead><tr><th style="${cell} text-align: left;">Metric</th>${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>
      <p style="font-size: 14px; margin: 0 0 6px;">The full report is attached as an Excel workbook, one sheet per section, with a Definitions sheet explaining each number.</p>
      <p style="font-size: 13px; color: #52616f; margin: 0;">
        Open it on the site: <a href="${siteUrl()}/admin/reports/monthly" style="color: #0e72a2;">Monthly Report</a>.
        This was sent to you because you asked for it there.
      </p>
    </div>`;
}

/** Build one report and mail it to one address. Returns false when the send failed. */
export async function emailMonthlyReport(req: ReportRequest, to: string, heading = 'Learning Resource Center report'): Promise<boolean> {
  const report = await getMonthlyReport(req.window, req.by);
  const tables = monthlyReportTables(report, req.scope);
  const buf = await tablesToXlsx(tables, `FGI Learning Resource Center — ${req.window.label}`);
  return sendEmail({
    to: [to],
    subject: `${heading} — ${req.window.label}`,
    html: bodyHtml(report, req.scope, heading),
    attachments: [{ filename: `${monthlyReportFileBase(report, req.scope)}.xlsx`, content: Buffer.from(buf).toString('base64') }],
  });
}

// ---- Standing subscriptions -------------------------------------------------

export async function listSubscriptions(userId: string): Promise<ReportPreset[]> {
  const rows = await sql`SELECT preset FROM monthly_report_subscriptions WHERE user_id = ${userId}`;
  return rows.map((r) => r.preset as string).filter(isReportPreset);
}

/**
 * Turn a subscription on or off. A new one is marked as already sent for the
 * month that just ended, so the first email is the NEXT month's report rather
 * than an immediate one nobody asked for.
 */
export async function setSubscription(userId: string, preset: ReportPreset, on: boolean, now = new Date()): Promise<void> {
  if (!on) {
    await sql`DELETE FROM monthly_report_subscriptions WHERE user_id = ${userId} AND preset = ${preset}`;
    return;
  }
  const lastMonth = parseMonth(undefined, now).key;
  await sql`
    INSERT INTO monthly_report_subscriptions (user_id, preset, last_sent_month)
    VALUES (${userId}, ${preset}, ${lastMonth})
    ON CONFLICT (user_id, preset) DO NOTHING
  `;
}

/**
 * Daily job: send each subscriber last month's report once. Runs every day
 * rather than only on the 1st, so a missed day is made up the next morning.
 * A subscriber who is no longer an FGI admin is unsubscribed instead of sent.
 */
export async function runMonthlySubscriptions(now: Date): Promise<{ sent: number; removed: number; failed: number }> {
  const month = parseMonth(undefined, now); // the calendar month that just ended
  const due = (await sql`
    SELECT s.user_id, s.preset, u.email, u.role
    FROM monthly_report_subscriptions s JOIN users u ON u.id = s.user_id
    WHERE s.last_sent_month IS DISTINCT FROM ${month.key}
    LIMIT 40
  `) as Array<{ user_id: string; preset: string; email: string; role: string }>;

  const tally = { sent: 0, removed: 0, failed: 0 };
  for (const s of due) {
    if (s.role !== 'admin' || !isReportPreset(s.preset)) {
      await sql`DELETE FROM monthly_report_subscriptions WHERE user_id = ${s.user_id} AND preset = ${s.preset}`;
      tally.removed += 1;
      continue;
    }
    const preset = REPORT_PRESETS[s.preset];
    let ok = false;
    try {
      ok = await emailMonthlyReport({ window: month, by: preset.by, scope: preset.scope }, s.email, `${preset.label} report`);
    } catch (err) {
      console.error('[monthly-report] scheduled send failed', s.user_id, s.preset, err);
    }
    if (ok) {
      await sql`
        UPDATE monthly_report_subscriptions SET last_sent_month = ${month.key}
        WHERE user_id = ${s.user_id} AND preset = ${s.preset}
      `;
      tally.sent += 1;
    } else {
      tally.failed += 1; // left due — tomorrow's run retries
    }
  }
  return tally;
}
