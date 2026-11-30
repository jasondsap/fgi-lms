import { authEnabled, getSession } from '@/auth';
import LoginModal from '@/components/auth/LoginModal';
import SignedOutGate from '@/components/auth/SignedOutGate';
import { getReportAccess } from '@/lib/staff-reports';
import { getUserById } from '@/lib/users';
import { getViewer } from '@/lib/viewer';
import { signOutAction } from './auth-actions';
import UserMenu from './UserMenu';

// Header account area. Renders nothing until the Cognito env vars are
// configured, so the header is unchanged while auth is being set up.
// `color` lets tenant headers (light background) reuse it with dark text;
// `signOutRedirect` keeps tenant users on their portal after sign-out.
//
// 8-30-26 (Jason's reference): signed in = a circle with the user's initials
// that opens a menu (name/email, My Learning, Sign Out); signed out = a
// "Sign In" pill that opens the login modal.
export default async function AuthNav({
  color = '#ffffff',
  signOutRedirect = '/',
  surface = 'fgi',
  avatarBg,
  avatarFg,
}: {
  color?: string; signOutRedirect?: string; surface?: string;
  /** Tenant-branded initials circle (8-31-26: SCARR/CO yellow + black letters). */
  avatarBg?: string; avatarFg?: string;
} = {}) {
  if (!authEnabled) return null;
  const session = await getSession();

  if (!session?.user?.id) {
    // On-site login modal (8-20-26 auth rebuild) — no more hosted-UI redirect.
    // `surface` stamps users.registered_surface when someone registers here.
    // SignedOutGate (8-31-26 lockdown) rides along: while signed out, every
    // in-page click opens the login modal instead of navigating.
    return (
      <>
        <LoginModal color={color} surface={surface} triggerLabel="Sign In" />
        <SignedOutGate surface={surface} />
      </>
    );
  }

  // The initials come from the Neon row (given + family name); the session
  // only carries the given name.
  const user = await getUserById(session.user.id);
  const given = user?.given_name ?? session.user.givenName ?? '';
  const family = user?.family_name ?? '';
  const name = [given, family].filter(Boolean).join(' ') || session.user.email || 'Account';
  const email = user?.email ?? session.user.email ?? '';
  const initials = ((given[0] ?? '') + (family[0] ?? '')).toUpperCase() || name.slice(0, 2).toUpperCase();
  const accountHref = surface === 'fgi' ? '/account' : `/${surface}/account`;

  // Portal Admin reports (9-19-26): a Portal Admin gets the link to the one
  // portal they administer (the extra lookup runs for that role only); an FGI
  // admin gets it for whichever portal they are standing in.
  let portalAdminHref: string | undefined;
  if (user?.role === 'tenant_admin') {
    const { tenantSlug } = await getViewer();
    if (tenantSlug) portalAdminHref = `/${tenantSlug}/admin`;
  } else if (user?.role === 'admin' && surface !== 'fgi') {
    portalAdminHref = `/${surface}/admin`;
  }

  // My Reports (11-29-26): only FGI staff can hold a report grant, so the
  // lookup runs for that role alone. A failed lookup just hides the link.
  const reportsHref = user?.role === 'staff'
    && (await getReportAccess(session.user.id).catch(() => null)) ? '/reports' : undefined;

  return (
    <UserMenu
      initials={initials}
      name={name}
      email={email}
      accountHref={accountHref}
      // Admins get the Admin entry (8-31-26) — always FGI-chromed /admin.
      adminHref={user?.role === 'admin' ? '/admin' : undefined}
      portalAdminHref={portalAdminHref}
      reportsHref={reportsHref}
      // Bound arg, not a closure — see auth-actions.ts for why.
      signOut={signOutAction.bind(null, signOutRedirect)}
      chevronColor={color}
      avatarBg={avatarBg}
      avatarFg={avatarFg}
    />
  );
}
