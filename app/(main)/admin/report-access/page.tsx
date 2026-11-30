import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BTN, CARD, Empty } from '@/components/admin/activity-ui';
import { saveReportAccessAction } from '@/components/admin/report-access-actions';
import { listStaffAccess } from '@/lib/staff-reports';
import { getViewer } from '@/lib/viewer';
import { RESOURCE_TYPE_LABELS, type ResourceType } from '@/types';

export const metadata: Metadata = { title: 'Staff Report Access — Admin — FGI Learning Resource Center' };
export const dynamic = 'force-dynamic';

/** naadac_ce is a flag on courses, not a stored type, so it cannot scope a report. */
const TYPES = (Object.keys(RESOURCE_TYPE_LABELS) as ResourceType[]).filter((t) => t !== 'naadac_ce');

/**
 * Staff report access (Jennifer, Monday "Role/staff permissions", 11-29-26).
 * One row per FGI staff account: tick the content types that person should
 * get a usage report for, and whether it includes evaluation results. Saving
 * gives them "My Reports" in their account menu. FGI admins only.
 */
export default async function ReportAccessPage() {
  const viewer = await getViewer();
  if (viewer.role !== 'admin') notFound();
  const staff = await listStaffAccess();

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '2.5rem 1.5rem 4rem' }}>
      <div style={{ marginBottom: '14px' }}>
        <Link href="/admin" style={{ fontSize: '13.5px', color: 'var(--fgi-blue)', textDecoration: 'underline' }}>← Admin</Link>
      </div>
      <h1 style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fgi-navy)', margin: '0 0 4px' }}>Staff Report Access</h1>
      <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '0 0 8px', lineHeight: 1.55, maxWidth: '76ch' }}>
        Give a Fletcher Group staff member a usage report for the content they own — for example webinars for one
        person, podcast episodes for another. They open it from <strong>My Reports</strong> in their account menu,
        pick a month or a date range, and can download it.
      </p>
      <ul style={{ fontSize: '13.5px', color: 'var(--text-secondary)', margin: '0 0 20px', paddingLeft: '20px', lineHeight: 1.6, maxWidth: '76ch' }}>
        <li>The report shows counts only: views, downloads, shares, plays, completions. No learner is named.</li>
        <li>
          <strong>Include evaluations</strong> adds average ratings and written comments for those items — without
          names, and without the &ldquo;may we contact you&rdquo; answer or contact email.
        </li>
        <li>Untick everything and save to take a person&rsquo;s report away.</li>
        <li>Only accounts with the Staff role are listed. Change roles under <Link href="/admin/users" style={{ color: 'var(--fgi-blue)' }}>Users</Link>.</li>
      </ul>

      {staff.length === 0 ? <Empty>No staff accounts yet.</Empty> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {staff.map((s) => (
            <form key={s.id} action={saveReportAccessAction} style={{ ...CARD, padding: '14px 16px' }}>
              <input type="hidden" name="user" value={s.id} />
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <div>
                  <strong style={{ fontSize: '15px' }}>{s.name}</strong>
                  {s.name !== s.email && <span style={{ fontSize: '13px', color: 'var(--text-muted)', marginLeft: '8px' }}>{s.email}</span>}
                </div>
                <span style={{ fontSize: '12.5px', fontWeight: 700, color: s.types.length ? '#1e7a3a' : 'var(--text-muted)' }}>
                  {s.types.length ? `Has a report · ${s.types.length} type${s.types.length === 1 ? '' : 's'}${s.evaluations ? ' + evaluations' : ''}` : 'No report'}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '5px 14px' }}>
                {TYPES.map((t) => (
                  <label key={t} style={{ display: 'flex', gap: '7px', alignItems: 'flex-start', fontSize: '13.5px', cursor: 'pointer' }}>
                    <input type="checkbox" name="type" value={t} defaultChecked={s.types.includes(t)} style={{ marginTop: '3px', accentColor: 'var(--fgi-blue)' }} />
                    {RESOURCE_TYPE_LABELS[t]}
                  </label>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid var(--border-color)' }}>
                <label style={{ display: 'flex', gap: '7px', alignItems: 'center', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer' }}>
                  <input type="checkbox" name="evaluations" defaultChecked={s.evaluations} style={{ accentColor: 'var(--fgi-blue)' }} />
                  Include evaluations (ratings and comments, no names)
                </label>
                <button type="submit" style={{ ...BTN, background: 'var(--fgi-navy)', borderColor: 'var(--fgi-navy)', color: '#fff' }}>
                  Save
                </button>
              </div>
            </form>
          ))}
        </div>
      )}
    </div>
  );
}
