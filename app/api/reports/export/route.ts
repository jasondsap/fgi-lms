// =============================================================================
// GET /api/reports/export?month=YYYY-MM | from&to &format=xlsx|csv
// A staff member's own report (Monday "Role/staff permissions", 11-29-26) as a
// workbook or CSV. Same gate as /reports: the content types come from the
// caller's grant in the database, never from the request; no grant = 404.
// =============================================================================
import { NextRequest } from 'next/server';
import { parseReportRequest } from '@/lib/monthly-report';
import { tableToCsv, tablesToXlsx } from '@/lib/portal-admin-export';
import { getReportAccess, getStaffReport, staffReportTables } from '@/lib/staff-reports';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  const access = await getReportAccess(viewer.userId);
  if (!access) return new Response('Not found', { status: 404 });

  const p = request.nextUrl.searchParams;
  const req = parseReportRequest({
    month: p.get('month') ?? undefined, from: p.get('from') ?? undefined, to: p.get('to') ?? undefined,
  });
  const tables = staffReportTables(await getStaffReport(access, req.window));
  const base = `lrc-report-${req.window.key}`;

  if (p.get('format') === 'csv') {
    const csv = tables.map((t) => `${t.sheet}\r\n${tableToCsv(t)}`).join('\r\n');
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${base}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }
  const buf = await tablesToXlsx(tables, `FGI Learning Resource Center — ${req.window.label}`);
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${base}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
