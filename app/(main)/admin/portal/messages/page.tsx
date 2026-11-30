import type { Metadata } from 'next';
import PortalMessages from '@/components/portal-admin/PortalMessages';
import { getPortalSurface } from '@/lib/portal-surfaces';

export const metadata: Metadata = { title: 'Pop-ups & Welcome Email — Fletcher Group', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Pop-up / welcome-email wording for the FGI library itself — same editor as the portals. */
export default function FgiPortalMessagesPage() {
  return <PortalMessages surface={getPortalSurface('fgi')!} />;
}
