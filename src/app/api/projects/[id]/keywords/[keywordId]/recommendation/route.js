import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { keywordId } = resolvedParams;

    const recommendation = await prisma.contentRecommendation.findUnique({
      where: { keyword_id: keywordId }
    });

    if (!recommendation) {
      return NextResponse.json({ error: 'Recommendation not found' }, { status: 404 });
    }

    return NextResponse.json(recommendation, { status: 200 });
  } catch (error) {
    console.error('Get Recommendation Error:', error);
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
    const body = await request.json();
    const { selected_topic } = body;

    if (!selected_topic) {
      return NextResponse.json({ error: 'Missing selected topic' }, { status: 400 });
    }

    const recommendation = await prisma.contentRecommendation.findUnique({
      where: { keyword_id: keywordId }
    });

    if (!recommendation) {
      return NextResponse.json({ error: 'Recommendation not found' }, { status: 404 });
    }

    // Update recommendation with user selection
    const updated = await prisma.contentRecommendation.update({
      where: { keyword_id: keywordId },
      data: {
        selected_topic,
        selected_content_type: recommendation.content_type,
        user_selected_at: new Date()
      }
    });

    // Mark job as completed
    await prisma.analysisJob.update({
      where: { id: recommendation.analysis_job_id },
      data: {
        status: 'completed',
        current_step: 'Topic Approved',
        completed_at: new Date()
      }
    });
    
    // Also update Keyword status
    await prisma.keyword.update({
       where: { id: keywordId },
       data: { status: 'APPROVED' }
    });

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error('Select Topic Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
