import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../../lib/api-response';
import { deleteCaseStudy, getCaseStudy, toEditorData, updateCaseStudy } from '../../../../../lib/backend/caseStudies';
import { routeError } from '../../../../../lib/backend/route';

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
    const caseStudy = await updateCaseStudy((await params).id, await request.json());
    return ApiResponse.success(toEditorData(caseStudy));
  } catch (error) {
    return routeError(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  try {
    await deleteCaseStudy((await params).id);
    return ApiResponse.success({ message: 'Case study deleted.' });
  } catch (error) {
    return routeError(error);
  }
}

export const dynamic = 'force-dynamic';
