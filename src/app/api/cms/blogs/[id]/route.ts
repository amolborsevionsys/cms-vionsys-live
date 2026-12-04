import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../../lib/api-response';
import { deleteBlog, getBlog, toEditorData, updateBlog } from '../../../../../lib/backend/blogs';
import { routeError } from '../../../../../lib/backend/route';
import { revalidateSiteOnChange } from '../../../../../lib/site-revalidate';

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
    const { id } = await params;
    const body = await request.json();
    // Read first: the website only needs refreshing if the item was or is live, and must drop an old slug.
    const before = await getBlog(id);
    const blog = await updateBlog(id, body);
    revalidateSiteOnChange('blog', before, blog);
    return ApiResponse.success(toEditorData(blog));
  } catch (error) {
    return routeError(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const before = await getBlog(id);
    await deleteBlog(id);
    revalidateSiteOnChange('blog', before, null);
    return ApiResponse.success({ message: 'Blog post deleted.' });
  } catch (error) {
    return routeError(error);
  }
}

export const dynamic = 'force-dynamic';
