import { generateText } from '@/lib/seo/ai-client';
import { prisma } from '@/lib/prisma';
import { checkCacheOrGenerate, buildCacheKey, AI_CACHE_TTL } from '@/lib/seo/ai-cache';
import { DuckDuckGoSerpProvider } from './serp-data/real-serp';
import { crawlCompetitorPage } from './serp-data/competitor-crawler';
import { calculateCompetitiveScore } from './scoring';

export async function generatePhase1_2Intelligence(
  keyword,
  baseline,
  competitorPages,
  serpDataTop10,
  websiteProfile,
  cacheKey,
  forceRegenerate = false
) {

  const prompt = `
You are an expert SEO Strategist specializing in Advanced Competitor Intelligence.
Implement Phase 1.2: Deep SERP & Competitor Intelligence.

KEYWORD: "${keyword.keyword}"
REGION: ${keyword.target_region}

OUR PROPOSED PAGE BASELINE:
${JSON.stringify(baseline, null, 2)}

WEBSITE PROFILE:
${JSON.stringify(websiteProfile, null, 2)}

TOP 10 SERP OVERVIEW:
${JSON.stringify(serpDataTop10, null, 2)}

TOP 3 COMPETITOR PAGES (CRAWLED):
${JSON.stringify(competitorPages, null, 2)}

Analyze the Top 10 SERP patterns and perform a deep analysis on the Top 3 crawled competitors.
Generate structured JSON matching exactly this schema (do NOT use markdown):
{
  "top_10_patterns": {
    "page_types": ["String"],
    "search_intents": ["String"],
    "title_patterns": ["String"],
    "topic_patterns": ["String"],
    "entities": ["String"],
    "serp_features": ["String"]
  },
  "comparison_table": {
    "rows": [
      {
        "metric": "Search Intent",
        "our_page": "Targeting",
        "competitor_1": "String",
        "competitor_2": "String",
        "competitor_3": "String"
      }
    ]
  },
  "topic_matrix": [
    { "topic": "String", "c1": "✓/✗", "c2": "✓/✗", "c3": "✓/✗", "our_page": "?", "priority": "HIGH|MEDIUM|LOW" }
  ],
  "keyword_gaps": [
    { "keyword": "String", "competitors": [1,2], "intent": "String", "recommended_section": "String", "priority": "HIGH|MEDIUM|LOW" }
  ],
  "entity_gaps": [
    { "entity": "String", "c1": "✓", "c2": "✗", "c3": "✓", "recommendation": "String" }
  ],
  "content_gaps": [
    { "gap": "String", "evidence": "String", "competitors": [1], "reason": "String", "action": "String", "priority": "HIGH|MEDIUM|LOW" }
  ],
  "our_website_advantages": [
    { "advantage": "String", "reason": "String" }
  ],
  "internal_link_strategy": [
    { "source_page": "String", "target_topic": "String", "reason": "String" }
  ],
  "trust_strategy": ["String"],
  "final_strategy": {
    "must_cover": ["String"],
    "should_cover": ["String"],
    "optional": ["String"],
    "differentiation": ["String"],
    "risks": ["String"],
    "do_not_copy": ["String"],
    "recommended_angle": "String",
    "structure_direction": "String"
  },
  "competitors": [
    {
      "index": 1,
      "page_type": "String",
      "primary_topic": "String",
      "search_intent": "String",
      "major_sections": ["String"],
      "faq_coverage": "String",
      "cta_strategy": "String",
      "strengths": ["String"],
      "weaknesses": ["String"],
      "freshness": { "is_fresh": true, "has_outdated_info": false },
      "trust_signals": ["String"],
      "schema": ["String"],
      "topics": ["String"],
      "keywords": ["String"],
      "entities": ["String"]
    }
  ]
}
`;

  const text = await checkCacheOrGenerate(
    { cacheKey, operation: 'generate_competitor_analysis', phase: '1.2', ttlDays: AI_CACHE_TTL.phase1_2, forceBypass: forceRegenerate },
    () => generateText(prompt, { 
      responseMimeType: "application/json", 
      temperature: 0.2,
      validateFn: (t) => {
        let cleanText = typeof t === 'string' ? t : JSON.stringify(t);
        const match = cleanText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
        if (match) {
          cleanText = match[1];
        } else {
          const firstBrace = cleanText.indexOf('{');
          const lastBrace = cleanText.lastIndexOf('}');
          if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
            cleanText = cleanText.substring(firstBrace, lastBrace + 1);
          }
        }
        // Will throw error if invalid, triggering retry
        JSON.parse(cleanText);
      }
    })
  );
  
  let cleanText = typeof text === 'string' ? text : JSON.stringify(text);
  const match = cleanText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (match) {
    cleanText = match[1];
  } else {
    const firstBrace = cleanText.indexOf('{');
    const lastBrace = cleanText.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      cleanText = cleanText.substring(firstBrace, lastBrace + 1);
    }
  }
  
  return JSON.parse(cleanText);
}

export async function processPhase1_2Job(jobId, projectId, keywordId, forceRegenerate = false) {
  try {
    await prisma.phase1_2Job.update({
      where: { id: jobId },
      data: { status: 'crawling', progress: 10 }
    });

    const keyword = await prisma.keyword.findUnique({
      where: { id: keywordId },
      include: { metrics: true }
    });

    const project = await prisma.project.findUnique({ where: { id: projectId } });
    
    // Fetch Phase 1.1 Recommendation (Baseline)
    const phase1Setup = await prisma.pageSetupRecommendation.findUnique({
      where: { keyword_id: keywordId }
    });
    const contentRec = await prisma.contentRecommendation.findUnique({
      where: { keyword_id: keywordId }
    });

    if (!phase1Setup || !contentRec) {
      throw new Error("Missing Phase 1.1 Page Setup or Phase 0 Topic Recommendation.");
    }

    const baseline = {
      planned_url: phase1Setup.approved_url || phase1Setup.recommended_url,
      title: phase1Setup.approved_meta_title || phase1Setup.recommended_meta_title,
      meta_description: phase1Setup.approved_meta_description || phase1Setup.recommended_meta_description,
      topic: contentRec.selected_topic,
      content_type: contentRec.selected_content_type
    };

    const websiteProfile = await prisma.websiteProfile.findUnique({
      where: { project_id: projectId },
      include: { services: true, topics: true, important_pages: true }
    });

    // 1. Get SERP
    const serpProvider = new DuckDuckGoSerpProvider();
    const serpData = await serpProvider.getSerpData({
      keyword: keyword.keyword,
      region: keyword.target_region,
      language: keyword.target_language
    });

    // Store SERP
    const serpSnapshot = await prisma.serpSnapshot.create({
      data: {
        keyword_id: keywordId,
        region: keyword.target_region,
        language: keyword.target_language,
        provider: serpProvider.name,
        raw_json: serpData
      }
    });

    // 2. Identify Top 3 Competitors (filter out our domain)
    const competitors = [];
    let rank = 1;
    for (const result of (serpData.organic_results || [])) {
      if (competitors.length >= 3) break;
      if (result.url.includes(project.normalized_domain)) continue;
      
      competitors.push({
        rank: rank++,
        url: result.url,
        title: result.title,
        snippet: result.description
      });
    }

    await prisma.phase1_2Job.update({ where: { id: jobId }, data: { progress: 30 } });

    // 3. Crawl Competitors
    const crawledCompetitors = [];
    for (const comp of competitors) {
      const crawlData = await crawlCompetitorPage(comp.url);
      crawledCompetitors.push({
        ...comp,
        ...crawlData // adds word_count, h1, text, etc
      });
    }

    await prisma.phase1_2Job.update({
      where: { id: jobId },
      data: { status: 'analyzing', progress: 60 }
    });

    // 4. Generate AI Intelligence
    const cacheKey = buildCacheKey(['generate_competitor_analysis_adv', keywordId, phase1Setup.updated_at?.getTime(), serpSnapshot.id, websiteProfile?.updated_at?.getTime()]);

    const serpDataTop10 = (serpData.organic_results || []).slice(0, 10).map((r, i) => ({
      rank: i + 1,
      url: r.url,
      title: r.title,
      description: r.description
    }));

    const aiResult = await generatePhase1_2Intelligence(
      keyword,
      baseline,
      crawledCompetitors.map(c => ({
         rank: c.rank, url: c.url, title: c.title, word_count: c.word_count,
         h1: c.h1, h2s: c.h2s, h3s: c.h3s,
         h1_count: c.h1_count, h2_count: c.h2_count,
         internal_links: c.internal_links_count, external_links: c.external_links_count,
         has_schema: c.has_schema, images: c.image_count, 
         text_content: c.visible_text_content ? c.visible_text_content.substring(0, 2000) : ''
      })),
      serpDataTop10,
      websiteProfile,
      cacheKey,
      forceRegenerate
    );

    await prisma.phase1_2Job.update({ where: { id: jobId }, data: { progress: 90 } });

    // 5. Store Results
    const analysis = await prisma.competitorAnalysis.upsert({
      where: { keyword_id: keywordId },
      update: {
        phase1_2_job_id: jobId,
        our_page_baseline: baseline,
        comparison_table: aiResult.comparison_table,
        top_10_patterns: aiResult.top_10_patterns,
        topic_matrix: aiResult.topic_matrix,
        keyword_gaps: aiResult.keyword_gaps,
        entity_gaps: aiResult.entity_gaps,
        content_gaps: aiResult.content_gaps,
        our_website_advantages: aiResult.our_website_advantages,
        internal_link_strategy: aiResult.internal_link_strategy,
        trust_strategy: aiResult.trust_strategy,
        final_strategy: aiResult.final_strategy,
      },
      create: {
        keyword_id: keywordId,
        phase1_2_job_id: jobId,
        our_page_baseline: baseline,
        comparison_table: aiResult.comparison_table,
        top_10_patterns: aiResult.top_10_patterns,
        topic_matrix: aiResult.topic_matrix,
        keyword_gaps: aiResult.keyword_gaps,
        entity_gaps: aiResult.entity_gaps,
        content_gaps: aiResult.content_gaps,
        our_website_advantages: aiResult.our_website_advantages,
        internal_link_strategy: aiResult.internal_link_strategy,
        trust_strategy: aiResult.trust_strategy,
        final_strategy: aiResult.final_strategy,
      }
    });

    // Clean up old competitor pages for this analysis if upserted
    await prisma.competitorPageData.deleteMany({
      where: { analysis_id: analysis.id }
    });

    const scores = [];
    for (let i = 0; i < crawledCompetitors.length; i++) {
      const comp = crawledCompetitors[i];
      const summaryInfo = (aiResult.competitors || []).find(s => s.index === comp.rank) || {};
      
      const metricsForScore = {
        on_page_metrics: {
          word_count: comp.word_count,
          h2_count: comp.h2_count,
          internal_links_count: comp.internal_links_count,
          has_schema: comp.has_schema
        },
        content_structure: { search_intent: summaryInfo.search_intent },
        topics: summaryInfo.topics,
        trust_signals: summaryInfo.trust_signals,
        freshness: summaryInfo.freshness
      };
      const scoreObj = calculateCompetitiveScore(metricsForScore);

      await prisma.competitorPageData.create({
        data: {
          analysis_id: analysis.id,
          rank: comp.rank,
          domain: comp.domain || new URL(comp.url).hostname,
          url: comp.url,
          title: comp.title,
          snippet: comp.snippet,
          status_code: comp.status_code,
          on_page_metrics: {
            word_count: comp.word_count,
            h1_count: comp.h1_count,
            h2_count: comp.h2_count,
            internal_links_count: comp.internal_links_count,
            external_links_count: comp.external_links_count,
            image_count: comp.image_count,
            has_schema: comp.has_schema
          },
          content_structure: {
            page_type: summaryInfo.page_type,
            primary_topic: summaryInfo.primary_topic,
            search_intent: summaryInfo.search_intent,
            major_sections: summaryInfo.major_sections,
            faq_coverage: summaryInfo.faq_coverage,
            cta_strategy: summaryInfo.cta_strategy
          },
          summary: {
            strengths: summaryInfo.strengths,
            weaknesses: summaryInfo.weaknesses,
          },
          topics: summaryInfo.topics,
          keywords: summaryInfo.keywords,
          entities: summaryInfo.entities,
          strengths: summaryInfo.strengths,
          weaknesses: summaryInfo.weaknesses,
          freshness: summaryInfo.freshness,
          trust_signals: summaryInfo.trust_signals,
          schema: summaryInfo.schema
        }
      });

      // Also compute a competitive score in the overall analysis using the JS scoring engine
      scores.push({ rank: comp.rank, url: comp.url, domain: comp.domain, score: scoreObj });
    }

    // Save the computed scores back to the analysis
    await prisma.competitorAnalysis.update({
      where: { id: analysis.id },
      data: { score: scores }
    });

    // Mark job completed
    await prisma.phase1_2Job.update({
      where: { id: jobId },
      data: {
        status: 'awaiting_user_decision',
        progress: 100,
        completed_at: new Date()
      }
    });

  } catch (error) {
    console.error("Phase 1.2 Job Error:", error);
    await prisma.phase1_2Job.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        error_message: error.message || 'Unknown error'
      }
    });
  }
}
