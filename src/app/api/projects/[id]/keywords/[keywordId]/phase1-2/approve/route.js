import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function POST(request, { params }) {
  try {
    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    const body = await request.json();
    const { analysis_id } = body;

    if (!analysis_id) {
      return NextResponse.json({ error: 'Missing analysis_id' }, { status: 400 });
    }

    const updated = await prisma.competitorAnalysis.update({
      where: { id: analysis_id, keyword_id: keywordId },
      data: {
        approved_strategy: true,
        approved_at: new Date()
      }
    });

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error('Approve Phase 1.2 Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
