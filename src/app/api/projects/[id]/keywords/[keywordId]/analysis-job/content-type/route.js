import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { runAIKeywordAnalysisJob } from '@/lib/seo/analysis-ai-job';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    const body = await request.json();
    const { content_type } = body;

    if (!content_type || !['landing_page', 'blog'].includes(content_type)) {
      return NextResponse.json({ error: 'Invalid or missing content type' }, { status: 400 });
    }

    const job = await prisma.analysisJob.findFirst({
      where: { keyword_id: keywordId, project_id: projectId },
      orderBy: { started_at: 'desc' }
    });

    if (!job || job.status !== 'awaiting_content_type_approval') {
      return NextResponse.json({ error: 'Analysis job is not awaiting content type approval.' }, { status: 400 });
    }

    // Update ContentTypeRecommendation and Job Status synchronously
    await prisma.$transaction([
      prisma.contentTypeRecommendation.update({
        where: { keyword_id: keywordId },
        data: {
          approved_type: content_type,
          approved_at: new Date()
        }
      }),
      prisma.analysisJob.update({
        where: { id: job.id },
        data: { status: 'analyzing', current_step: 'Starting AI Analysis...', progress: 60 }
      })
    ]);

    // Trigger AI background job
    runAIKeywordAnalysisJob(job.id, content_type).catch(console.error);

    return NextResponse.json({ success: true, message: 'AI Analysis started' }, { status: 202 });
  } catch (error) {
    console.error('Content Type Selection Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
