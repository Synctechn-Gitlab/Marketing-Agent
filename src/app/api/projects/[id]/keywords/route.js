import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const body = await request.json();
    const { keyword, target_region, target_language } = body;

    if (!keyword || !keyword.trim()) return NextResponse.json({ error: 'Keyword is required' }, { status: 400 });

    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

    const normalizedKeyword = keyword.trim().toLowerCase();
    const region = target_region || project.target_region;
    const language = target_language || project.target_language;

    // Prevent duplicates
    const existing = await prisma.keyword.findUnique({
      where: {
        unique_project_keyword: {
          project_id: projectId,
          normalized_keyword: normalizedKeyword,
          target_region: region,
          target_language: language
        }
      }
    });

    if (existing) {
      return NextResponse.json({ error: 'Keyword already exists for this project in the specified region and language.' }, { status: 409 });
    }

    const newKeyword = await prisma.keyword.create({
      data: {
        project_id: projectId,
        keyword: keyword.trim(),
        normalized_keyword: normalizedKeyword,
        target_region: region,
        target_language: language,
        status: 'SUBMITTED'
      }
    });

    return NextResponse.json(newKeyword, { status: 201 });
  } catch (error) {
    console.error('Add Keyword Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const keywords = await prisma.keyword.findMany({
      where: { project_id: projectId, status: { not: 'archived' } },
      orderBy: { created_at: 'desc' },
      include: { metrics: true }
    });

    return NextResponse.json(keywords, { status: 200 });
  } catch (error) {
    console.error('Get Keywords Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
