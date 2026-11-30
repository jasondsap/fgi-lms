'use server';
// =============================================================================
// Server action: correct a person's registration details (11-29-26, Jennifer:
// "all admins need access to see, update, change … registration information";
// Jason: Portal Admins too, their own portal only). Module-level (never an
// inline closure — see components/layout/auth-actions.ts).
//
// Who may edit whom, decided here and nowhere else:
// - An FGI admin: anyone, through whichever portal the person belongs to.
// - A Portal Admin: only people registered on the portal they are bound to
//   (canAdminPortal + getPortalUser, the same boundary as the report pages),
//   and never an FGI admin or FGI staff account.
// The portal slug and user id come from the client and are re-checked.
//
// Not editable here: email (it is the sign-in name), access role and home
// portal (/admin/users, FGI admins only).
// =============================================================================
import { revalidatePath } from 'next/cache';
import { getUserDetails, updateUserDetails, type UserDetails } from '@/lib/admin-users';
import { updateCognitoName } from '@/lib/cognito';
import { moodleEnabled, updateMoodleUserName } from '@/lib/moodle';
import { getPortalUser } from '@/lib/portal-admin';
import { getPortalSurface } from '@/lib/portal-surfaces';
import { canAdminPortal, getViewer } from '@/lib/viewer';
import { USER_ROLE_LABELS, US_STATES } from '@/types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ROLES = new Set(Object.keys(USER_ROLE_LABELS));
const VALID_STATES = new Set(US_STATES.map((s) => s.code));

export interface UserDetailsInput {
  givenName: string;
  familyName: string;
  organization: string;
  state: string;
  county: string;
  zip: string;
  roles: string[];
  roleOther: string;
}

export type UpdateDetailsResult =
  | { ok: true; /** Something saved, but a linked system did not follow. */ warning?: string }
  | { ok: false; error: string };

const line = (v: unknown, max: number) =>
  (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);

export async function updateUserDetailsAction(
  portal: string, userId: string, input: UserDetailsInput,
): Promise<UpdateDetailsResult> {
  const viewer = await getViewer();
  const surface = getPortalSurface(portal);
  if (!viewer.userId || !surface || !UUID.test(userId) || !canAdminPortal(viewer, surface.slug)) {
    return { ok: false, error: 'Not allowed.' };
  }
  // Resolves only accounts that belong to THIS portal.
  if (!(await getPortalUser(surface.slug, userId))) return { ok: false, error: 'Not allowed.' };

  const current = await getUserDetails(userId);
  if (!current) return { ok: false, error: 'Account not found.' };
  if (viewer.role !== 'admin' && (current.accessRole === 'admin' || current.accessRole === 'staff')) {
    return { ok: false, error: 'Fletcher Group staff accounts can only be changed by a Fletcher Group admin.' };
  }

  const roles = [...new Set((Array.isArray(input.roles) ? input.roles : []).filter((r) => VALID_ROLES.has(r)))];
  const after: UserDetails = {
    givenName: line(input.givenName, 80),
    familyName: line(input.familyName, 80),
    organization: line(input.organization, 200),
    state: typeof input.state === 'string' ? input.state : '',
    county: line(input.county, 100),
    zip: line(input.zip, 10),
    roles,
    roleOther: roles.includes('other') ? (line(input.roleOther, 200) || null) : null,
  };
  if (!after.givenName || !after.familyName) return { ok: false, error: 'Enter a first and last name.' };
  if (after.state && !VALID_STATES.has(after.state)) return { ok: false, error: 'Choose a state from the list.' };
  if (after.zip && !/^[0-9]{5}(-[0-9]{4})?$/.test(after.zip)) {
    return { ok: false, error: 'Enter the zip code as 5 digits (or ZIP+4).' };
  }

  const before: UserDetails = {
    givenName: current.givenName, familyName: current.familyName, organization: current.organization,
    state: current.state, county: current.county, zip: current.zip,
    roles: current.roles, roleOther: current.roleOther,
  };
  if (JSON.stringify(before) === JSON.stringify(after)) return { ok: true };

  // Name first, on the sign-in account: every sign-in copies the name from
  // there back into `users`, so a Neon-only fix would silently revert. If the
  // sign-in account can't be updated, nothing is changed.
  const nameChanged = before.givenName !== after.givenName || before.familyName !== after.familyName;
  if (nameChanged) {
    try {
      await updateCognitoName(current.email, after.givenName, after.familyName);
    } catch (e) {
      console.error('updateUserDetailsAction: Cognito name update failed', e);
      return { ok: false, error: 'Could not update the name on the sign-in account. Nothing was changed — try again.' };
    }
  }

  try {
    await updateUserDetails(userId, before, after, viewer.userId);
  } catch (e) {
    console.error('updateUserDetailsAction: Neon write failed', e);
    return { ok: false, error: 'Could not save the changes — please try again.' };
  }

  // Course records / certificates carry the name from the LMS account.
  let warning: string | undefined;
  if (nameChanged && current.moodleUserId) {
    try {
      if (!moodleEnabled) throw new Error('Moodle not configured');
      await updateMoodleUserName(current.moodleUserId, after.givenName, after.familyName);
    } catch (e) {
      console.error('updateUserDetailsAction: Moodle name update failed', e);
      warning = 'Saved. The name on this person’s course records and certificates could not be updated '
        + 'automatically — contact Learning Center Support to have it corrected there.';
    }
  }

  revalidatePath(`${surface.adminBase}/user/${userId}`);
  revalidatePath(surface.adminBase);
  return { ok: true, warning };
}
