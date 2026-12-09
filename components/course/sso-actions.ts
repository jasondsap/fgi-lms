'use server';

// Module-level server action for the course player (12-8-26, Tramara's
// ticket "Logging in"). Deliberately not an inline 'use server' closure —
// closure capture broke in the production build once before.

import { getSession } from '@/auth';
import { getUserById } from '@/lib/users';
import { getUserKeyLoginUrl, moodleEnabled } from '@/lib/moodle';

export type MoodleLoginResult =
  | { ok: true; url: string }
  | { ok: false; reason: 'signed_out' | 'error' };

/**
 * A fresh one-time Moodle sign-in link for the signed-in learner, landing on
 * `wantsUrl` (the activity they were on).
 *
 * The link the player page is rendered with works once and for 60 seconds.
 * The player asks for a new one here when that link has gone stale before it
 * could be used, or when Moodle reports the learner is no longer signed in —
 * so the learner never meets Moodle's own login form, which their Learning
 * Center password does not open.
 *
 * `wantsUrl` comes from the browser, so it is only honoured when it points at
 * our Moodle; anything else falls back to Moodle's front page.
 */
export async function refreshMoodleLogin(wantsUrl: string): Promise<MoodleLoginResult> {
  if (!moodleEnabled) return { ok: false, reason: 'error' };
  const session = await getSession();
  if (!session?.user?.id) return { ok: false, reason: 'signed_out' };
  const user = await getUserById(session.user.id);
  if (!user) return { ok: false, reason: 'signed_out' };

  let target: string | undefined;
  try {
    const base = new URL(process.env.MOODLE_BASE_URL!);
    const wanted = new URL(wantsUrl);
    if (wanted.origin === base.origin) target = wanted.toString();
  } catch {
    target = undefined;
  }

  try {
    return { ok: true, url: await getUserKeyLoginUrl(user.email, target) };
  } catch (e) {
    console.error('Moodle SSO refresh failed:', e);
    return { ok: false, reason: 'error' };
  }
}
