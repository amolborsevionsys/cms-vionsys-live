import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../../lib/api-response';
import { deleteBlog, getBlog, toEditorData, updateBlog } from '../../../../../lib/backend/blogs';
import { routeError } from '../../../../../lib/backend/route';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  try {
    return ApiResponse.success(toEditorData(await getBlog((await params).id)));
  } catch (error) {
    return routeError(error);
  }
}

/** The editor saves with PUT; the API updates with PATCH and only the fields sent. */
export async function PUT(request: NextRequest, { params }: Context) {
  try {
    const blog = await updateBlog((await params).id, await request.json());
    return ApiResponse.success(toEditorData(blog));
  } catch (error) {
    return routeError(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  try {
    await deleteBlog((await params).id);
    return ApiResponse.success({ message: 'Blog post deleted.' });
  } catch (error) {
    return routeError(error);
  }
}

export const dynamic = 'force-dynamic';
