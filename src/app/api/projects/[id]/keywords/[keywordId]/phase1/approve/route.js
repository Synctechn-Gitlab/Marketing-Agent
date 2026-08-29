import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function POST(request, { params }) {
  try {
    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;
    const body = await request.json();

    const { url, meta_title, meta_description } = body;

    const recommendation = await prisma.pageSetupRecommendation.findUnique({
      where: { keyword_id: keywordId }
    });

    if (!recommendation) {
      return NextResponse.json({ error: 'Recommendation not found' }, { status: 404 });
    }

    // Save the user's edits separately from the AI's recommendations
    const updated = await prisma.pageSetupRecommendation.update({
      where: { keyword_id: keywordId },
      data: {
        approved_url: url,
        approved_meta_title: meta_title,
        approved_meta_description: meta_description,
        approved_by_user: true,
        approved_at: new Date()
      }
    });

    // Mark job as completed fully
    await prisma.phase1Job.update({
      where: { id: recommendation.phase1_job_id },
      data: {
        status: 'completed',
        completed_at: new Date()
      }
    });

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error('Approve Phase 1 Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
