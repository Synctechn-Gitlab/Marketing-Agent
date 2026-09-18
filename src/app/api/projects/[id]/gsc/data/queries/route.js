import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    const { searchParams } = new URL(request.url);
    const days = parseInt(searchParams.get('days') || '30', 10);

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const data = await prisma.gSCSearchAnalytics.groupBy({
      by: ['query'],
      where: {
        project_id: projectId,
        date: { gte: startDate },
        query: { not: '' } // Don't return empty queries if any
      },
      _sum: {
        clicks: true,
        impressions: true,
      },
      _avg: {
        ctr: true,
        position: true,
      },
      orderBy: {
        _sum: { clicks: 'desc' }
      },
      take: 100
    });

    return NextResponse.json({ data }, { status: 200 });
  } catch (error) {
    console.error('GSC Data Queries Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
