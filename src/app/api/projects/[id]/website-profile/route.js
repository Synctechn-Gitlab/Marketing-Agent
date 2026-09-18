import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateWebsiteIntelligence } from '@/lib/seo/intelligence';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const profile = await prisma.websiteProfile.findUnique({
      where: { project_id: projectId },
      include: {
        services: true,
        topics: true,
        locations: true,
        important_pages: true
      }
    });

    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    return NextResponse.json({ data: profile }, { status: 200 });
  } catch (error) {
    console.error('Error fetching profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;

    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });
    
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

    const profile = await generateWebsiteIntelligence(projectId);

    return NextResponse.json({ data: profile }, { status: 201 });
  } catch (error) {
    console.error('Error generating profile:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
