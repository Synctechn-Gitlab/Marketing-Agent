import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { startMockAnalysisJob } from '@/lib/seo/analysis-job';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    const keyword = await prisma.keyword.findUnique({
      where: { id: keywordId, project_id: projectId }
    });

    if (!keyword) return NextResponse.json({ error: 'Keyword not found' }, { status: 404 });

    // Prevent duplicate active jobs
    const activeJob = await prisma.analysisJob.findFirst({
      where: { 
        keyword_id: keywordId, 
        status: { in: ['pending', 'collecting_data', 'analyzing'] }
      }
    });

    if (activeJob) {
      return NextResponse.json({ error: 'An analysis is already in progress for this keyword' }, { status: 409 });
    }

    const newJob = await prisma.analysisJob.create({
      data: {
        project_id: projectId,
        keyword_id: keywordId,
        status: 'pending',
        current_step: 'Initializing job...',
        progress: 0
      }
    });

    // Start background mock (without await)
    startMockAnalysisJob(newJob.id).catch(console.error);

    return NextResponse.json(newJob, { status: 201 });
  } catch (error) {
    console.error('Create Analysis Job Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    // Get the latest job for this keyword
    const job = await prisma.analysisJob.findFirst({
      where: { keyword_id: keywordId, project_id: projectId },
      orderBy: { started_at: 'desc' },
      include: {
        keyword: {
          include: { content_type_rec: true }
        }
      }
    });

    if (!job) return NextResponse.json(null, { status: 200 });

    return NextResponse.json(job, { status: 200 });
  } catch (error) {
    console.error('Get Analysis Job Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
