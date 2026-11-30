// =============================================================================
// GET /api/support/attachments/<id> — show one ticket image (11-29-26).
//
// Who may see it: an FGI admin; the ticket's submitter (never images on an
// internal note); or the uploader while the image is still unattached (the
// preview before sending). Everyone else gets a 404, so the URL leaks nothing.
// On success: a redirect to a 5-minute signed URL — the storage key itself
// never reaches the browser.
// =============================================================================
import { NextResponse } from 'next/server';
import { getPresignedUrl } from '@/lib/s3';
import { getAttachmentForAccess } from '@/lib/support-db';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

const gone = () => new NextResponse('Not found', { status: 404 });

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return gone();
  const viewer = await getViewer();
  if (!viewer.userId) return gone();

  const att = await getAttachmentForAccess(params.id);
  if (!att) return gone();

  const isAdmin = viewer.role === 'admin';
  const allowed = att.ticket_id === null
    ? att.uploaded_by === viewer.userId
    : !att.deleted && (isAdmin || (att.submitted_by === viewer.userId && !att.internal));
  if (!allowed) return gone();

  const url = await getPresignedUrl(att.s3_key, 300);
  return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'private, no-store' } });
}
