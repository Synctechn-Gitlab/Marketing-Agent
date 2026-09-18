import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { processPhase1Job } from '@/lib/seo/phase1';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    const job = await prisma.phase1Job.findUnique({
      where: { keyword_id: keywordId },
      include: { page_setup: true }
    });

    if (!job) {
      return NextResponse.json({ error: 'Phase 1 job not found' }, { status: 404 });
    }

    return NextResponse.json(job, { status: 200 });
  } catch (error) {
    console.error('Get Phase 1 Job Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    // See if one exists already
    let job = await prisma.phase1Job.findUnique({
      where: { keyword_id: keywordId }
    });

    if (job) {
      if (['pending', 'generating'].includes(job.status)) {
        return NextResponse.json({ success: true, jobId: job.id, status: job.status }, { status: 200 });
      }
    }

    if (!job) {
      job = await prisma.phase1Job.create({
        data: {
          project_id: projectId,
          keyword_id: keywordId,
          status: 'pending'
        }
      });
    } else {
      job = await prisma.phase1Job.update({
        where: { id: job.id },
        data: { status: 'pending', progress: 0, error_message: null }
      });
    }

    // Run asynchronously with forceRegenerate = true
    processPhase1Job(job.id, projectId, keywordId, true).catch(console.error);

    return NextResponse.json({ success: true, jobId: job.id }, { status: 202 });
  } catch (error) {
    console.error('Start Phase 1 Job Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
