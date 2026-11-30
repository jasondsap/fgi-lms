'use client';

/**
 * Ticket images (Jennifer, Monday "ticket images", 11-29-26) — two pieces:
 *
 * - useTicketImages + <ImagePicker>: choose, drop or PASTE images while writing
 *   a ticket or a reply. Each image uploads straight away and shows as a
 *   thumbnail; the caller sends the ids along with the message.
 * - <ImageStrip>: the images on a saved ticket / comment.
 *
 * Large images are shrunk in the browser first (longest side 2000px, JPEG), so
 * a phone photo or a full-screen screenshot fits under the 4 MB upload cap.
 */

import { useCallback, useRef, useState } from 'react';
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_PER_MESSAGE, ATTACHMENT_TYPES } from '@/lib/support';

export interface PickedImage { id: string; name: string }

const src = (id: string) => `/api/support/attachments/${id}`;

/** Shrink when needed. GIFs are left alone (a canvas would drop the animation). */
async function prepare(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { return file; }
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= 2000 && file.size <= 1.5 * 1024 * 1024) { bitmap.close(); return file; }
  const scale = Math.min(1, 2000 / longest);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) { bitmap.close(); return file; }
  ctx.fillStyle = '#ffffff'; // transparent PNG areas become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  return blob ?? file;
}

export function useTicketImages() {
  const [images, setImages] = useState<PickedImage[]>([]);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const count = useRef(0);

  const add = useCallback(async (files: File[]) => {
    const picked = files.filter((f) => f.type.startsWith('image/'));
    if (picked.length === 0) return;
    setError('');
    for (const file of picked) {
      if (count.current >= ATTACHMENT_MAX_PER_MESSAGE) {
        setError(`Up to ${ATTACHMENT_MAX_PER_MESSAGE} images per message.`);
        break;
      }
      if (!ATTACHMENT_TYPES[file.type]) {
        setError('Only PNG, JPG, GIF or WebP images can be attached.');
        continue;
      }
      count.current += 1;
      setUploading((n) => n + 1);
      try {
        const blob = await prepare(file);
        if (blob.size > ATTACHMENT_MAX_BYTES) throw new Error('Images can be up to 4 MB each.');
        const form = new FormData();
        form.append('file', blob, file.name || 'pasted-image.png');
        const res = await fetch('/api/support/attachments', { method: 'POST', body: form });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.id) throw new Error(data.error || 'The image could not be uploaded.');
        setImages((list) => [...list, { id: data.id as string, name: file.name || 'Pasted image' }]);
      } catch (e) {
        count.current -= 1;
        setError((e as Error).message || 'The image could not be uploaded.');
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }, []);

  const remove = useCallback((id: string) => {
    count.current = Math.max(0, count.current - 1);
    setImages((list) => list.filter((i) => i.id !== id));
  }, []);

  const clear = useCallback(() => { count.current = 0; setImages([]); setError(''); }, []);

  /** Put on the textarea: a pasted screenshot becomes an attachment. */
  const onPaste = useCallback((e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return; // ordinary text paste
    e.preventDefault();
    void add(files);
  }, [add]);

  return { images, ids: images.map((i) => i.id), uploading: uploading > 0, error, add, remove, clear, onPaste };
}

export function ImagePicker({ state }: { state: ReturnType<typeof useTicketImages> }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => input.current?.click()}
          style={{
            background: '#fff', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)',
            padding: '6px 12px', fontSize: '13px', fontWeight: 600, fontFamily: 'inherit',
            color: 'var(--text-primary)', cursor: 'pointer',
          }}
        >
          Add image
        </button>
        <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
          {state.uploading ? 'Uploading…' : 'or paste a screenshot into the box above'}
        </span>
        <input
          ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden
          onChange={(e) => { void state.add(Array.from(e.target.files ?? [])); e.target.value = ''; }}
        />
      </div>
      {state.images.length > 0 && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
          {state.images.map((img) => (
            <div key={img.id} style={{ position: 'relative' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src(img.id)} alt={img.name}
                style={{
                  width: '84px', height: '84px', objectFit: 'cover', display: 'block',
                  border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)',
                }}
              />
              <button
                type="button" onClick={() => state.remove(img.id)} aria-label={`Remove ${img.name}`}
                style={{
                  position: 'absolute', top: '-7px', right: '-7px', width: '22px', height: '22px',
                  borderRadius: '50%', border: 'none', background: 'var(--fgi-navy)', color: '#fff',
                  fontSize: '14px', lineHeight: 1, cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      {state.error && (
        <div role="alert" style={{ fontSize: '13px', color: '#8a1c1c', marginTop: '8px' }}>{state.error}</div>
      )}
    </div>
  );
}

/** Images on a saved ticket or comment — thumbnails that open full size in a new tab. */
export function ImageStrip({ images }: { images: { id: string; filename: string | null }[] }) {
  if (images.length === 0) return null;
  return (
    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '12px' }}>
      {images.map((img, i) => (
        <a key={img.id} href={src(img.id)} target="_blank" rel="noopener noreferrer" title="Open full size">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src(img.id)} alt={img.filename || `Attached image ${i + 1}`} loading="lazy"
            style={{
              maxWidth: '220px', maxHeight: '160px', display: 'block',
              border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)',
            }}
          />
        </a>
      ))}
    </div>
  );
}
