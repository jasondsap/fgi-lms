import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BTN } from '@/components/admin/activity-ui';
import { SURFACE_OPTIONS } from '@/components/admin/roles';
import { TenantShellFooter } from '@/components/layout/ShellFooter';
import { requireSignIn } from '@/lib/lockdown';
import { PORTAL_SURFACE_SLUGS, getPortalSurface, type PortalSurface } from '@/lib/portal-surfaces';
import { COPY_SURFACES, type CopySurface } from '@/lib/site-copy';
import { getCopyStates } from '@/lib/site-copy-db';
import { canAdminPortal, getViewer } from '@/lib/viewer';
import MessagesEditor from './MessagesEditor';

/**
 * Pop-ups & welcome email for ONE surface (Jennifer, 11-27-26: "all admins
 * need access to see, update, change all pop-ups"). FGI admins edit any
 * surface and get the portal switcher; a Portal Admin edits only the portal
 * they are bound to (canAdminPortal — the same gate as the report pages, and
 * re-checked by every action in messages-actions.ts).
 */
export default async function PortalMessages({ surface: tenant }: { surface: PortalSurface }) {
  const base = tenant.adminBase;
  await requireSignIn(tenant.home, `${base}/messages`);
  const viewer = await getViewer();
  if (!canAdminPortal(viewer, tenant.slug)) notFound();
  if (!(COPY_SURFACES as readonly string[]).includes(tenant.slug)) notFound();

  const states = await getCopyStates(tenant.slug as CopySurface);
  const accent = tenant.primary;

  return (
    <>
      <div style={{ maxWidth: '860px', margin: '0 auto', padding: '2.5rem 1.5rem 4rem' }}>
        <div style={{ marginBottom: '14px' }}>
          <Link href={base} style={{ fontSize: '13.5px', color: accent, textDecoration: 'underline' }}>
            ← Portal Admin
          </Link>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap', marginBottom: '20px' }}>
          <div>
            <h1 style={{ fontSize: '28px', fontWeight: 700, color: accent, margin: '0 0 4px' }}>
              Pop-ups &amp; Welcome Email
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5, maxWidth: '62ch' }}>
              {tenant.name} — the wording people see when they register and first sign in, and the email
              they receive. Each message saves on its own, and a change is live as soon as it is saved.
            </p>
          </div>
          {viewer.role === 'admin' && (
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
                Portal
              </span>
              {PORTAL_SURFACE_SLUGS.filter((s) => (COPY_SURFACES as readonly string[]).includes(s)).map((slug) => {
                const t = getPortalSurface(slug)!;
                const active = slug === tenant.slug;
                return (
                  <Link
                    key={slug}
                    href={`${t.adminBase}/messages`}
                    style={{
                      ...BTN, padding: '6px 14px', fontSize: '12.5px',
                      background: active ? accent : '#fff',
                      borderColor: active ? accent : 'var(--border-color)',
                      color: active ? '#fff' : 'var(--text-secondary)',
                    }}
                  >
                    {SURFACE_OPTIONS.find((o) => o.value === slug)?.label ?? t.name}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* key: a different portal is a different editor — never carry drafts across. */}
        <MessagesEditor
          key={tenant.slug}
          portal={tenant.slug}
          accent={accent}
          registration={states.registration}
          welcome={states.welcome}
          welcomeEmail={states.welcome_email}
        />
      </div>
      {tenant.tenant && <TenantShellFooter tenant={tenant.tenant} />}
    </>
  );
}
