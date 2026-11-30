// =============================================================================
// GET /api/admin/reports/monthly/export?month=YYYY-MM&format=xlsx|csv
//   (or &from=YYYY-MM-DD&to=YYYY-MM-DD; &by=home; &scope=fgi|colorado|scarr)
// The monthly report (Jennifer, 10-1-26) as a multi-sheet workbook or one
// stacked CSV. Session role must be admin — same gate as the page. The query
// is read by parseReportRequest, the same reader the page uses.
// =============================================================================
import { NextRequest } from 'next/server';
import { getMonthlyReport, parseReportRequest } from '@/lib/monthly-report';
import { monthlyReportCsv, monthlyReportFileBase, monthlyReportTables } from '@/lib/monthly-report-export';
import { tablesToXlsx } from '@/lib/portal-admin-export';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  if (viewer.role !== 'admin') return new Response('Not found', { status: 404 });

  const p = request.nextUrl.searchParams;
  const req = parseReportRequest(Object.fromEntries(p.entries()));
  const format = p.get('format') === 'csv' ? 'csv' : 'xlsx';

  const report = await getMonthlyReport(req.window, req.by);
  const tables = monthlyReportTables(report, req.scope);
  const base = monthlyReportFileBase(report, req.scope);

  if (format === 'csv') {
    return new Response(monthlyReportCsv(tables), {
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
