import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { processPhase1_4Job } from '@/lib/seo/phase1-4';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    const job = await prisma.phase1_4Job.findUnique({
      where: { keyword_id: keywordId },
      include: {
        content_draft: true
      }
    });

    if (!job) {
      return NextResponse.json({ error: 'No job found' }, { status: 404 });
    }

    return NextResponse.json({ job });
  } catch (error) {
    console.error('Phase 1.4 GET Error:', error);
    return NextResponse.json({ error: error.message, stack: error.stack }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    const existingJob = await prisma.phase1_4Job.findUnique({
      where: { keyword_id: keywordId }
    });

    if (existingJob && ['pending', 'generating'].includes(existingJob.status)) {
      return NextResponse.json({ message: 'Phase 1.4 Generation Started (Reused)', jobId: existingJob.id }, { status: 200 });
    }

    // Synchronously create/upsert the job so the immediate GET request finds it
    await prisma.phase1_4Job.upsert({
      where: { keyword_id: keywordId },
      update: { status: 'generating', progress: 5, current_section: 'Starting Job' },
      create: { project_id: projectId, keyword_id: keywordId, status: 'generating', progress: 5, current_section: 'Starting Job' }
    });

    // Fire & Forget background processing
    processPhase1_4Job(projectId, keywordId);

    return NextResponse.json({ message: 'Phase 1.4 Generation Started' });
  } catch (error) {
    console.error('Phase 1.4 POST Error:', error);
    return NextResponse.json({ error: error.message, stack: error.stack }, { status: 500 });
  }
}
