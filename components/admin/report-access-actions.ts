'use server';
// =============================================================================
// Server action: set a staff member's report access (Monday "Role/staff
// permissions", 11-29-26). Module-level (never an inline closure — see
// components/layout/auth-actions.ts). FGI admins only, re-checked here; the
// types are validated against the known resource types in lib/staff-reports.
// =============================================================================
import { revalidatePath } from 'next/cache';
import { setReportAccess } from '@/lib/staff-reports';
import { getViewer } from '@/lib/viewer';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveReportAccessAction(form: FormData): Promise<void> {
  const viewer = await getViewer();
  if (viewer.role !== 'admin' || !viewer.userId) return;
  const userId = String(form.get('user') ?? '');
  if (!UUID.test(userId)) return;
  await setReportAccess({
    userId,
    types: form.getAll('type').map(String),
    evaluations: form.get('evaluations') === 'on',
    grantedBy: viewer.userId,
  });
  revalidatePath('/admin/report-access');
}
