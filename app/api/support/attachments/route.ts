// =============================================================================
// POST /api/support/attachments — upload one image for a ticket or a reply
// (Jennifer, Monday "ticket images", 11-29-26). Signed-in people only.
//
// The image is uploaded BEFORE the ticket / comment is saved, so it lands as an
// unlinked row owned by the uploader; createTicketAction / addCommentAction
// claim it. The bytes go through this function (not a browser PUT) so there is
// no bucket CORS rule to depend on; the client shrinks large images first and
// the 4 MB cap here stays under Vercel's request limit.
//
// The storage key is never returned — only the row id.
// =============================================================================
import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { getSession } from '@/auth';
import { putObject } from '@/lib/s3';
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TYPES } from '@/lib/support';
import { countPendingAttachments, createAttachment } from '@/lib/support-db';

export const dynamic = 'force-dynamic';

/** The file's real type from its first bytes — the browser's claim is not trusted. */
function sniff(b: Uint8Array): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

export async function POST(request: Request) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });

  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get('file');
    if (f instanceof File) file = f;
  } catch {
    return NextResponse.json({ error: 'That image is too large. Try a smaller one.' }, { status: 413 });
  }
  if (!file) return NextResponse.json({ error: 'No image received.' }, { status: 400 });
  if (file.size === 0 || file.size > ATTACHMENT_MAX_BYTES) {
    return NextResponse.json({ error: 'Images can be up to 4 MB each.' }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  if (!type || !ATTACHMENT_TYPES[type]) {
    return NextResponse.json({ error: 'Only PNG, JPG, GIF or WebP images can be attached.' }, { status: 415 });
  }

  // Throttle: uploads that were never attached to anything.
  if ((await countPendingAttachments(userId)) >= 20) {
    return NextResponse.json({ error: 'Too many images at once — send what you have, then add more.' }, { status: 429 });
  }

  const key = `support/${userId}/${randomUUID()}.${ATTACHMENT_TYPES[type]}`;
  try {
    await putObject(key, bytes, type);
    const filename = file.name ? file.name.replace(/[^\w. -]+/g, '_').slice(0, 120) : null;
    const id = await createAttachment({ userId, s3Key: key, contentType: type, size: bytes.length, filename });
    return NextResponse.json({ id });
  } catch (e) {
    console.error('[support] attachment upload failed', e);
    return NextResponse.json({ error: 'The image could not be saved — please try again.' }, { status: 500 });
  }
}
