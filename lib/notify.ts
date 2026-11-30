// =============================================================================
// Email notifications via Resend (Jason, 8-31-26). SERVER-ONLY.
// =============================================================================
//
// Plain fetch against the Resend REST API — no SDK dependency. Configured by
// RESEND_API_KEY + RESEND_FROM_EMAIL (in .env.local and Vercel); silently a
// no-op when they're absent so local/dev environments without keys still work.
//
// Every send is best-effort: callers must never let a mail failure break the
// user action it decorates (a lost email is recoverable in-app; a lost ticket
// is not).

/** Who hears about new support tickets. Jennifer (burn-down 9-28): the
    LC@ shared inbox, not her own address. Jason stays on copy for now. */
import { defaultCopy, surfaceLink, type CopySurface, type WelcomeEmailCopy } from '@/lib/site-copy';
import { getCopy } from '@/lib/site-copy-db';

export const TICKET_NOTIFY_TO = ['jason@made180.com', 'LC@fletchergroup.org'];

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://fgilearn.org';

export const emailEnabled = Boolean(
  process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL,
);

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Low-level send. Returns true on success; logs and returns false otherwise. */
export async function sendEmail(input: {
  to: string[];
  subject: string;
  html: string;
  /** Files to attach — `content` is base64 (scheduled Portal Admin reports, 9-19-26). */
  attachments?: Array<{ filename: string; content: string }>;
}): Promise<boolean> {
  if (!emailEnabled) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL,
        to: input.to,
        subject: input.subject,
        html: input.html,
        ...(input.attachments?.length ? { attachments: input.attachments } : {}),
      }),
    });
    if (!res.ok) {
      console.error('[notify] resend refused:', res.status, (await res.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error('[notify] send failed:', err);
    return false;
  }
}

/**
 * Welcome email, one per surface (Jennifer's "registration pop-ups and welcome
 * emails 9-4-26" doc). Sent to every new registration by registerAction; the
 * portal versions double as the "here is your link" note for people who
 * registered on fgilearn.org and chose their state portal instead.
 *
 * 11-29-26: the wording is editable per surface (/<portal>/admin/messages).
 * It comes from lib/site-copy.ts — the built-in text there is this email as
 * it was — and notifyWelcome loads whatever an admin has saved.
 */
export type WelcomeSurface = CopySurface;

/** Escape, then turn bare email addresses into mailto links. */
function escWithMailLinks(s: string): string {
  return esc(s).replace(
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    (m) => `<a href="mailto:${m}" style="color: #0e72a2;">${m}</a>`,
  );
}

/**
 * Renders the welcome email body. `copy` is the surface's wording; omitted,
 * the built-in wording is used (scripts/preview-welcome-emails.ts).
 */
export function welcomeEmail(input: {
  firstName: string;
  surface: WelcomeSurface;
  /** True when the person registered on fgilearn.org and chose the state portal. */
  switchedToPortal?: boolean;
  copy?: WelcomeEmailCopy;
}): { subject: string; html: string } {
  const c = input.copy ?? defaultCopy(input.surface).welcome_email;
  const link = surfaceLink(input.surface);
  const h3 = 'margin: 18px 0 6px; font-size: 15px; color: #163d5b;';
  const p = 'margin: 0 0 12px; font-size: 14px;';
  const para = (t: string) => escWithMailLinks(t).split('\n').join('<br>');
  const tips = c.tips.map((t) => `<li style="margin: 0 0 6px;">${esc(t)}</li>`).join('');
  const switched = input.switchedToPortal
    ? `<p style="${p} color: #5f6e7c;">You registered on fgilearn.org and chose your state portal &mdash; same email, same password, just use this link from now on.</p>`
    : '';
  return {
    subject: c.subject,
    html: `
    <div style="font-family: 'Open Sans', Arial, sans-serif; color: #1d2b38; line-height: 1.6; max-width: 560px;">
      <p style="${p}">Hi ${esc(input.firstName)},</p>
      ${c.heading ? `<h2 style="margin: 0 0 10px; font-size: 19px; color: #163d5b;">${esc(c.heading)}</h2>` : ''}
      <p style="${p}">${para(c.opening)}</p>

      <h3 style="${h3}">Your Direct Link</h3>
      <p style="${p}">Be sure to bookmark this link for easy access:
        <a href="${BASE_URL}${link.path}" style="color: #0e72a2; font-weight: 600;">${esc(link.label)}</a></p>
      ${switched}

      ${tips ? `<h3 style="${h3}">Navigate Your Resources</h3>
      <ul style="margin: 0 0 12px; padding-left: 20px; font-size: 14px;">
        ${tips}
      </ul>` : ''}

      ${c.help ? `<h3 style="${h3}">Need Help?</h3>
      <p style="${p}">${para(c.help)}</p>` : ''}

      ${c.signoff ? `<p style="margin: 18px 0 0; font-size: 14px; font-weight: 600;">${esc(c.signoff)}</p>` : ''}
      <p style="margin: 16px 0 0; font-size: 12px; color: #5f6e7c;">
        Fletcher Group Learning Resource Center &middot; Learning Center Support &middot; LC@fletchergroup.org
      </p>
    </div>`,
  };
}

/** Send the welcome email for the surface the account registered on. Best-effort. */
export async function notifyWelcome(input: {
  toEmail: string;
  firstName: string;
  surface: WelcomeSurface;
  switchedToPortal?: boolean;
}): Promise<void> {
  const copy = await getCopy(input.surface, 'welcome_email');
  const { subject, html } = welcomeEmail({ ...input, copy });
  await sendEmail({ to: [input.toEmail], subject, html });
}

/**
 * The editor's "Send me a test" (11-29-26): the wording in the form, saved or
 * not, to the admin's own address. Subject is marked so it can't be mistaken
 * for a real welcome. Returns whether Resend accepted it.
 */
export async function notifyWelcomeTest(input: {
  toEmail: string;
  firstName: string;
  surface: WelcomeSurface;
  copy: WelcomeEmailCopy;
}): Promise<boolean> {
  const { subject, html } = welcomeEmail(input);
  return sendEmail({ to: [input.toEmail], subject: `[Test] ${subject}`, html });
}

/** The submitter's ticket URL: their portal chrome if they live on one. */
function ticketLinkFor(ticketId: string, surface: string | null | undefined): string {
  const base = surface && surface !== 'fgi' ? `${BASE_URL}/${surface}` : BASE_URL;
  return `${base}/support/${ticketId}`;
}

/** Shared frame for submitter-facing ticket emails. */
function ticketEmailHtml(input: {
  kicker: string;
  title: string;
  intro: string;
  quote: string | null;
  link: string;
}): string {
  const quoteHtml = input.quote
    ? `<blockquote style="margin: 0 0 18px; padding: 10px 14px; border-left: 3px solid #0e72a2; background: #f4f8fb; font-size: 14px; white-space: pre-wrap;">${esc(input.quote)}</blockquote>`
    : '';
  return `
    <div style="font-family: 'Open Sans', Arial, sans-serif; color: #1d2b38; line-height: 1.6; max-width: 560px;">
      <p style="margin: 0 0 6px; font-size: 13px; color: #5f6e7c;">${esc(input.kicker)}</p>
      <h2 style="margin: 0 0 10px; font-size: 19px; color: #163d5b;">${esc(input.title)}</h2>
      <p style="margin: 0 0 14px; font-size: 14px;">${esc(input.intro)}</p>
      ${quoteHtml}
      <p style="margin: 0;">
        <a href="${input.link}" style="background: #0e72a2; color: #ffffff; padding: 10px 22px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 14px;">View your ticket</a>
      </p>
      <p style="margin: 16px 0 0; font-size: 12px; color: #5f6e7c;">
        Fletcher Group Learning Resource Center &middot; Learning Center Support
      </p>
    </div>`;
}

/** Tell the submitter Learning Center Support replied to their ticket. */
export async function notifyTicketReply(input: {
  ticketId: string;
  title: string;
  body: string;
  toEmail: string;
  surface: string | null | undefined;
}): Promise<void> {
  const excerpt = input.body.length > 600 ? `${input.body.slice(0, 600)}…` : input.body;
  await sendEmail({
    to: [input.toEmail],
    subject: `[LRC Support] Reply on your ticket: ${input.title}`,
    html: ticketEmailHtml({
      kicker: 'New reply on your support ticket',
      title: input.title,
      intro: 'Learning Center Support replied to your ticket:',
      quote: excerpt,
      link: ticketLinkFor(input.ticketId, input.surface),
    }),
  });
}

/** Tell the submitter their ticket was resolved or closed. */
export async function notifyTicketResolved(input: {
  ticketId: string;
  title: string;
  status: string; // 'resolved' | 'closed'
  resolutionNote: string | null;
  toEmail: string;
  surface: string | null | undefined;
}): Promise<boolean> {
  const closed = input.status === 'closed';
  return sendEmail({
    to: [input.toEmail],
    subject: `[LRC Support] Your ticket was ${closed ? 'closed' : 'resolved'}: ${input.title}`,
    html: ticketEmailHtml({
      kicker: `Support ticket ${closed ? 'closed' : 'resolved'}`,
      title: input.title,
      intro: closed
        ? 'Learning Center Support has closed your ticket. If you still need help, you can reply on the ticket to reopen the conversation.'
        : 'Learning Center Support has marked your ticket resolved. If this didn’t fix things, reply on the ticket and we’ll take another look.',
      quote: input.resolutionNote,
      link: ticketLinkFor(input.ticketId, input.surface),
    }),
  });
}

/** New-ticket alert to the queue owners. Best-effort — callers don't check. */
export async function notifyNewTicket(input: {
  ticketId: string;
  title: string;
  category: string;
  priority: string;
  description: string;
  submitterName: string | null;
  submitterEmail: string | null;
}): Promise<void> {
  const link = `${BASE_URL}/support/${input.ticketId}`;
  const from = [input.submitterName, input.submitterEmail && `(${input.submitterEmail})`]
    .filter(Boolean).join(' ') || 'a signed-in user';
  const excerpt = input.description.length > 600
    ? `${input.description.slice(0, 600)}…`
    : input.description;

  await sendEmail({
    to: TICKET_NOTIFY_TO,
    subject: `[LRC Support] ${input.title}`,
    html: `
      <div style="font-family: 'Open Sans', Arial, sans-serif; color: #1d2b38; line-height: 1.6; max-width: 560px;">
        <p style="margin: 0 0 6px; font-size: 13px; color: #5f6e7c;">
          New support ticket &middot; ${esc(input.category)} &middot; ${esc(input.priority)} priority
        </p>
        <h2 style="margin: 0 0 10px; font-size: 19px; color: #163d5b;">${esc(input.title)}</h2>
        <p style="margin: 0 0 14px; font-size: 14px;">From ${esc(from)}</p>
        <blockquote style="margin: 0 0 18px; padding: 10px 14px; border-left: 3px solid #0e72a2; background: #f4f8fb; font-size: 14px; white-space: pre-wrap;">${esc(excerpt)}</blockquote>
        <p style="margin: 0;">
          <a href="${link}" style="background: #0e72a2; color: #ffffff; padding: 10px 22px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 14px;">Open the ticket</a>
        </p>
        <p style="margin: 16px 0 0; font-size: 12px; color: #5f6e7c;">
          Fletcher Group Learning Resource Center &middot; <a href="${BASE_URL}/admin/support" style="color: #0e72a2;">support queue</a>
        </p>
      </div>`,
  });
}
