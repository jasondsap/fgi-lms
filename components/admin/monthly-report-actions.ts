'use server';
// =============================================================================
// Server actions for the monthly report's email controls (11-29-26).
// Module-level (never an inline closure — see components/layout/auth-actions.ts).
// FGI admins only, re-checked here; the recipient is always the caller's own
// account email, read from the database rather than taken from the client.
// =============================================================================
import { sql } from '@/lib/db';
import { isReportPreset, parseReportRequest } from '@/lib/monthly-report';
import { emailMonthlyReport, setSubscription } from '@/lib/monthly-report-mail';
import { emailEnabled } from '@/lib/notify';
import { getViewer } from '@/lib/viewer';

async function adminEmail(): Promise<{ userId: string; email: string } | null> {
  const viewer = await getViewer();
  if (viewer.role !== 'admin' || !viewer.userId) return null;
  const rows = await sql`SELECT email FROM users WHERE id = ${viewer.userId} AND role = 'admin'`;
  const email = rows[0]?.email as string | undefined;
  return email ? { userId: viewer.userId, email } : null;
}

/** Email the report described by the page's own query string to the caller. */
export async function emailMonthlyReportAction(
  query: string,
): Promise<{ ok: true; to: string } | { error: string }> {
  const me = await adminEmail();
  if (!me) return { error: 'Not allowed.' };
  if (!emailEnabled) return { error: 'Email is not set up on this site.' };
  const req = parseReportRequest(Object.fromEntries(new URLSearchParams(String(query ?? '').slice(0, 300)).entries()));
  try {
    const ok = await emailMonthlyReport(req, me.email);
    return ok ? { ok: true, to: me.email } : { error: 'The email could not be sent — please try again.' };
  } catch (e) {
    console.error('emailMonthlyReportAction', e);
    return { error: 'The report could not be built — please try again.' };
  }
}

/** Subscribe / unsubscribe the caller to a standing monthly report. */
export async function setMonthlySubscriptionAction(
  preset: string, on: boolean,
): Promise<{ ok: true } | { error: string }> {
  const me = await adminEmail();
  if (!me || !isReportPreset(preset)) return { error: 'Not allowed.' };
  try {
    await setSubscription(me.userId, preset, Boolean(on));
    return { ok: true };
  } catch (e) {
    console.error('setMonthlySubscriptionAction', e);
    return { error: 'That could not be saved — please try again.' };
  }
}
