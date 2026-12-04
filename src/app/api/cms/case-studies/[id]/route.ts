import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../../lib/api-response';
import { deleteCaseStudy, getCaseStudy, toEditorData, updateCaseStudy } from '../../../../../lib/backend/caseStudies';
import { routeError } from '../../../../../lib/backend/route';
import { revalidateSiteOnChange } from '../../../../../lib/site-revalidate';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  try {
    return ApiResponse.success(toEditorData(await getCaseStudy((await params).id)));
  } catch (error) {
    return routeError(error);
  }
}

/** The editor saves with PUT; the API updates with PATCH and only the fields sent. */
export async function PUT(request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const body = await request.json();
    // Read first: the website only needs refreshing if the item was or is live, and must drop an old slug.
    const before = await getCaseStudy(id);
    const caseStudy = await updateCaseStudy(id, body);
    revalidateSiteOnChange('case-study', before, caseStudy);
    return ApiResponse.success(toEditorData(caseStudy));
  } catch (error) {
    return routeError(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const before = await getCaseStudy(id);
    await deleteCaseStudy(id);
    revalidateSiteOnChange('case-study', before, null);
    return ApiResponse.success({ message: 'Case study deleted.' });
  } catch (error) {
    return routeError(error);
  }
}

export const dynamic = 'force-dynamic';
