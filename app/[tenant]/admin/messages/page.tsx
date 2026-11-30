import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PortalMessages from '@/components/portal-admin/PortalMessages';
import { getPortalSurface } from '@/lib/portal-surfaces';

export const metadata: Metadata = { title: 'Portal Admin — Pop-ups & Welcome Email', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Pop-up / welcome-email wording for a tenant portal. FGI's copy is /admin/portal/messages. */
export default function PortalMessagesPage({ params }: { params: { tenant: string } }) {
  const surface = getPortalSurface(params.tenant);
  if (!surface?.tenant) notFound();
  return <PortalMessages surface={surface} />;
}
