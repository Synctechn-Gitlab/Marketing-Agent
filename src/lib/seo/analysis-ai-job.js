import { prisma } from '@/lib/prisma';
import { generateTopicRecommendation } from './intelligence';
import { MockSerpProvider } from './serp-data/mock-serp';

export async function runAIKeywordAnalysisJob(jobId, contentType) {
  try {
    const job = await prisma.analysisJob.findUnique({
      where: { id: jobId },
      include: { 
        keyword: {
           include: { metrics: true }
        } 
      }
    });

    if (!job || !job.keyword) return;

    // 1. Update status to analyzing
    await prisma.analysisJob.update({
      where: { id: jobId },
      data: { status: 'analyzing', current_step: 'Analyzing website relevance and SERP...', progress: 60 }
    });
    
    // Fetch Website Profile
    const profile = await prisma.websiteProfile.findUnique({
      where: { project_id: job.project_id },
      include: { services: true, topics: true, locations: true, important_pages: true }
    });

    // Fetch Mock SERP Data
    const serpProvider = new MockSerpProvider();
    const serpData = await serpProvider.getSerpData({
      keyword: job.keyword.keyword,
      region: job.keyword.target_region,
      language: job.keyword.target_language
    });

    // Run AI Recommendation
    await prisma.analysisJob.update({
      where: { id: jobId },
      data: { current_step: 'Generating content recommendations...', progress: 80 }
    });

    const metrics = job.keyword.metrics && job.keyword.metrics.length > 0 ? job.keyword.metrics[0] : {};

    const recommendationData = await generateTopicRecommendation(
      job.keyword, 
      metrics, 
      profile, 
      serpData, 
      contentType
    );

    // Save to ContentRecommendation table
    await prisma.contentRecommendation.upsert({
      where: { keyword_id: job.keyword.id },
      create: {
        keyword_id: job.keyword.id,
        analysis_job_id: jobId,
        content_type: contentType,
        primary_topic: recommendationData.primary_topic,
        alternative_topics: recommendationData.alternative_topics
      },
      update: {
        analysis_job_id: jobId,
        content_type: contentType,
        primary_topic: recommendationData.primary_topic,
        alternative_topics: recommendationData.alternative_topics,
        selected_topic: null, // Reset user selection
        selected_content_type: null,
        user_selected_at: null
      }
    });

    // 3. Update status to awaiting_user_decision 
    await prisma.analysisJob.update({
      where: { id: jobId },
      data: { 
        status: 'awaiting_user_decision', 
        current_step: 'Ready for topic review', 
        progress: 100,
        completed_at: new Date()
      }
    });

  } catch (error) {
    console.error('AI Analysis Job Error:', error);
    try {
      await prisma.analysisJob.update({
        where: { id: jobId },
        data: { status: 'failed', error_message: error.message, completed_at: new Date() }
      });
    } catch (e) {}
  }
}
