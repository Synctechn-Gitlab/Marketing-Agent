import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { fetchKeywordMetrics } from '@/lib/seo/keyword-data';
import { analyzeKeywordRelevance } from '@/lib/seo/intelligence';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    // 1. Fetch Keyword & Dependencies
    const keyword = await prisma.keyword.findUnique({
      where: { id: keywordId, project_id: projectId }
    });

    if (!keyword) return NextResponse.json({ error: 'Keyword not found' }, { status: 404 });

    const profile = await prisma.websiteProfile.findUnique({
      where: { project_id: projectId },
      include: { services: true, topics: true, locations: true, important_pages: true }
    });

    if (!profile) return NextResponse.json({ error: 'Website profile not generated yet.' }, { status: 400 });

    const job = await prisma.crawlJob.findFirst({
      where: { project_id: projectId, status: 'completed' },
      orderBy: { started_at: 'desc' },
      include: { crawled_pages: true }
    });

    // Update state to ANALYZING
    await prisma.keyword.update({
      where: { id: keywordId },
      data: { status: 'ANALYZING' }
    });

    // 2. Fetch Real Keyword Data
    const metrics = await fetchKeywordMetrics(keyword.keyword, keyword.target_region, keyword.target_language);

    // 3. AI Analysis
    const crawledPages = job ? job.crawled_pages : [];
    const aiAnalysis = await analyzeKeywordRelevance(keyword.keyword, metrics, profile, crawledPages);

    // 4. Determine next state based on AI recommendation
    const nextStatus = aiAnalysis.is_recommended ? 'WAITING_FOR_APPROVAL' : 'ALTERNATIVES_PROVIDED';

    // 5. Save results
    const updatedKeyword = await prisma.keyword.update({
      where: { id: keywordId },
      data: {
        status: nextStatus,
        search_volume: metrics.search_volume,
        keyword_difficulty: metrics.keyword_difficulty,
        competition: metrics.competition,
        cpc: metrics.cpc,
        search_intent: aiAnalysis.search_intent,
        website_relevance: aiAnalysis.website_relevance,
        opportunity_score: aiAnalysis.opportunity_score,
        is_recommended: aiAnalysis.is_recommended,
        recommendation_reason: aiAnalysis.recommendation_reason,
        alternatives: aiAnalysis.alternatives || null
      }
    });

    return NextResponse.json(updatedKeyword, { status: 200 });

  } catch (error) {
    console.error('Analyze Keyword Error:', error);
    // Attempt to fail gracefully
    try {
      const resolvedParams = await params;
      await prisma.keyword.update({
        where: { id: resolvedParams.keywordId },
        data: { status: 'SUBMITTED' } // Revert state so user can retry
      });
    } catch (e) {}

    return NextResponse.json({ error: 'Internal server error during analysis' }, { status: 500 });
  }
}
