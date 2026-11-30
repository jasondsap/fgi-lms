// GET /api/site-copy?surface=<fgi|colorado|scarr> — the registration pop-up's
// lead-in for one surface (11-29-26). The Create Account form is a client
// component opened from many places, so it reads its editable wording here
// rather than having every parent thread it through as props.
//
// Public on purpose: this is exactly the text a signed-out visitor sees on
// the form. Only the registration lead-in is returned — nothing else in
// site_copy is exposed here.
import { NextRequest, NextResponse } from 'next/server';
import { asCopySurface } from '@/lib/site-copy';
import { getCopy } from '@/lib/site-copy-db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const surface = asCopySurface(request.nextUrl.searchParams.get('surface'));
  const registration = await getCopy(surface, 'registration');
  return NextResponse.json({ registration }, {
    // Short shared cache: an edit shows up within a minute.
    headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=60' },
  });
}
