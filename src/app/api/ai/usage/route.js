import { NextResponse } from 'next/server';
import { 
  getAIUsageSummary, 
  getAIUsageByProvider, 
  getAIUsageByModel, 
  getAIUsageByPhase, 
  getAIUsageByOperation,
  getRecentAIUsage,
  getTodayQuotas
} from '@/lib/seo/ai-analytics';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get('period');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const options = { period, startDate, endDate };

    const [summary, providers, models, phases, operations, recent, quotas] = await Promise.all([
      getAIUsageSummary(options),
      getAIUsageByProvider(options),
      getAIUsageByModel(options),
      getAIUsageByPhase(options),
      getAIUsageByOperation(options),
      getRecentAIUsage(options),
      getTodayQuotas()
    ]);

    return NextResponse.json({
      summary,
      providers,
      models,
      phases,
      operations,
      recent,
      quotas
    });
  } catch (error) {
    console.error('Failed to fetch AI usage analytics:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
