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
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const { searchParams } = new URL(request.url);
    const days = parseInt(searchParams.get('days') || '30', 10);
    
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // 1. Fetch Site-Wide Aggregate Data
    const siteWideData = await prisma.gSCSearchAnalyticsSiteWide.findMany({
      where: {
        project_id: projectId,
        date: { gte: startDate }
      }
    });

    let swClicks = 0;
    let swImpressions = 0;
    let swSumPosition = 0;
    let swPositionWeight = 0;

    siteWideData.forEach(row => {
      swClicks += row.clicks;
      swImpressions += row.impressions;
      if (row.impressions > 0) {
        swSumPosition += (row.position * row.impressions);
        swPositionWeight += row.impressions;
      }
    });

    const siteWideSummary = {
      clicks: swClicks,
      impressions: swImpressions,
      ctr: swImpressions > 0 ? swClicks / swImpressions : 0,
      averagePosition: swPositionWeight > 0 ? swSumPosition / swPositionWeight : 0
    };

    // 2. Fetch Query-Level Data
    const queryLevelData = await prisma.gSCSearchAnalytics.findMany({
      where: {
        project_id: projectId,
        date: { gte: startDate }
      },
      orderBy: { date: 'desc' }
    });

    if (queryLevelData.length === 0) {
      return NextResponse.json({
        siteWideSummary,
        seoIntelligence: { clicks: 0, impressions: 0, ctr: 0, averagePosition: 0 },
        normalizedData: [],
        topQueries: [],
        topPages: [],
        opportunities: []
      }, { status: 200 });
    }

    let qlClicks = 0;
    let qlImpressions = 0;
    let qlSumPosition = 0;
    let qlPositionWeight = 0;

    const queryStats = {};
    const pageStats = {};

    queryLevelData.forEach(row => {
      qlClicks += row.clicks;
      qlImpressions += row.impressions;
      
      if (row.impressions > 0) {
        qlSumPosition += (row.position * row.impressions);
        qlPositionWeight += row.impressions;
      }

      if (row.query && row.query !== '') {
        if (!queryStats[row.query]) {
          queryStats[row.query] = { query: row.query, clicks: 0, impressions: 0, positionSum: 0, ctr: 0, avgPosition: 0 };
        }
        queryStats[row.query].clicks += row.clicks;
        queryStats[row.query].impressions += row.impressions;
        queryStats[row.query].positionSum += (row.position * row.impressions);
      }

      if (row.page && row.page !== '') {
        if (!pageStats[row.page]) {
          pageStats[row.page] = { page: row.page, clicks: 0, impressions: 0, positionSum: 0, ctr: 0, avgPosition: 0 };
        }
        pageStats[row.page].clicks += row.clicks;
        pageStats[row.page].impressions += row.impressions;
        pageStats[row.page].positionSum += (row.position * row.impressions);
      }
    });

    const seoIntelligence = {
      clicks: qlClicks,
      impressions: qlImpressions,
      ctr: qlImpressions > 0 ? qlClicks / qlImpressions : 0,
      averagePosition: qlPositionWeight > 0 ? qlSumPosition / qlPositionWeight : 0
    };

    const queryArray = Object.values(queryStats).map(q => {
      q.ctr = q.impressions > 0 ? q.clicks / q.impressions : 0;
      q.avgPosition = q.impressions > 0 ? q.positionSum / q.impressions : 0;
      delete q.positionSum;
      return q;
    });

    const pageArray = Object.values(pageStats).map(p => {
      p.ctr = p.impressions > 0 ? p.clicks / p.impressions : 0;
      p.avgPosition = p.impressions > 0 ? p.positionSum / p.impressions : 0;
      delete p.positionSum;
      return p;
    });

    const topQueries = [...queryArray].sort((a, b) => b.clicks - a.clicks).slice(0, 50);
    const topPages = [...pageArray].sort((a, b) => b.clicks - a.clicks).slice(0, 50);

    const opportunities = [];

    queryArray.forEach(q => {
      if (q.impressions > 100) {
        if (q.ctr < 0.02) {
          opportunities.push({
            type: 'POOR_CTR',
            level: 'query',
            target: q.query,
            metrics: { impressions: q.impressions, ctr: q.ctr, position: q.avgPosition, clicks: q.clicks },
            reason: 'High impressions but low click-through rate. Title/Meta may need optimization.'
          });
        }
        
        if (q.avgPosition >= 4 && q.avgPosition <= 10 && q.impressions > 50) {
          opportunities.push({
            type: 'STRIKING_DISTANCE',
            level: 'query',
            target: q.query,
            metrics: { impressions: q.impressions, ctr: q.ctr, position: q.avgPosition, clicks: q.clicks },
            reason: 'Ranking on page 1 but outside top 3. Minor content tweaks could yield significant traffic.'
          });
        }

        if (q.avgPosition > 10 && q.avgPosition <= 20 && q.impressions > 50) {
          opportunities.push({
            type: 'PAGE_TWO',
            level: 'query',
            target: q.query,
            metrics: { impressions: q.impressions, ctr: q.ctr, position: q.avgPosition, clicks: q.clicks },
            reason: 'Ranking on page 2. Good target for internal linking and depth expansion.'
          });
        }

        if (q.avgPosition > 20) {
          opportunities.push({
            type: 'WEAK_RANKING',
            level: 'query',
            target: q.query,
            metrics: { impressions: q.impressions, ctr: q.ctr, position: q.avgPosition, clicks: q.clicks },
            reason: 'Significant impressions but ranking beyond page 2.'
          });
        }
      }
    });

    pageArray.forEach(p => {
      if (p.impressions > 100 && p.clicks < 5) {
        opportunities.push({
          type: 'LOW_CLICKS_HIGH_IMPRESSIONS',
          level: 'page',
          target: p.page,
          metrics: { impressions: p.impressions, ctr: p.ctr, position: p.avgPosition, clicks: p.clicks },
          reason: 'Page is visible in search but users are not clicking.'
        });
      }
    });

    opportunities.sort((a, b) => b.metrics.impressions - a.metrics.impressions);

    return NextResponse.json({
      siteWideSummary,
      seoIntelligence,
      normalizedData: queryLevelData,
      topQueries,
      topPages,
      opportunities: opportunities.slice(0, 100)
    }, { status: 200 });
  } catch (error) {
    console.error('GSC Analytics Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
