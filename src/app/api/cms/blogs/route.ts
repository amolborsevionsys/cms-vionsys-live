import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../lib/api-response';
import { createBlog, listBlogs, toEditorData, toListItem } from '../../../../lib/backend/blogs';
import { routeError } from '../../../../lib/backend/route';
import { revalidateSiteOnChange } from '../../../../lib/site-revalidate';

/** Blog list and create, passed to the backend API (it checks roles and validates). */
export async function GET() {
  try {
    const blogs = await listBlogs();
    return ApiResponse.success(blogs.map(toListItem), { total: blogs.length });
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const blog = await createBlog(await request.json());
    revalidateSiteOnChange('blog', null, blog);
    return ApiResponse.success(toEditorData(blog), null, 201);
  } catch (error) {
    return routeError(error);
  }
}

export const dynamic = 'force-dynamic';
