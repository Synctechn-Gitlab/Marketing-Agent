import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateContentStrategy } from '@/lib/seo/intelligence';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    // 1. Fetch Keyword
    const keyword = await prisma.keyword.findUnique({
      where: { id: keywordId, project_id: projectId }
    });

    if (!keyword) return NextResponse.json({ error: 'Keyword not found' }, { status: 404 });
    if (keyword.status !== 'WAITING_FOR_APPROVAL' && keyword.status !== 'ALTERNATIVES_PROVIDED') {
      return NextResponse.json({ error: 'Keyword is not in a state to be approved.' }, { status: 400 });
    }

    const profile = await prisma.websiteProfile.findUnique({
      where: { project_id: projectId },
      include: { services: true, topics: true, locations: true, important_pages: true }
    });

    if (!profile) return NextResponse.json({ error: 'Website profile not found.' }, { status: 400 });

    const job = await prisma.crawlJob.findFirst({
      where: { project_id: projectId, status: 'completed' },
      orderBy: { started_at: 'desc' },
      include: { crawled_pages: true }
    });
    const crawledPages = job ? job.crawled_pages : [];

    // 2. Generate Content Strategy
    const strategyJson = await generateContentStrategy(keyword, profile, crawledPages);

    // 3. Save Strategy and Update Keyword Status to APPROVED
    await prisma.$transaction(async (tx) => {
      await tx.keyword.update({
        where: { id: keywordId },
        data: { status: 'APPROVED' }
      });

      // Upsert strategy so it can be re-run safely if needed
      await tx.contentStrategy.upsert({
        where: { keyword_id: keywordId },
        update: {
          blog_topics: strategyJson.blog_topics || [],
          service_pages: strategyJson.service_pages || [],
          cannibalization_warnings: strategyJson.cannibalization_warnings || []
        },
        create: {
          keyword_id: keywordId,
          blog_topics: strategyJson.blog_topics || [],
          service_pages: strategyJson.service_pages || [],
          cannibalization_warnings: strategyJson.cannibalization_warnings || []
        }
      });
    });

    return NextResponse.json({ success: true, status: 'APPROVED' }, { status: 200 });

  } catch (error) {
    console.error('Approve Keyword Error:', error);
    return NextResponse.json({ error: 'Internal server error during approval' }, { status: 500 });
  }
}
