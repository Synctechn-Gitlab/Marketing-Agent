import { generateText, validateAIProvider } from '@/lib/seo/ai-client';
import { prisma } from '@/lib/prisma';
import { checkCacheOrGenerate, buildCacheKey, AI_CACHE_TTL } from '@/lib/seo/ai-cache';

export async function generateWebsiteIntelligence(projectId) {
  // Ensure API key is present before heavy DB calls
  validateAIProvider();

  // 1. Fetch latest completed crawl job for this project
  const job = await prisma.crawlJob.findFirst({
    where: { project_id: projectId, status: 'completed' },
    orderBy: { started_at: 'desc' },
    include: { crawled_pages: true }
  });

  if (!job || !job.crawled_pages || job.crawled_pages.length === 0) {
    throw new Error('No completed crawl job found with pages for this project.');
  }

  // 2. Compress data for the LLM context window
  const payload = job.crawled_pages.map(p => ({
    url: p.url,
    title: p.title,
    meta_description: p.meta_description,
    h1: p.h1,
    h2: p.h2
  }));

  const prompt = `
  You are an expert SEO Website Intelligence Analyzer.
  Analyze the following crawled pages of a website and extract structured facts.
  DO NOT invent, hallucinate, or estimate any data. If you are not sure, omit it.
  Every extracted fact (industry, service, topic, location) MUST include the exact source_url(s) where it was found in an array.

  Return EXACTLY a JSON object matching this schema:
  {
    "business_description": "A concise summary of what this business does, or null if unclear",
    "industries": [ { "name": "Industry name", "source_urls": ["url1", "url2"] } ],
    "services": [ { "name": "Service name", "description": "Short description or null", "source_urls": ["url1"] } ],
    "topics": [ { "name": "Major topic or category", "source_urls": ["url1"] } ],
    "locations": [ { "name": "City/Region name", "address": "Full address or null", "source_urls": ["url1"] } ],
    "important_pages": [ { "url": "url", "page_type": "contact | blog | product | landing", "confidence_score": 0.95 } ]
  }
  
  Crawled Data:
  ${JSON.stringify(payload)}
  `;

  // 3. Request LLM generation
  const cacheKey = buildCacheKey(['generate_website_profile', projectId, job.id]);
  let data;
  try {
    const rawJson = await checkCacheOrGenerate(
      { cacheKey, operation: 'generate_website_profile', phase: '0', ttlDays: null },
      () => generateText(prompt, { phase: '0', operation: 'generate_website_profile', responseMimeType: 'application/json' })
    );
    // If it's already an object from cache, JSON.parse will fail, so check type
    if (typeof rawJson === 'string') {
      const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      data = JSON.parse(cleaned);
    } else {
      data = rawJson;
    }
  } catch (e) {
    throw new Error('Failed to parse AI response as JSON.');
  }

  // Ensure default empty arrays if missing
  const industries = Array.isArray(data.industries) ? data.industries : [];
  const services = Array.isArray(data.services) ? data.services : [];
  const topics = Array.isArray(data.topics) ? data.topics : [];
  const locations = Array.isArray(data.locations) ? data.locations : [];
  const important_pages = Array.isArray(data.important_pages) ? data.important_pages : [];

  // 4. Save to Database
  // Delete existing profile if present to overwrite
  await prisma.websiteProfile.deleteMany({ where: { project_id: projectId } });

  const profile = await prisma.websiteProfile.create({
    data: {
      project_id: projectId,
      business_description: data.business_description || null,
      industries: industries.length > 0 ? industries : null,
      services: {
        create: services.map(s => ({
          name: s.name || 'Unknown',
          description: s.description || null,
          source_urls: s.source_urls || []
        }))
      },
      topics: {
        create: topics.map(t => ({
          name: t.name || 'Unknown',
          source_urls: t.source_urls || []
        }))
      },
      locations: {
        create: locations.map(l => ({
          name: l.name || 'Unknown',
          address: l.address || null,
          source_urls: l.source_urls || []
        }))
      },
      important_pages: {
        create: important_pages.map(p => ({
          url: p.url || '',
          page_type: p.page_type || 'landing',
          confidence_score: p.confidence_score || null
        }))
      }
    }
  });

  return profile;
}

export async function analyzeKeywordRelevance(keyword, metrics, websiteProfile, crawledPages) {
  validateAIProvider();

  const simplifiedPages = crawledPages.map(p => ({ url: p.url, title: p.title, h1: p.h1 }));

  const prompt = `
You are an expert SEO Analyst.
Analyze this keyword against the provided website data.

Website Profile:
${JSON.stringify(websiteProfile, null, 2)}

Keyword: "${keyword}"
Target Metrics (Real Data):
Search Volume: ${metrics.search_volume}
KD: ${metrics.keyword_difficulty}
Intent: ${metrics.search_intent}

Task:
Evaluate if this keyword is a good target for this business. 
1. Determine Search Intent (Informational, Commercial, Transactional, Navigational, Local).
2. Rate Website Relevance (High, Medium, Low).
3. Rate Opportunity Score (High, Medium, Low).
4. Decide whether to PROCEED (is_recommended: true) or NOT RECOMMENDED (is_recommended: false).
5. Provide a brief reason.
6. If NOT RECOMMENDED, suggest exactly 2-3 better alternative keywords that perfectly match the business. Otherwise, return an empty array for alternatives.

Return strictly valid JSON matching this schema:
{
  "search_intent": "Commercial",
  "website_relevance": "High",
  "opportunity_score": "High",
  "is_recommended": true,
  "recommendation_reason": "Directly matches...",
  "alternatives": [
    {
      "keyword": "alternative 1",
      "search_volume": 1200,
      "keyword_difficulty": 40,
      "competition": 0.5,
      "search_intent": "Informational",
      "website_relevance": "High",
      "opportunity_score": "High",
      "recommendation_reason": "Why this is better"
    }
  ]
}
`;

  const cacheKey = buildCacheKey(['analyze_keyword', keyword, websiteProfile?.updated_at?.getTime()]);

  try {
    const responseText = await checkCacheOrGenerate(
      { cacheKey, operation: 'analyze_keyword', phase: '0', ttlDays: AI_CACHE_TTL.keyword_analysis },
      () => generateText(prompt, { phase: '0', operation: 'analyze_keyword', responseMimeType: 'application/json', temperature: 0.2 })
    );

    let parsed = responseText;
    if (typeof responseText === 'string') {
      const cleaned = responseText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = JSON.parse(cleaned);
    }
    return parsed;
  } catch (error) {
    console.error("Gemini Keyword Analysis Error:", error);
    throw new Error("Failed to analyze keyword relevance.");
  }
}

export async function generateContentStrategy(keywordObj, websiteProfile, crawledPages) {
  validateAIProvider();

  const simplifiedPages = crawledPages.map(p => ({ url: p.url, title: p.title, h1: p.h1 }));

  const prompt = `
You are an expert SEO Strategist. 
The user has approved targeting the keyword "${keywordObj.keyword}" (SV: ${keywordObj.search_volume}, KD: ${keywordObj.keyword_difficulty}).

Website Profile:
${JSON.stringify(websiteProfile, null, 2)}

Existing Pages:
${JSON.stringify(simplifiedPages, null, 2)}

Task:
Generate a content strategy.
1. Check for cannibalization: Does an existing page already target this?
2. Recommend a Service Page strategy (either optimize an existing page or create a new one).
3. Recommend 2-3 Blog Topics to build a cluster around this keyword.

Return strictly valid JSON:
{
  "cannibalization_warnings": [
    { "existing_url": "/services/ai", "warning": "Already targets AI terms." }
  ],
  "service_pages": [
    {
      "action": "OPTIMIZE_EXISTING" | "CREATE_NEW",
      "topic": "String",
      "primary_keyword": "String",
      "secondary_keywords": ["String"],
      "search_intent": "String",
      "recommended_url": "String",
      "suggested_h1": "String",
      "target_audience": "String",
      "core_services": ["String"],
      "recommended_sections": ["String"],
      "internal_linking_opportunities": ["String"],
      "cta_recommendation": "String"
    }
  ],
  "blog_topics": [
    {
      "topic": "String",
      "primary_keyword": "String",
      "secondary_keywords": ["String"],
      "search_intent": "String",
      "content_type": "String",
      "why_it_matters": "String",
      "recommended_url": "String",
      "suggested_h1": "String"
    }
  ],
  "priority": "HIGH" | "MEDIUM" | "LOW"
}
`;

  const cacheKey = buildCacheKey(['generate_strategy', keywordObj.id, websiteProfile?.updated_at?.getTime()]);

  try {
    const responseText = await checkCacheOrGenerate(
      { cacheKey, operation: 'generate_strategy', phase: '0', ttlDays: AI_CACHE_TTL.content_strategy },
      () => generateText(prompt, { phase: '0', operation: 'generate_strategy', responseMimeType: "application/json", temperature: 0.3 })
    );

    let parsed = responseText;
    if (typeof responseText === 'string') {
      const cleaned = responseText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = JSON.parse(cleaned);
    }
    return parsed;
  } catch (error) {
    console.error("Gemini Content Strategy Error:", error);
    throw new Error("Failed to generate content strategy.");
  }
}

export async function generateTopicRecommendation(keywordObj, metrics, websiteProfile, serpData, contentType) {
  validateAIProvider();

  const prompt = `
You are an expert SEO Strategist. 
The user wants to target the keyword "${keywordObj.keyword}" with a ${contentType === 'blog' ? 'Blog Post' : 'Landing / Service Page'}.

Target Region: ${keywordObj.target_region}
Target Language: ${keywordObj.target_language}

Real Keyword Metrics:
- Search Volume: ${metrics.search_volume ?? 'N/A'}
- Competition: ${metrics.competition ?? 'N/A'}
- CPC: $${metrics.cpc ?? 'N/A'}

Website Profile (What the business actually does):
${JSON.stringify(websiteProfile, null, 2)}

Actual SERP Landscape (What currently ranks):
${JSON.stringify(serpData, null, 2)}

Task:
Generate ONE primary recommended topic/title and TWO alternative variations based on the real data provided. 
The recommendation MUST:
1. Be directly relevant to the actual website's services/products. Do not invent services they do not offer.
2. Align with the selected content type (${contentType}).
3. Address content gaps identified in the SERP.
4. Assess the realistic ranking opportunity relative to the SERP competition and website relevance.

DO NOT promise rankings. Use evidence-based language (e.g. "Lower competitive opportunity relative to the analyzed SERP").

Return strictly valid JSON matching this schema:
{
  "primary_topic": {
    "title": "String - The recommended page title or H1",
    "search_intent": "String - (Informational, Commercial, etc) based on SERP",
    "opportunity": "Low | Medium | High",
    "website_relevance": "Low | Medium | High",
    "content_gap": "String - What this topic covers that competitors missed",
    "reason": "String - Why this is the best recommendation",
    "cannibalization_risk": "String - Any potential overlap with existing pages"
  },
  "alternative_topics": [
    { "title": "String - Alternative 1" },
    { "title": "String - Alternative 2" }
  ]
}
`;

  const cacheKey = buildCacheKey(['recommend_topic', keywordObj.id, contentType, serpData.id, websiteProfile?.updated_at?.getTime()]);

  try {
    const responseText = await checkCacheOrGenerate(
      { cacheKey, operation: 'recommend_topic', phase: '0', ttlDays: AI_CACHE_TTL.topic_recommendation },
      () => generateText(prompt, { phase: '0', operation: 'recommend_topic', responseMimeType: "application/json", temperature: 0.4 })
    );

    let parsed = responseText;
    if (typeof responseText === 'string') {
      const cleaned = responseText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = JSON.parse(cleaned);
    }
    return parsed;
  } catch (error) {
    console.error("Gemini Topic Recommendation Error:", error);
    throw new Error("Failed to generate topic recommendations.");
  }
}

export async function classifySerpPageTypes(serpData) {
  validateAIProvider();
  if (!serpData || serpData.status === 'failed' || serpData.error) {
    return { status: 'unavailable', classifications: [] };
  }

  const results = serpData.organic_results?.slice(0, 10) || [];
  if (results.length === 0) {
    return { status: 'analyzed', classifications: [] };
  }

  const prompt = `
You are an expert SEO Analyst.
Classify the following Search Engine Results Page (SERP) URLs into one of these strict categories:
- "blog" (Informational articles, guides, listicles, tutorials)
- "service_page" (Landing pages, service offerings, business homepages offering services)
- "ecom" (Product pages, category pages for e-commerce)
- "other" (Forums, directories, completely unrelated)

Here are the Top 10 results:
${JSON.stringify(results.map(r => ({ url: r.url, title: r.title, snippet: r.snippet })), null, 2)}

Return strictly valid JSON in this exact format:
{
  "classifications": [
    { "url": "https://example.com/...", "type": "blog" }
  ]
}
`;

  const cacheKey = buildCacheKey(['classify_serp', serpData.id]);

  try {
    const responseText = await checkCacheOrGenerate(
      { cacheKey, operation: 'classify_serp', phase: '0', ttlDays: 30 },
      () => generateText(prompt, { phase: '0', operation: 'classify_serp', responseMimeType: "application/json", temperature: 0.1 })
    );

    let parsed = responseText;
    if (typeof responseText === 'string') {
      const cleaned = responseText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = JSON.parse(cleaned);
    }
    return { status: 'analyzed', classifications: parsed.classifications || [] };
  } catch (error) {
    console.error("Gemini SERP Classification Error:", error);
    // Fallback classification if LLM fails
    return {
      status: 'classification_failed',
      classifications: results.map(r => {
        let type = 'other';
        const u = r.url.toLowerCase();
        if (u.includes('/blog/') || u.includes('/article/') || u.includes('/guide/')) type = 'blog';
        else if (u.includes('/services/') || u.includes('/solutions/')) type = 'service_page';
        return { url: r.url, type };
      })
    };
  }
}

