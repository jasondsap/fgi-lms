'use server';
// =============================================================================
// Server actions for the pop-up / welcome-email editor (11-29-26, Jennifer:
// "all admins need access to see, update, change all pop-ups"). Module-level
// (never inline closures — see components/layout/auth-actions.ts).
//
// Who may edit which surface is canAdminPortal(): FGI admins any surface, a
// Portal Admin only the portal they are bound to. The portal slug arrives
// from the client, so it is re-checked here on every call — never trusted.
// =============================================================================
import { revalidatePath } from 'next/cache';
import { notifyWelcomeTest, welcomeEmail } from '@/lib/notify';
import { getPortalSurface } from '@/lib/portal-surfaces';
import {
  COPY_KEYS, COPY_SURFACES, cleanCopy, defaultCopy, type CopyKey, type CopySurface, type SiteCopy,
} from '@/lib/site-copy';
import { resetCopy, saveCopy } from '@/lib/site-copy-db';
import { getUserById } from '@/lib/users';
import { canAdminPortal, getViewer } from '@/lib/viewer';

type Fail = { ok: false; error: string };

async function gate(portal: string): Promise<{ surface: CopySurface; userId: string } | null> {
  if (!(COPY_SURFACES as readonly string[]).includes(portal)) return null;
  const viewer = await getViewer();
  if (!viewer.userId || !canAdminPortal(viewer, portal)) return null;
  return { surface: portal as CopySurface, userId: viewer.userId };
}

const isKey = (k: string): k is CopyKey => (COPY_KEYS as string[]).includes(k);

function refresh(surface: CopySurface) {
  const base = getPortalSurface(surface)?.adminBase;
  if (base) revalidatePath(`${base}/messages`);
}

export async function saveCopyAction(
  portal: string, key: string, raw: unknown,
): Promise<{ ok: true; value: SiteCopy[CopyKey] } | Fail> {
  const who = await gate(portal);
  if (!who || !isKey(key)) return { ok: false, error: 'Not allowed.' };
  const cleaned = cleanCopy(key, raw);
  if (!cleaned.ok) return cleaned;
  try {
    await saveCopy(who.surface, key, cleaned.value, who.userId);
  } catch (e) {
    console.error('saveCopyAction failed', e);
    return { ok: false, error: 'Could not save. Nothing was changed — please try again.' };
  }
  refresh(who.surface);
  return { ok: true, value: cleaned.value };
}

/** Back to the wording the site shipped with. */
export async function resetCopyAction(
  portal: string, key: string,
): Promise<{ ok: true; value: SiteCopy[CopyKey] } | Fail> {
  const who = await gate(portal);
  if (!who || !isKey(key)) return { ok: false, error: 'Not allowed.' };
  try {
    await resetCopy(who.surface, key);
  } catch (e) {
    console.error('resetCopyAction failed', e);
    return { ok: false, error: 'Could not restore the original wording — please try again.' };
  }
  refresh(who.surface);
  return { ok: true, value: defaultCopy(who.surface)[key] };
}

/** The welcome email as it would be sent, from the wording in the form (saved or not). */
export async function previewWelcomeEmailAction(
  portal: string, raw: unknown,
): Promise<{ ok: true; subject: string; html: string } | Fail> {
  const who = await gate(portal);
  if (!who) return { ok: false, error: 'Not allowed.' };
  const cleaned = cleanCopy('welcome_email', raw);
  if (!cleaned.ok) return cleaned;
  return { ok: true, ...welcomeEmail({ firstName: 'Jordan', surface: who.surface, copy: cleaned.value }) };
}

/** Send that same email to the admin's own address — and only there. */
export async function sendTestWelcomeEmailAction(
  portal: string, raw: unknown,
): Promise<{ ok: true; to: string } | Fail> {
  const who = await gate(portal);
  if (!who) return { ok: false, error: 'Not allowed.' };
  const cleaned = cleanCopy('welcome_email', raw);
  if (!cleaned.ok) return cleaned;
  const me = await getUserById(who.userId);
  if (!me?.email) return { ok: false, error: 'Your account has no email address on file.' };
  const sent = await notifyWelcomeTest({
    toEmail: me.email, firstName: me.given_name || 'there', surface: who.surface, copy: cleaned.value,
  });
  return sent
    ? { ok: true, to: me.email }
    : { ok: false, error: 'The test email could not be sent. Use Preview to check the wording instead.' };
}
