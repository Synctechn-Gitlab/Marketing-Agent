import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const body = await request.json();
    const { siteUrl } = body;
    if (!siteUrl) return NextResponse.json({ error: 'Missing siteUrl' }, { status: 400 });

    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

    // Validate property matches project domain
    // A GSC siteUrl can be "https://example.com/" or "sc-domain:example.com"
    const isDomainMatch = siteUrl.includes(project.normalized_domain);
    if (!isDomainMatch) {
      return NextResponse.json({ 
        error: 'The selected property does not match the project domain.' 
      }, { status: 400 });
    }

    const updated = await prisma.googleSearchConsoleConnection.update({
      where: { project_id: projectId },
      data: {
        gsc_property_id: siteUrl,
        connection_status: 'connected'
      }
    });

    return NextResponse.json({ data: { status: updated.connection_status, gsc_property_id: updated.gsc_property_id } }, { status: 200 });
  } catch (error) {
    console.error('GSC Select Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
