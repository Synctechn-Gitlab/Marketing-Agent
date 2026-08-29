import { prisma } from '../prisma.js';
import { GoogleAdsProvider } from './keyword-data/google-ads';
import { MockKeywordProvider } from './keyword-data/mock';
import { MockSerpProvider } from './serp-data/mock-serp';
import { DuckDuckGoSerpProvider } from './serp-data/real-serp';
import { classifySerpPageTypes } from './intelligence';
import { calculateContentTypeFit } from './scoring';

export async function startMockAnalysisJob(jobId) {
  try {
    const job = await prisma.analysisJob.findUnique({
      where: { id: jobId },
      include: { keyword: true }
    });

    if (!job) return;

    // 1. collecting_data
    await prisma.analysisJob.update({
      where: { id: jobId },
      data: { status: 'collecting_data', current_step: 'Fetching real keyword metrics...', progress: 25 }
    });
    
    // Instantiate real provider or fallback to mock
    let provider;
    if (process.env.GOOGLE_ADS_DEVELOPER_TOKEN) {
      provider = new GoogleAdsProvider();
    } else {
      provider = new MockKeywordProvider();
    }
    
    try {
      const metricsData = await provider.getMetrics({
        keyword: job.keyword.keyword,
        region: job.keyword.target_region,
        language: job.keyword.target_language
      });

      // Save Raw Provider Response
      await prisma.rawProviderResponse.create({
        data: {
          keyword_id: job.keyword.id,
          provider_name: metricsData.source,
          endpoint: metricsData.endpoint,
          request_payload: metricsData.raw_request,
          response_payload: metricsData.raw_response,
          status_code: metricsData.status_code
        }
      });

      // Save Keyword Metrics
      await prisma.keywordMetrics.create({
        data: {
          keyword_id: job.keyword.id,
          search_volume: metricsData.search_volume,
          keyword_difficulty: metricsData.keyword_difficulty,
          competition: metricsData.competition,
          cpc: metricsData.cpc,
          trend: metricsData.trend ? JSON.parse(JSON.stringify(metricsData.trend)) : null,
          provider: metricsData.source,
          data_status: metricsData.search_volume !== null ? 'available' : 'unavailable'
        }
      });
      
    } catch (providerError) {
      // If the provider fails (e.g. invalid credentials, rate limit)
      await prisma.analysisJob.update({
        where: { id: jobId },
        data: { status: 'failed', error_message: providerError.message, completed_at: new Date() }
      });
      return; // Stop execution
    }

    // 2. Fetch SERP data, classify types, and run Content Type Intelligence
    await prisma.analysisJob.update({
      where: { id: jobId },
      data: { current_step: 'Running Content Type Intelligence...', progress: 40 }
    });

    const serpProvider = new DuckDuckGoSerpProvider();
    const serpData = await serpProvider.getSerpData({
      keyword: job.keyword.keyword,
      region: job.keyword.target_region,
      language: job.keyword.target_language
    });

    const serpClassification = await classifySerpPageTypes(serpData);

    const profile = await prisma.websiteProfile.findUnique({
      where: { project_id: job.project_id },
      include: { services: true }
    });


    
    const keywordIntent = job.keyword.search_intent || '';
    const ctFit = calculateContentTypeFit(serpClassification, keywordIntent, profile, job.keyword.keyword);

    // Delete existing recommendation if re-running
    await prisma.contentTypeRecommendation.deleteMany({
      where: { keyword_id: job.keyword.id }
    });

    await prisma.contentTypeRecommendation.create({
      data: {
        keyword_id: job.keyword.id,
        serp_intent: keywordIntent,
        serp_page_types: ctFit.serp_page_types,
        website_alignment: ctFit.website_alignment,
        blog_score: ctFit.blog_score,
        service_page_score: ctFit.service_page_score,
        recommended_type: ctFit.recommended_type,
        reason: ctFit.reason,
        confidence: ctFit.confidence,
        serp_status: ctFit.serp_status
      }
    });

    await prisma.analysisJob.update({
      where: { id: jobId },
      data: { status: 'awaiting_content_type_approval', current_step: 'Please approve the content type recommendation.', progress: 50 }
    });

  } catch (error) {
    console.error('Analysis Job Error:', error);
    try {
      await prisma.analysisJob.update({
        where: { id: jobId },
        data: { status: 'failed', error_message: error.message, completed_at: new Date() }
      });
    } catch (e) {}
  }
}
