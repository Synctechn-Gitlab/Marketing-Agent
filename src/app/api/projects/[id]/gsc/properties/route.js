import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { listAccessibleProperties } from '@/lib/seo/gsc';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const properties = await listAccessibleProperties(projectId);
    return NextResponse.json({ data: properties }, { status: 200 });
  } catch (error) {
    if (error.message.includes('expired')) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error('GSC Properties Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
