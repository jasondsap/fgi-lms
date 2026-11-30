// =============================================================================
// Support tickets — queries. SERVER-ONLY: imports lib/db. Constants, types
// and row shapes live in lib/support.ts (pure, client-safe).
// =============================================================================
import { sql } from '@/lib/db';
import type { SupportTicket, SupportTicketComment, TicketAssignee, TicketAttachment } from '@/lib/support';

const TICKET_COLS = `
  t.id, t.submitted_by, t.assigned_to, t.title, t.description, t.category, t.priority,
  t.status, t.page_url, t.browser_info, t.resolution_note,
  t.created_at, t.updated_at,
  trim(coalesce(u.given_name, '') || ' ' || coalesce(u.family_name, '')) AS submitted_by_name,
  u.email AS submitted_by_email,
  u.registered_surface AS submitted_by_surface,
  trim(coalesce(a.given_name, '') || ' ' || coalesce(a.family_name, '')) AS assigned_to_name`;

const TICKET_JOINS = `
  FROM support_tickets t
  JOIN users u ON u.id = t.submitted_by
  LEFT JOIN users a ON a.id = t.assigned_to`;

export async function createTicket(input: {
  userId: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  pageUrl: string | null;
  browserInfo: string | null;
}): Promise<string> {
  const insert = (category: string, title: string) => sql`
    INSERT INTO support_tickets (submitted_by, title, description, category, priority, page_url, browser_info)
    VALUES (${input.userId}, ${title}, ${input.description}, ${category},
            ${input.priority}, ${input.pageUrl}, ${input.browserInfo})
    RETURNING id
  `;
  try {
    const rows = await insert(input.category, input.title);
    return rows[0].id as string;
  } catch (e) {
    // 'feedback' (10-12-26) needs the CHECK constraint widened in Neon
    // (scripts/sql/2026-10-12-private-feedback.sql). Until that runs, a
    // feedback ticket must still land — file it as 'other', flagged in the title.
    if (input.category === 'feedback' && /support_tickets_category_chk/.test(String((e as Error).message))) {
      const rows = await insert('other', `[Feedback] ${input.title}`.slice(0, 200));
      return rows[0].id as string;
    }
    throw e;
  }
}

/** The submitter's own tickets, newest first. */
export async function getMyTickets(userId: string): Promise<SupportTicket[]> {
  return (await sql`
    SELECT t.id, t.title, t.category, t.priority, t.status, t.created_at, t.updated_at,
           (SELECT count(*)::int FROM support_ticket_comments c
             WHERE c.ticket_id = t.id AND c.is_internal = FALSE) AS comment_count
    FROM support_tickets t
    WHERE t.submitted_by = ${userId} AND t.deleted_at IS NULL
    ORDER BY t.created_at DESC
  `) as unknown as SupportTicket[];
}

/**
 * Full queue for the admin page. Optional filters: status, category, and a
 * free-text search (11-29-26, Monday "finish ticket features") over the
 * title, description, resolution note, the submitter's name / email and every
 * comment. Values are bound; the clauses themselves are fixed strings.
 */
export async function getAllTickets(
  filters: { status?: string; category?: string; q?: string } = {},
): Promise<SupportTicket[]> {
  const values: unknown[] = [];
  const bind = (v: unknown) => { values.push(v); return `$${values.length}`; };
  const where = ['t.deleted_at IS NULL'];
  if (filters.status) where.push(`t.status = ${bind(filters.status)}`);
  if (filters.category) where.push(`t.category = ${bind(filters.category)}`);
  const q = (filters.q ?? '').trim();
  if (q) {
    // position() rather than LIKE: a typed % or _ is matched literally.
    const needle = bind(q.toLowerCase());
    const has = (expr: string) => `position(${needle} in lower(${expr})) > 0`;
    where.push(`(
      ${has('t.title')} OR ${has('t.description')} OR ${has(`coalesce(t.resolution_note, '')`)}
      OR ${has('u.email')}
      OR ${has(`coalesce(u.given_name, '') || ' ' || coalesce(u.family_name, '')`)}
      OR EXISTS (SELECT 1 FROM support_ticket_comments sc
                 WHERE sc.ticket_id = t.id AND ${has('sc.body')})
    )`);
  }
  const activeFirst = filters.status
    ? ''
    : `CASE WHEN t.status IN ('open', 'in_progress', 'waiting') THEN 0 ELSE 1 END,`;
  const rows = await sql(
    `SELECT ${TICKET_COLS},
       (SELECT count(*)::int FROM support_ticket_comments c WHERE c.ticket_id = t.id) AS comment_count,
       (SELECT count(*)::int FROM support_ticket_attachments x WHERE x.ticket_id = t.id) AS attachment_count
     ${TICKET_JOINS}
     WHERE ${where.join(' AND ')}
     ORDER BY ${activeFirst} t.created_at DESC`,
    values,
  );
  return rows as unknown as SupportTicket[];
}

/**
 * One ticket, only if this viewer may see it: the submitter or an admin.
 * Returns null otherwise so pages can 404 without leaking existence.
 */
export async function getTicketForViewer(
  ticketId: string,
  viewer: { userId: string; isAdmin: boolean },
): Promise<SupportTicket | null> {
  const rows = (await sql(
    `SELECT ${TICKET_COLS}
     ${TICKET_JOINS}
     WHERE t.id = $1 AND t.deleted_at IS NULL`,
    [ticketId],
  )) as unknown as SupportTicket[];
  const ticket = rows[0];
  if (!ticket) return null;
  if (!viewer.isAdmin && ticket.submitted_by !== viewer.userId) return null;
  return ticket;
}

/** Comments on a ticket; internal notes only reach admins. */
export async function getTicketComments(
  ticketId: string,
  includeInternal: boolean,
): Promise<SupportTicketComment[]> {
  const rows = (await sql`
    SELECT c.id, c.ticket_id, c.author_id, c.body, c.is_internal, c.created_at,
           trim(coalesce(u.given_name, '') || ' ' || coalesce(u.family_name, '')) AS author_name,
           (u.role = 'admin') AS author_is_admin
    FROM support_ticket_comments c JOIN users u ON u.id = c.author_id
    WHERE c.ticket_id = ${ticketId}
    ORDER BY c.created_at ASC
  `) as unknown as SupportTicketComment[];
  return includeInternal ? rows : rows.filter((c) => !c.is_internal);
}

export async function addTicketComment(input: {
  ticketId: string;
  authorId: string;
  body: string;
  isInternal: boolean;
}): Promise<string> {
  const rows = await sql`
    INSERT INTO support_ticket_comments (ticket_id, author_id, body, is_internal)
    VALUES (${input.ticketId}, ${input.authorId}, ${input.body}, ${input.isInternal})
    RETURNING id
  `;
  await sql`UPDATE support_tickets SET updated_at = now() WHERE id = ${input.ticketId}`;
  return rows[0].id as string;
}

// ---- Image attachments (11-29-26) -------------------------------------------
// Uploaded before the ticket / comment exists, so a row starts unlinked and is
// claimed on save — only by the person who uploaded it, and only once.

/** Unlinked uploads by this person in the last hour — the upload route's throttle. */
export async function countPendingAttachments(userId: string): Promise<number> {
  const rows = await sql`
    SELECT count(*)::int AS n FROM support_ticket_attachments
    WHERE uploaded_by = ${userId} AND ticket_id IS NULL AND created_at > now() - interval '1 hour'
  `;
  return (rows[0]?.n as number) ?? 0;
}

export async function createAttachment(input: {
  userId: string; s3Key: string; contentType: string; size: number; filename: string | null;
}): Promise<string> {
  const rows = await sql`
    INSERT INTO support_ticket_attachments (uploaded_by, s3_key, content_type, size_bytes, filename)
    VALUES (${input.userId}, ${input.s3Key}, ${input.contentType}, ${input.size}, ${input.filename})
    RETURNING id
  `;
  return rows[0].id as string;
}

/** Attach this person's own unlinked uploads to a ticket (and comment). Returns how many took. */
export async function claimAttachments(input: {
  ids: string[]; userId: string; ticketId: string; commentId: string | null;
}): Promise<number> {
  if (input.ids.length === 0) return 0;
  const rows = await sql`
    UPDATE support_ticket_attachments
    SET ticket_id = ${input.ticketId}, comment_id = ${input.commentId}
    WHERE id = ANY(${input.ids}::uuid[]) AND uploaded_by = ${input.userId} AND ticket_id IS NULL
    RETURNING id
  `;
  return rows.length;
}

/** A ticket's images, oldest first. Images on internal notes only reach admins. */
export async function getTicketAttachments(
  ticketId: string, includeInternal: boolean,
): Promise<TicketAttachment[]> {
  const rows = (await sql`
    SELECT x.id, x.comment_id, x.filename, coalesce(c.is_internal, FALSE) AS internal
    FROM support_ticket_attachments x
    LEFT JOIN support_ticket_comments c ON c.id = x.comment_id
    WHERE x.ticket_id = ${ticketId}
    ORDER BY x.created_at ASC
  `) as unknown as (TicketAttachment & { internal: boolean })[];
  return rows
    .filter((r) => includeInternal || !r.internal)
    .map((r) => ({ id: r.id, comment_id: r.comment_id, filename: r.filename }));
}

/** One attachment with what the file route needs to decide access. Never sent to a client. */
export async function getAttachmentForAccess(id: string): Promise<{
  s3_key: string; uploaded_by: string; ticket_id: string | null;
  submitted_by: string | null; deleted: boolean; internal: boolean;
} | null> {
  const rows = await sql`
    SELECT x.s3_key, x.uploaded_by, x.ticket_id, t.submitted_by,
           coalesce(t.deleted_at IS NOT NULL, FALSE) AS deleted,
           coalesce(c.is_internal, FALSE) AS internal
    FROM support_ticket_attachments x
    LEFT JOIN support_tickets t ON t.id = x.ticket_id
    LEFT JOIN support_ticket_comments c ON c.id = x.comment_id
    WHERE x.id = ${id}
  `;
  return (rows[0] as never) ?? null;
}

/**
 * Admin: status / priority / assignee / resolution note. Values validated by
 * the caller; the assignee subquery additionally pins assigned_to to actual
 * admins — a non-admin id silently resolves to NULL (unassigned).
 */
export async function updateTicket(input: {
  ticketId: string;
  status: string;
  priority: string;
  assignedTo: string | null;
  resolutionNote: string | null;
}): Promise<void> {
  await sql`
    UPDATE support_tickets SET
      status = ${input.status},
      priority = ${input.priority},
      assigned_to = (SELECT id FROM users WHERE id = ${input.assignedTo}::uuid AND role = 'admin'),
      resolution_note = ${input.resolutionNote},
      updated_at = now()
    WHERE id = ${input.ticketId} AND deleted_at IS NULL
  `;
}

/** Admins who can be assigned tickets, for the triage dropdown. */
export async function getTicketAssignees(): Promise<TicketAssignee[]> {
  const rows = await sql`
    SELECT id,
           coalesce(nullif(trim(coalesce(given_name, '') || ' ' || coalesce(family_name, '')), ''), email) AS name
    FROM users WHERE role = 'admin'
    ORDER BY name
  `;
  return rows as unknown as TicketAssignee[];
}

/** Admin: soft delete — the ticket vanishes from every list but the row stays. */
export async function softDeleteTicket(ticketId: string, deletedBy: string): Promise<void> {
  await sql`
    UPDATE support_tickets SET deleted_at = now(), deleted_by = ${deletedBy}
    WHERE id = ${ticketId} AND deleted_at IS NULL
  `;
}

/** Open-queue badge count for the admin entry point. */
export async function countOpenTickets(): Promise<number> {
  const rows = await sql`
    SELECT count(*)::int AS n FROM support_tickets
    WHERE deleted_at IS NULL AND status IN ('open', 'in_progress', 'waiting')
  `;
  return (rows[0]?.n as number) ?? 0;
}
