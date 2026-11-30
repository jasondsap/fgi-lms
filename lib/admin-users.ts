// =============================================================================
// Admin: user management queries. SERVER-ONLY (imports lib/db).
// Role/label metadata lives in components/admin/roles.ts (pure, client-safe).
// =============================================================================
import { sql } from '@/lib/db';

export interface AdminUserRow {
  id: string;
  email: string;
  given_name: string | null;
  family_name: string | null;
  organization: string | null;
  state: string | null;
  role: string;
  registered_surface: string | null;
  registration_completed_at: string | null;
  moodle_linked: boolean;
  created_at: string;
}

export async function listUsers(): Promise<AdminUserRow[]> {
  return (await sql`
    SELECT id, email, given_name, family_name, organization, state, role,
           registered_surface, registration_completed_at,
           (moodle_user_id IS NOT NULL) AS moodle_linked, created_at
    FROM users
    ORDER BY created_at DESC
  `) as unknown as AdminUserRow[];
}

export async function countUsers(): Promise<number> {
  const rows = await sql`SELECT count(*)::int AS n FROM users`;
  return (rows[0]?.n as number) ?? 0;
}

/**
 * Delete a user's Neon data (9-1-26). Caller (admin-actions.ts) has already
 * removed the Cognito account. Learner data (roles, progress, bookmarks,
 * events) cascades; evaluation responses are kept anonymized (SET NULL) —
 * they're program-improvement data, not personal records. Support tickets
 * and comments reference users NOT NULL with NO ACTION, so the person's own
 * tickets/comments are deleted explicitly and admin references nulled.
 */
export async function deleteUser(userId: string): Promise<void> {
  await sql`DELETE FROM support_ticket_comments WHERE author_id = ${userId}`;
  await sql`
    DELETE FROM support_ticket_comments WHERE ticket_id IN (
      SELECT id FROM support_tickets WHERE submitted_by = ${userId}
    )`;
  await sql`DELETE FROM support_tickets WHERE submitted_by = ${userId}`;
  await sql`UPDATE support_tickets SET assigned_to = NULL WHERE assigned_to = ${userId}`;
  await sql`UPDATE support_tickets SET deleted_by = NULL WHERE deleted_by = ${userId}`;
  await sql`DELETE FROM users WHERE id = ${userId}`;
}

export async function getUserEmailAndRole(
  userId: string,
): Promise<{ email: string; role: string } | null> {
  const rows = await sql`SELECT email, role FROM users WHERE id = ${userId}`;
  return (rows[0] as { email: string; role: string }) ?? null;
}

/**
 * Values validated by the caller (admin-actions.ts). `adminPortal` is the
 * portal slug a Portal Admin is bound to (users.tenant_id — read by
 * lib/viewer.ts); null clears the binding for every other role.
 */
export async function updateUserAccess(input: {
  userId: string;
  role: string;
  registeredSurface: string | null;
  adminPortal: string | null;
}): Promise<void> {
  await sql`
    UPDATE users SET
      role = ${input.role},
      registered_surface = ${input.registeredSurface},
      tenant_id = (SELECT id FROM tenants WHERE slug = ${input.adminPortal}),
      updated_at = now()
    WHERE id = ${input.userId}
  `;
}

// -----------------------------------------------------------------------------
// Registration details (11-29-26, Jennifer: admins "see, update, change …
// registration information"). Values are validated by the caller
// (components/portal-admin/user-actions.ts), which also decides WHO may edit
// WHOM and keeps the sign-in account's name in step.
// -----------------------------------------------------------------------------

export interface UserDetails {
  givenName: string;
  familyName: string;
  organization: string;
  state: string;
  county: string;
  zip: string;
  /** "I am a…" keys. */
  roles: string[];
  roleOther: string | null;
}

/** The editable fields as they stand, plus what the caller needs to sync other systems. */
export async function getUserDetails(userId: string): Promise<
  (UserDetails & { email: string; accessRole: string; moodleUserId: number | null }) | null
> {
  const rows = await sql`
    SELECT u.email, u.role, u.moodle_user_id, u.given_name, u.family_name, u.organization,
           u.state, u.county, u.zip, u.role_other,
           COALESCE((SELECT array_agg(ur.role ORDER BY ur.role) FROM user_roles ur WHERE ur.user_id = u.id),
                    '{}') AS roles
    FROM users u WHERE u.id = ${userId}
  `;
  const r = rows[0];
  if (!r) return null;
  return {
    email: r.email as string,
    accessRole: r.role as string,
    moodleUserId: (r.moodle_user_id as number) ?? null,
    givenName: (r.given_name as string) ?? '',
    familyName: (r.family_name as string) ?? '',
    organization: (r.organization as string) ?? '',
    state: (r.state as string) ?? '',
    county: (r.county as string) ?? '',
    zip: (r.zip as string) ?? '',
    roles: (r.roles as string[]) ?? [],
    roleOther: (r.role_other as string) ?? null,
  };
}

/**
 * Write the details and leave an audit row (who, when, before → after).
 * Does not touch registration_completed_at, access role or home portal.
 */
export async function updateUserDetails(
  userId: string, before: UserDetails, after: UserDetails, editedBy: string,
): Promise<void> {
  await sql`
    UPDATE users SET
      given_name   = ${after.givenName},
      family_name  = ${after.familyName},
      organization = ${after.organization || null},
      state        = ${after.state || null},
      county       = ${after.county || null},
      zip          = ${after.zip || null},
      role_other   = ${after.roleOther},
      updated_at   = now()
    WHERE id = ${userId}
  `;
  await sql`DELETE FROM user_roles WHERE user_id = ${userId}`;
  for (const role of after.roles) {
    await sql`INSERT INTO user_roles (user_id, role) VALUES (${userId}, ${role}) ON CONFLICT DO NOTHING`;
  }
  try {
    await sql`
      INSERT INTO user_detail_edits (user_id, edited_by, before, after)
      VALUES (${userId}, ${editedBy}, ${JSON.stringify(before)}::jsonb, ${JSON.stringify(after)}::jsonb)
    `;
  } catch (e) {
    // The edit itself stands; a missing audit row is logged, not fatal.
    console.error('[admin-users] audit row not written:', (e as Error).message);
  }
}

export interface UserDetailEdit {
  edited_at: string;
  edited_by: string | null;
  before: UserDetails;
  after: UserDetails;
}

/** Most recent edits to one person's details, newest first. */
export async function listUserDetailEdits(userId: string, limit = 10): Promise<UserDetailEdit[]> {
  try {
    return (await sql`
      SELECT e.edited_at, e.before, e.after,
             COALESCE(NULLIF(CONCAT_WS(' ', u.given_name, u.family_name), ''), u.email) AS edited_by
      FROM user_detail_edits e LEFT JOIN users u ON u.id = e.edited_by
      WHERE e.user_id = ${userId}
      ORDER BY e.edited_at DESC
      LIMIT ${limit}
    `) as unknown as UserDetailEdit[];
  } catch {
    return [];
  }
}
