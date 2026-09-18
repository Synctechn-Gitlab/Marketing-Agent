import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { processPhase1_3Job } from '@/lib/seo/phase1-3';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    const job = await prisma.phase1_3Job.findUnique({
      where: { keyword_id: keywordId },
      include: {
        content_blueprint: true
      }
    });

    if (!job) {
      return NextResponse.json({ error: 'No job found' }, { status: 404 });
    }

    return NextResponse.json({ job });
  } catch (error) {
    console.error('Phase 1.3 GET Error:', error);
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

    const existingJob = await prisma.phase1_3Job.findUnique({
      where: { keyword_id: keywordId }
    });

    if (existingJob && ['pending', 'generating'].includes(existingJob.status)) {
      return NextResponse.json({ message: 'Phase 1.3 Generation Started (Reused)', jobId: existingJob.id }, { status: 200 });
    }

    // Synchronously create/upsert the job so the immediate GET request finds it
    await prisma.phase1_3Job.upsert({
      where: { keyword_id: keywordId },
      update: { status: 'generating', progress: 10 },
      create: { project_id: projectId, keyword_id: keywordId, status: 'generating', progress: 10 }
    });

    // Fire & Forget background processing with forceRegenerate = true
    processPhase1_3Job(projectId, keywordId, true).catch(e => {
      console.error('Phase 1.3 Background Error:', e);
    });

    return NextResponse.json({ message: 'Phase 1.3 Generation Started' });
  } catch (error) {
    console.error('Phase 1.3 POST Error:', error);
    return NextResponse.json({ error: error.message, stack: error.stack }, { status: 500 });
  }
}
