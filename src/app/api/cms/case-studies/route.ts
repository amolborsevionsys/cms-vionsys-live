import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../lib/api-response';
import { createCaseStudy, listCaseStudyRows, toEditorData } from '../../../../lib/backend/caseStudies';
import { routeError } from '../../../../lib/backend/route';
import { revalidateSiteOnChange } from '../../../../lib/site-revalidate';

/** Case-study list and create, passed to the backend API (it checks roles and validates). */
export async function GET() {
  try {
    const rows = await listCaseStudyRows();
    return ApiResponse.success(rows, { total: rows.length });
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const caseStudy = await createCaseStudy(await request.json());
    revalidateSiteOnChange('case-study', null, caseStudy);
    return ApiResponse.success(toEditorData(caseStudy), null, 201);
  } catch (error) {
    return routeError(error);
  }
}

export const dynamic = 'force-dynamic';
