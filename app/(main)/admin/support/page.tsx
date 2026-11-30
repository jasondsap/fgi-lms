import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import TicketListView, { TicketPill } from '@/components/support/TicketListView';
import {
  PRIORITY_HELP, STATUS_HELP, STATUS_LABEL, TICKET_CATEGORIES, TICKET_CATEGORY_VALUES,
  TICKET_PRIORITIES, TICKET_STATUSES,
} from '@/lib/support';
import { getAllTickets } from '@/lib/support-db';
import { getViewer } from '@/lib/viewer';

export const metadata: Metadata = { title: 'Support Queue — FGI Learning Resource Center' };
export const dynamic = 'force-dynamic';

const FIELD: React.CSSProperties = {
  padding: '8px 11px', fontSize: '14px', fontFamily: 'inherit', background: '#fff',
  border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', color: 'var(--text-primary)',
};

/**
 * The full triage queue — the LRC's first admin page (8-31-26). users.role =
 * 'admin' only; everyone else 404s so the URL leaks nothing. Active tickets
 * first. ?status / ?category filter; ?q searches titles, descriptions,
 * comments and the sender (11-29-26). Rows open the shared /support/<id>
 * detail, where the admin controls live.
 */
export default async function AdminSupportPage({
  searchParams,
}: { searchParams: { status?: string; category?: string; q?: string } }) {
  const viewer = await getViewer();
  if (viewer.role !== 'admin') notFound();

  const status = TICKET_STATUSES.includes(searchParams.status as never) ? searchParams.status : undefined;
  const category = searchParams.category && TICKET_CATEGORY_VALUES.has(searchParams.category)
    ? searchParams.category : undefined;
  const q = (typeof searchParams.q === 'string' ? searchParams.q : '').trim().slice(0, 100);
  const tickets = await getAllTickets({ status, category, q });
  const filtered = Boolean(status || category || q);

  /** A status pill's link keeps the search and category that are already on. */
  const href = (s?: string) => {
    const p = new URLSearchParams();
    if (s) p.set('status', s);
    if (category) p.set('category', category);
    if (q) p.set('q', q);
    const qs = p.toString();
    return qs ? `/admin/support?${qs}` : '/admin/support';
  };
  const pill = (active: boolean): React.CSSProperties => ({
    fontSize: '13px', fontWeight: 600, padding: '6px 14px', borderRadius: '999px', textDecoration: 'none',
    background: active ? 'var(--fgi-navy)' : '#fff', color: active ? '#fff' : 'var(--text-secondary)',
    border: '1px solid var(--border-color)',
  });

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto', padding: '2.5rem 1.5rem 4rem' }}>
      <h1 style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fgi-navy)', margin: '0 0 4px' }}>
        Support Queue
      </h1>
      <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '0 0 18px' }}>
        Every ticket in the Learning Resource Center — worked by Learning Center Support.
      </p>

      {/* Search + category — a plain GET form, so it works without JavaScript. */}
      <form method="get" action="/admin/support" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        {status && <input type="hidden" name="status" value={status} />}
        <input
          type="search" name="q" defaultValue={q} maxLength={100}
          placeholder="Search tickets — a word, a name, an email"
          aria-label="Search tickets"
          style={{ ...FIELD, flex: '1 1 260px' }}
        />
        <select name="category" defaultValue={category ?? ''} aria-label="Category" style={FIELD}>
          <option value="">All categories</option>
          {TICKET_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <button
          type="submit"
          style={{
            background: 'var(--fgi-navy)', color: '#fff', border: 'none', borderRadius: 'var(--radius-md)',
            padding: '8px 18px', fontSize: '14px', fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
          }}
        >
          Search
        </button>
        {(q || category) && (
          <Link
            href={status ? `/admin/support?status=${status}` : '/admin/support'}
            style={{ alignSelf: 'center', fontSize: '13.5px', color: 'var(--fgi-blue)', textDecoration: 'underline' }}
          >
            Clear
          </Link>
        )}
      </form>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <Link href={href()} style={pill(!status)}>All</Link>
        {TICKET_STATUSES.map((s) => (
          <Link key={s} href={href(s)} style={pill(status === s)}>{STATUS_LABEL[s]}</Link>
        ))}
      </div>

      {/* Jennifer, Monday "ticket tags": what does each mean, how to use. */}
      <details style={{
        background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)', padding: '10px 16px', marginBottom: '18px',
      }}>
        <summary style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--fgi-navy)', cursor: 'pointer' }}>
          What the labels mean
        </summary>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '6px 28px', marginTop: '12px' }}>
          <div>
            <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
              Status — where the ticket is
            </div>
            {TICKET_STATUSES.map((s) => (
              <div key={s} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', marginBottom: '8px' }}>
                <span style={{ flex: '0 0 108px' }}><TicketPill kind="status" value={s} /></span>
                <span style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--text-secondary)' }}>{STATUS_HELP[s]}</span>
              </div>
            ))}
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
              Priority — how soon to handle it
            </div>
            {TICKET_PRIORITIES.map((p) => (
              <div key={p} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', marginBottom: '8px' }}>
                <span style={{ flex: '0 0 108px' }}><TicketPill kind="priority" value={p} /></span>
                <span style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--text-secondary)' }}>{PRIORITY_HELP[p]}</span>
              </div>
            ))}
            <p style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--text-secondary)', margin: '10px 0 0' }}>
              The sender picks a priority when they write the ticket; change it on the ticket if it is off.
              An <strong>Internal note</strong> on a ticket is seen by admins only, never the sender.
            </p>
          </div>
        </div>
      </details>

      <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 10px' }}>
        {tickets.length} ticket{tickets.length === 1 ? '' : 's'}{filtered ? (tickets.length === 1 ? ' matches' : ' match') : ''}
      </p>
      <TicketListView tickets={tickets} showSubmitter filtered={filtered} />
    </div>
  );
}
