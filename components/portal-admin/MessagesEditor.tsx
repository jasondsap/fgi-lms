'use client';

import { useState, useTransition } from 'react';
import WelcomeCards from '@/components/welcome/WelcomeCards';
import {
  COPY_LABELS, COPY_LIMITS, cleanCopy,
  type CopyKey, type RegistrationCopy, type SiteCopy, type WelcomeCard, type WelcomeEmailCopy,
  type WelcomePopupCopy,
} from '@/lib/site-copy';
import {
  previewWelcomeEmailAction, resetCopyAction, saveCopyAction, sendTestWelcomeEmailAction,
} from './messages-actions';

/**
 * The pop-up / welcome-email editor for ONE surface (11-29-26). Each message
 * is its own card with its own Save: nothing is shared between them, and
 * nothing is saved until Save is pressed. "Restore original wording" puts
 * back the text the site shipped with.
 *
 * Plain text throughout — no formatting codes. Lists are typed one item per
 * line. The server cleans and re-checks everything (messages-actions.ts).
 */

export interface MessageState<K extends CopyKey> {
  value: SiteCopy[K];
  customized: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

const LABEL: React.CSSProperties = {
  display: 'block', fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px',
};
const FIELD: React.CSSProperties = {
  width: '100%', padding: '9px 11px', fontSize: '14px', fontFamily: 'inherit', lineHeight: 1.5,
  border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: '#ffffff',
  color: 'var(--text-primary)',
};
const HINT: React.CSSProperties = { fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px' };
const ROW: React.CSSProperties = { marginBottom: '14px' };
const BOX: React.CSSProperties = {
  background: 'var(--card-bg)', border: '1px solid var(--border-color)',
  borderRadius: 'var(--radius-md)', padding: '20px 22px', marginBottom: '20px',
};
const GHOST: React.CSSProperties = {
  background: '#ffffff', border: '1px solid var(--border-color)', borderRadius: '999px',
  padding: '7px 16px', fontSize: '13px', fontWeight: 600, fontFamily: 'inherit',
  color: 'var(--text-secondary)', cursor: 'pointer',
};

const toLines = (items: string[]) => items.join('\n');
const fromLines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

type Note = { kind: 'ok' | 'error'; text: string } | null;

/** Heading, status line, the fields, then Save / Restore / extras. */
function MessageCard<K extends CopyKey>({
  portal, k, accent, state, draft, setDraft, children, extras,
}: {
  portal: string;
  k: K;
  accent: string;
  state: MessageState<K>;
  draft: SiteCopy[K];
  setDraft: (v: SiteCopy[K]) => void;
  children: React.ReactNode;
  extras?: (note: (n: Note) => void) => React.ReactNode;
}) {
  const [saved, setSaved] = useState(state);
  const [note, setNote] = useState<Note>(null);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.value);

  const save = () => start(async () => {
    setNote(null);
    const res = await saveCopyAction(portal, k, draft);
    if (!res.ok) { setNote({ kind: 'error', text: res.error }); return; }
    const value = res.value as SiteCopy[K];
    setDraft(value);
    setSaved({ value, customized: true, updatedAt: new Date().toISOString(), updatedBy: 'you' });
    setNote({ kind: 'ok', text: k === 'welcome_email' ? 'Saved. New accounts get this email from now on.' : 'Saved. It is live now.' });
  });

  const restore = () => {
    if (!window.confirm('Put back the original wording for this message? Your saved changes to it will be removed.')) return;
    start(async () => {
      setNote(null);
      const res = await resetCopyAction(portal, k);
      if (!res.ok) { setNote({ kind: 'error', text: res.error }); return; }
      const value = res.value as SiteCopy[K];
      setDraft(value);
      setSaved({ value, customized: false, updatedAt: null, updatedBy: null });
      setNote({ kind: 'ok', text: 'The original wording is back.' });
    });
  };

  return (
    <section style={BOX} aria-labelledby={`msg-${k}`}>
      <h2 id={`msg-${k}`} style={{ fontSize: '19px', fontWeight: 700, color: accent, margin: '0 0 2px' }}>
        {COPY_LABELS[k].title}
      </h2>
      <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', margin: '0 0 4px' }}>{COPY_LABELS[k].when}</p>
      <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '0 0 16px' }}>
        {saved.customized
          ? `Changed${saved.updatedAt ? ` ${fmtWhen(saved.updatedAt)}` : ''}${saved.updatedBy ? ` by ${saved.updatedBy}` : ''}.`
          : 'Using the original wording.'}
      </p>

      {children}

      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginTop: '6px' }}>
        <button
          type="button" onClick={save} disabled={pending || !dirty}
          style={{
            background: accent, color: '#ffffff', border: 'none', borderRadius: '999px',
            padding: '9px 24px', fontSize: '14px', fontWeight: 700, fontFamily: 'inherit',
            cursor: pending || !dirty ? 'default' : 'pointer', opacity: pending || !dirty ? 0.5 : 1,
          }}
        >
          {pending ? 'Saving…' : 'Save'}
        </button>
        {extras?.(setNote)}
        {saved.customized && (
          <button type="button" onClick={restore} disabled={pending} style={GHOST}>
            Restore original wording
          </button>
        )}
        {dirty && !pending && (
          <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>Unsaved changes</span>
        )}
      </div>
      {note && (
        <div
          role={note.kind === 'error' ? 'alert' : 'status'}
          style={{
            marginTop: '12px', fontSize: '13.5px', borderRadius: 'var(--radius-sm)', padding: '8px 12px',
            background: note.kind === 'error' ? '#fdecec' : '#eef6ee',
            border: `1px solid ${note.kind === 'error' ? '#f2c4c0' : '#cfe6cf'}`,
            color: note.kind === 'error' ? '#8f1d16' : '#1e5a2a',
          }}
        >
          {note.text}
        </div>
      )}
    </section>
  );
}

export default function MessagesEditor({
  portal, accent, registration, welcome, welcomeEmail,
}: {
  portal: string;
  accent: string;
  registration: MessageState<'registration'>;
  welcome: MessageState<'welcome'>;
  welcomeEmail: MessageState<'welcome_email'>;
}) {
  const [reg, setReg] = useState<RegistrationCopy>(registration.value);
  const [pop, setPop] = useState<WelcomePopupCopy>(welcome.value);
  const [mail, setMail] = useState<WelcomeEmailCopy>(welcomeEmail.value);
  // Bullets are edited as text, one per line; kept beside the cards so a
  // half-typed line (or a blank one) is not thrown away mid-edit.
  const [bulletText, setBulletText] = useState<string[]>(welcome.value.cards.map((c) => toLines(c.bullets)));
  const [tipText, setTipText] = useState(toLines(welcomeEmail.value.tips));

  const [previewCards, setPreviewCards] = useState<WelcomeCard[] | null>(null);
  const [emailPreview, setEmailPreview] = useState<{ subject: string; html: string } | null>(null);
  const [busy, startBusy] = useTransition();

  const setCard = (i: number, patch: Partial<WelcomeCard>) =>
    setPop({ cards: pop.cards.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const setBullets = (i: number, textValue: string) => {
    setBulletText(bulletText.map((t, j) => (j === i ? textValue : t)));
    setCard(i, { bullets: fromLines(textValue) });
  };
  const moveCard = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= pop.cards.length) return;
    const cards = [...pop.cards]; [cards[i], cards[j]] = [cards[j], cards[i]];
    const texts = [...bulletText]; [texts[i], texts[j]] = [texts[j], texts[i]];
    setPop({ cards }); setBulletText(texts);
  };
  const removeCard = (i: number) => {
    setPop({ cards: pop.cards.filter((_, j) => j !== i) });
    setBulletText(bulletText.filter((_, j) => j !== i));
  };
  const addCard = () => {
    setPop({ cards: [...pop.cards, { title: '', intro: '', bullets: [], outro: '' }] });
    setBulletText([...bulletText, '']);
  };
  // After Save / Restore the server's cleaned value replaces the draft — keep
  // the line-per-item text boxes in step with it.
  const adoptPop = (v: WelcomePopupCopy) => { setPop(v); setBulletText(v.cards.map((c) => toLines(c.bullets))); };
  const adoptMail = (v: WelcomeEmailCopy) => { setMail(v); setTipText(toLines(v.tips)); };

  return (
    <>
      {/* ---- Registration pop-up ---- */}
      <MessageCard portal={portal} k="registration" accent={accent} state={registration} draft={reg} setDraft={setReg}>
        <div style={ROW}>
          <label style={LABEL} htmlFor="reg-title">Heading</label>
          <input
            id="reg-title" style={FIELD} value={reg.title} maxLength={COPY_LIMITS.title}
            onChange={(e) => setReg({ ...reg, title: e.target.value })}
          />
        </div>
        <div style={ROW}>
          <label style={LABEL} htmlFor="reg-intro">Text under the heading</label>
          <textarea
            id="reg-intro" rows={3} style={FIELD} value={reg.intro} maxLength={COPY_LIMITS.paragraph}
            onChange={(e) => setReg({ ...reg, intro: e.target.value })}
          />
          <div style={HINT}>The form’s questions themselves are not changed here.</div>
        </div>
      </MessageCard>

      {/* ---- Welcome pop-up ---- */}
      <MessageCard
        portal={portal} k="welcome" accent={accent} state={welcome} draft={pop} setDraft={adoptPop}
        extras={(note) => (
          <button
            type="button" style={GHOST}
            onClick={() => {
              const cleaned = cleanCopy('welcome', pop);
              if (!cleaned.ok) { note({ kind: 'error', text: cleaned.error }); return; }
              note(null);
              setPreviewCards(cleaned.value.cards);
            }}
          >
            Preview pop-up
          </button>
        )}
      >
        <p style={{ ...HINT, margin: '0 0 12px' }}>
          People click through these cards in order. Up to {COPY_LIMITS.cards} cards.
        </p>
        {pop.cards.map((card, i) => (
          <fieldset
            key={i}
            style={{
              border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)',
              padding: '14px 16px 4px', margin: '0 0 14px', background: '#ffffff',
            }}
          >
            <legend style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-secondary)', padding: '0 6px' }}>
              Card {i + 1} of {pop.cards.length}
            </legend>
            <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', margin: '-4px 0 8px', flexWrap: 'wrap' }}>
              <button type="button" style={GHOST} onClick={() => moveCard(i, -1)} disabled={i === 0}>Move up</button>
              <button type="button" style={GHOST} onClick={() => moveCard(i, 1)} disabled={i === pop.cards.length - 1}>Move down</button>
              <button type="button" style={GHOST} onClick={() => removeCard(i)} disabled={pop.cards.length === 1}>Remove card</button>
            </div>
            <div style={ROW}>
              <label style={LABEL} htmlFor={`card-${i}-title`}>Heading</label>
              <input
                id={`card-${i}-title`} style={FIELD} value={card.title} maxLength={COPY_LIMITS.title}
                onChange={(e) => setCard(i, { title: e.target.value })}
              />
            </div>
            <div style={ROW}>
              <label style={LABEL} htmlFor={`card-${i}-intro`}>Opening paragraph <span style={{ fontWeight: 400 }}>(optional)</span></label>
              <textarea
                id={`card-${i}-intro`} rows={3} style={FIELD} value={card.intro} maxLength={COPY_LIMITS.paragraph}
                onChange={(e) => setCard(i, { intro: e.target.value })}
              />
            </div>
            <div style={ROW}>
              <label style={LABEL} htmlFor={`card-${i}-bullets`}>Bullet points <span style={{ fontWeight: 400 }}>(optional)</span></label>
              <textarea
                id={`card-${i}-bullets`} rows={4} style={FIELD} value={bulletText[i] ?? ''}
                onChange={(e) => setBullets(i, e.target.value)}
              />
              <div style={HINT}>One bullet per line, up to {COPY_LIMITS.bullets}.</div>
            </div>
            <div style={ROW}>
              <label style={LABEL} htmlFor={`card-${i}-outro`}>Closing paragraph <span style={{ fontWeight: 400 }}>(optional)</span></label>
              <textarea
                id={`card-${i}-outro`} rows={2} style={FIELD} value={card.outro} maxLength={COPY_LIMITS.paragraph}
                onChange={(e) => setCard(i, { outro: e.target.value })}
              />
            </div>
          </fieldset>
        ))}
        {pop.cards.length < COPY_LIMITS.cards && (
          <div style={ROW}>
            <button type="button" style={GHOST} onClick={addCard}>Add a card</button>
          </div>
        )}
      </MessageCard>

      {/* ---- Welcome email ---- */}
      <MessageCard
        portal={portal} k="welcome_email" accent={accent} state={welcomeEmail} draft={mail} setDraft={adoptMail}
        extras={(note) => (
          <>
            <button
              type="button" style={GHOST} disabled={busy}
              onClick={() => startBusy(async () => {
                const res = await previewWelcomeEmailAction(portal, mail);
                if (!res.ok) { note({ kind: 'error', text: res.error }); return; }
                note(null);
                setEmailPreview({ subject: res.subject, html: res.html });
              })}
            >
              Preview email
            </button>
            <button
              type="button" style={GHOST} disabled={busy}
              onClick={() => startBusy(async () => {
                const res = await sendTestWelcomeEmailAction(portal, mail);
                note(res.ok
                  ? { kind: 'ok', text: `Test sent to ${res.to}. It uses the wording in this form, saved or not.` }
                  : { kind: 'error', text: res.error });
              })}
            >
              Send me a test
            </button>
          </>
        )}
      >
        <p style={{ ...HINT, margin: '0 0 12px' }}>
          The email always opens with “Hi” and the person’s first name, and always includes their direct link.
          The section headings (Your Direct Link, Navigate Your Resources, Need Help?) are fixed.
        </p>
        <div style={ROW}>
          <label style={LABEL} htmlFor="mail-subject">Subject line</label>
          <input
            id="mail-subject" style={FIELD} value={mail.subject} maxLength={COPY_LIMITS.subject}
            onChange={(e) => setMail({ ...mail, subject: e.target.value })}
          />
        </div>
        <div style={ROW}>
          <label style={LABEL} htmlFor="mail-heading">Heading <span style={{ fontWeight: 400 }}>(optional)</span></label>
          <input
            id="mail-heading" style={FIELD} value={mail.heading} maxLength={COPY_LIMITS.title}
            onChange={(e) => setMail({ ...mail, heading: e.target.value })}
          />
        </div>
        <div style={ROW}>
          <label style={LABEL} htmlFor="mail-opening">Opening paragraph</label>
          <textarea
            id="mail-opening" rows={3} style={FIELD} value={mail.opening} maxLength={COPY_LIMITS.paragraph}
            onChange={(e) => setMail({ ...mail, opening: e.target.value })}
          />
        </div>
        <div style={ROW}>
          <label style={LABEL} htmlFor="mail-tips">Tips under “Navigate Your Resources”</label>
          <textarea
            id="mail-tips" rows={6} style={FIELD} value={tipText}
            onChange={(e) => { setTipText(e.target.value); setMail({ ...mail, tips: fromLines(e.target.value) }); }}
          />
          <div style={HINT}>One tip per line, up to {COPY_LIMITS.tips}. Leave empty to drop the section.</div>
        </div>
        <div style={ROW}>
          <label style={LABEL} htmlFor="mail-help">Text under “Need Help?”</label>
          <textarea
            id="mail-help" rows={3} style={FIELD} value={mail.help} maxLength={COPY_LIMITS.paragraph}
            onChange={(e) => setMail({ ...mail, help: e.target.value })}
          />
          <div style={HINT}>Email addresses become links. Leave empty to drop the section.</div>
        </div>
        <div style={ROW}>
          <label style={LABEL} htmlFor="mail-signoff">Closing line <span style={{ fontWeight: 400 }}>(optional)</span></label>
          <input
            id="mail-signoff" style={FIELD} value={mail.signoff} maxLength={COPY_LIMITS.signoff}
            onChange={(e) => setMail({ ...mail, signoff: e.target.value })}
          />
        </div>
      </MessageCard>

      {previewCards && (
        <WelcomeCards cards={previewCards} preview onClose={() => setPreviewCards(null)} />
      )}

      {emailPreview && (
        <div
          role="dialog" aria-modal="true" aria-label="Welcome email preview"
          onClick={() => setEmailPreview(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(22, 61, 91, 0.7)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff', borderRadius: 'var(--radius-lg)', width: '100%', maxWidth: '680px',
              maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden',
              boxShadow: '0 14px 44px rgba(0,0,0,0.3)',
            }}
          >
            <div style={{
              padding: '14px 18px', borderBottom: '1px solid var(--border-color)',
              display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px',
            }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
                  Subject
                </div>
                <div style={{ fontSize: '15px', fontWeight: 700 }}>{emailPreview.subject}</div>
              </div>
              <button type="button" onClick={() => setEmailPreview(null)} style={GHOST}>Close</button>
            </div>
            {/* The email's own HTML, isolated in a sandboxed frame. */}
            <iframe
              title="Welcome email preview" sandbox="" srcDoc={emailPreview.html}
              style={{ border: 'none', width: '100%', height: '70vh', background: '#ffffff' }}
            />
          </div>
        </div>
      )}
    </>
  );
}
