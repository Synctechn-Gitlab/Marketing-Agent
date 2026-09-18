import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;
    const { blueprint_id, user_changes } = await request.json();

    if (!blueprint_id) {
      return NextResponse.json({ error: 'Missing blueprint ID' }, { status: 400 });
    }

    const blueprint = await prisma.contentBlueprint.update({
      where: { id: blueprint_id },
      data: {
        approved_blueprint: true,
        approved_at: new Date(),
        user_changes: user_changes || {}
      }
    });

    await prisma.phase1_3Job.update({
      where: { keyword_id: keywordId },
      data: { status: 'completed' }
    });

    return NextResponse.json({ success: true, blueprint });
  } catch (error) {
    console.error('Phase 1.3 Approve Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
