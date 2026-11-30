import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { countUsers } from '@/lib/admin-users';
import { countOpenTickets } from '@/lib/support-db';
import { getViewer } from '@/lib/viewer';

export const metadata: Metadata = { title: 'Admin — FGI Learning Resource Center' };
export const dynamic = 'force-dynamic';

/**
 * Admin landing (Jason, 8-31-26) — reached from the "Admin" item in the
 * account menu. users.role = 'admin' only; everyone else 404s. One card per
 * admin tool; the support queue is the first, more land here as they're built.
 */
export default async function AdminPage() {
  const viewer = await getViewer();
  if (viewer.role !== 'admin') notFound();

  const [openTickets, userCount] = await Promise.all([countOpenTickets(), countUsers()]);

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto', padding: '2.5rem 1.5rem 4rem' }}>
      <h1 style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fgi-navy)', margin: '0 0 4px' }}>
        Admin
      </h1>
      <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '0 0 22px' }}>
        Learning Resource Center administration.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '14px' }}>
        <Link
          href="/admin/support"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-blue)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '6px' }}>
            <span style={{ fontWeight: 700, fontSize: '16px' }}>Support Queue</span>
            <span style={{
              background: openTickets > 0 ? '#fdf3dd' : '#eef1f3',
              color: openTickets > 0 ? '#8a6410' : '#5f6e7c',
              fontSize: '12.5px', fontWeight: 700, padding: '3px 11px', borderRadius: '999px',
              whiteSpace: 'nowrap',
            }}>
              {openTickets} open
            </span>
          </div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            Every reported problem — triage status, priority, and replies.
          </p>
        </Link>

        <Link
          href="/admin/users"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-navy)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '6px' }}>
            <span style={{ fontWeight: 700, fontSize: '16px' }}>Users</span>
            <span style={{
              background: '#eef1f3', color: '#5f6e7c',
              fontSize: '12.5px', fontWeight: 700, padding: '3px 11px', borderRadius: '999px',
              whiteSpace: 'nowrap',
            }}>
              {userCount} account{userCount === 1 ? '' : 's'}
            </span>
          </div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            Every account — set each person&#39;s role (Admin, FGI Staff, Portal Admin, Learner) and home portal.
          </p>
        </Link>

        <Link
          href="/admin/activity"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-gold)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>Activity</div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            What each person or organization viewed, shared, downloaded, and completed — and who accessed any resource. CSV export.
          </p>
        </Link>

        {/* Staff report access (11-29-26, Monday "Role/staff permissions"). */}
        <Link
          href="/admin/report-access"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-navy)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>Staff Report Access</div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            Give a staff member a usage report for the content they own — webinars, podcasts, newsletters and so on. Counts only; no learner is named.
          </p>
        </Link>

        {/* Pop-up / welcome-email wording (11-29-26, Jennifer) — per surface,
            with a switcher to Colorado and SCARR. */}
        <Link
          href="/admin/portal/messages"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-teal)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>Pop-ups &amp; Welcome Email</div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            See and change the registration pop-up, the welcome pop-up and the welcome email for the Fletcher Group library and each portal. Preview before saving.
          </p>
        </Link>

        {/* Portal Admin reports (9-19-26) — the FGI library's own copy since
            10-13-26; the page carries a switcher to Colorado and SCARR. */}
        <Link
          href="/admin/portal"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-amber)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>Portal Reports</div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            Users, registration data, progress and evaluations for the Fletcher Group library — and, via the switcher, what each portal&#39;s Portal Admin sees. Filters, saved reports, CSV / Excel export.
          </p>
        </Link>

        <Link
          href="/admin/analytics"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-teal, #2a9d8f)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>Analytics</div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            Traffic across every page — views, visitors, top pages, referrers, countries.
          </p>
        </Link>

        {/* Monthly report (Jennifer, 10-1-26) — one calendar month of
            everything her report needs, with Excel / CSV. */}
        <Link
          href="/admin/reports/monthly"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-green, #4f9d69)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>Monthly Report</div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            One month at a glance — traffic, new registrations and &#34;I am a…&#34;, podcast plays, evaluations, top resources. Excel / CSV export.
          </p>
        </Link>

        {/* Self-serve loading (Jason, 11-19-26): newsletters and podcast
            episodes, without a hand-off. */}
        <Link
          href="/admin/content"
          style={{
            display: 'block', textDecoration: 'none', color: 'inherit',
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid #8b6f00', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>Add Content</div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            Load a newsletter or podcast episode — upload the file, add the description and tags, preview, publish.
          </p>
        </Link>

        {/* Catalog export (Jennifer, 10-12-26): every item with ID, filters,
            tags, and portal visibility — a download, not a page. */}
        <div
          style={{
            background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
            borderLeft: '4px solid var(--fgi-blue)', borderRadius: 'var(--radius-md)',
            padding: '18px 20px',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>
            <Link href="/admin/catalog" style={{ color: 'inherit', textDecoration: 'none' }}>Catalog</Link>
          </div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: '0 0 10px' }}>
            Every item in the library — ID, type, filters, tags, and which portals it&#39;s on. Word search across
            titles, descriptions and keywords.
          </p>
          <div style={{ display: 'flex', gap: '14px', fontSize: '13.5px', fontWeight: 600 }}>
            <Link href="/admin/catalog" style={{ color: 'var(--fgi-blue)' }}>Open</Link>
            <a href="/api/admin/catalog/export" style={{ color: 'var(--fgi-blue)' }}>Download Excel</a>
            <a href="/api/admin/catalog/export?format=csv" style={{ color: 'var(--fgi-blue)' }}>Download CSV</a>
          </div>
        </div>
      </div>
    </div>
  );
}
