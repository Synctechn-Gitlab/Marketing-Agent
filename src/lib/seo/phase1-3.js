import { prisma } from '@/lib/prisma';
import { generateText } from '@/lib/seo/ai-client';
import { checkCacheOrGenerate, buildCacheKey, AI_CACHE_TTL } from '@/lib/seo/ai-cache';
import { normalizeUrl } from '@/lib/seo/url-utils';

export async function processPhase1_3Job(projectId, keywordId, forceRegenerate = false) {
  try {
    const job = await prisma.phase1_3Job.findUnique({ where: { keyword_id: keywordId } });

    // 2. Load all prerequisite data
    const keyword = await prisma.keyword.findUnique({
      where: { id: keywordId },
      include: {
        recommendation: true,
        page_setup: true,
        metrics: { orderBy: { retrieved_at: 'desc' }, take: 1 },
        competitor_analyses: { include: { competitor_pages: true } },
        serp_snapshots: { orderBy: { retrieved_at: 'desc' }, take: 1 },
        project: { include: { website_profile: { include: { services: true, topics: true, locations: true, important_pages: true } } } }
      }
    });

    if (!keyword || !keyword.recommendation || !keyword.page_setup || !keyword.competitor_analyses[0]) {
      throw new Error('Missing prerequisite phase data. Complete Phases 0, 1.1, and 1.2 first.');
    }

    const phase0 = keyword.recommendation;
    const phase1_1 = keyword.page_setup;
    const phase1_2 = keyword.competitor_analyses[0];
    const website = keyword.project.website_profile;
    const metrics = keyword.metrics[0];
    const serp = keyword.serp_snapshots[0];
    const projectDomain = keyword.project.normalized_domain;

    // Fetch CrawledPage inventory
    const latestCrawlJob = await prisma.crawlJob.findFirst({
      where: { project_id: projectId, status: 'completed' },
      orderBy: { completed_at: 'desc' }
    });
    
    let crawledPages = [];
    if (latestCrawlJob) {
      crawledPages = await prisma.crawledPage.findMany({
        where: { job_id: latestCrawlJob.id },
        select: { url: true, title: true }
      });
    }

    // Always ensure homepage is a candidate
    const existingUrls = new Set(crawledPages.map(p => normalizeUrl(p.url, projectDomain)));
    if (!existingUrls.has(normalizeUrl('/', projectDomain))) {
      crawledPages.push({ url: '/', title: 'Homepage' });
      existingUrls.add(normalizeUrl('/', projectDomain));
    }

    // Include important pages if they exist
    if (website?.important_pages) {
      website.important_pages.forEach(page => {
        const norm = normalizeUrl(page.url, projectDomain);
        if (!existingUrls.has(norm)) {
          crawledPages.push({ url: page.url, title: `Important Page: ${page.page_type || 'Custom'}` });
          existingUrls.add(norm);
        }
      });
    }

    // Helper to add JSON source_urls
    const addSourceUrls = (items, prefix) => {
      if (!items) return;
      items.forEach(item => {
        if (item.source_urls && Array.isArray(item.source_urls)) {
          item.source_urls.forEach(url => {
            const norm = normalizeUrl(url, projectDomain);
            if (!existingUrls.has(norm)) {
              crawledPages.push({ url, title: `${prefix}: ${item.name || 'Custom'}` });
              existingUrls.add(norm);
            }
          });
        }
      });
    };

    addSourceUrls(website?.services, 'Service');
    addSourceUrls(website?.topics, 'Topic');
    addSourceUrls(website?.locations, 'Location');

    // Build candidate set
    const sourceTopic = phase0.selected_topic?.toLowerCase() || '';
    const strategyTopics = (phase1_2.internal_link_strategy || []).map(s => s.target_topic?.toLowerCase()).filter(Boolean);
    const searchTerms = [sourceTopic, ...strategyTopics];
    
    let candidates = crawledPages.map(page => {
      let score = 0;
      const urlLower = page.url.toLowerCase();
      const titleLower = (page.title || '').toLowerCase();
      
      searchTerms.forEach(term => {
        if (!term) return;
        const words = term.split(/\s+/);
        words.forEach(word => {
          if (word.length < 4) return;
          if (urlLower.includes(word)) score += 2;
          if (titleLower.includes(word)) score += 1;
        });
      });
      return { ...page, score };
    });
    
    candidates.sort((a, b) => b.score - a.score);
    const topCandidates = candidates.slice(0, 100);

    // 3. Construct the massive Prompt Context
    await prisma.phase1_3Job.update({ where: { id: job.id }, data: { progress: 30 } });

    const context = `
You are an elite SEO Content Strategist. Your goal is to generate a complete Phase 1.3 SEO Content Blueprint.
This blueprint dictates exactly what content should be created, structured, and targeted for a specific keyword.
DO NOT WRITE THE FINAL ARTICLE. Only output the structured blueprint.

--- PHASE 0: APPROVED TOPIC ---
Target Keyword: ${keyword.keyword}
Target Region: ${keyword.target_region}
Topic: ${phase0.selected_topic}
Content Type: ${phase0.selected_content_type}
Search Intent (Initial): ${typeof phase0.primary_topic === 'string' ? JSON.parse(phase0.primary_topic).search_intent : phase0.primary_topic?.search_intent}

--- PHASE 1.1: PAGE SETUP ---
Approved URL: ${phase1_1.approved_url || phase1_1.recommended_url}
Approved Meta Title: ${phase1_1.approved_meta_title || phase1_1.recommended_meta_title}
Approved Meta Description: ${phase1_1.approved_meta_description || phase1_1.recommended_meta_description}

--- PHASE 1.2: ADVANCED COMPETITOR INTELLIGENCE ---
Final Strategy: ${JSON.stringify(phase1_2.final_strategy, null, 2)}
Topic Matrix: ${JSON.stringify(phase1_2.topic_matrix, null, 2)}
Content Gaps: ${JSON.stringify(phase1_2.content_gaps, null, 2)}
Keyword Gaps: ${JSON.stringify(phase1_2.keyword_gaps, null, 2)}
Entity Gaps: ${JSON.stringify(phase1_2.entity_gaps, null, 2)}
Our Website Advantages: ${JSON.stringify(phase1_2.our_website_advantages, null, 2)}
Internal Link Strategy: ${JSON.stringify(phase1_2.internal_link_strategy, null, 2)}
Trust Strategy: ${JSON.stringify(phase1_2.trust_strategy, null, 2)}
Competitors Analyzed:
${phase1_2.competitor_pages.map(p => `- Rank ${p.rank}: ${p.domain} (${p.url})`).join('\n')}

--- WEBSITE PROFILE ---
Business: ${website?.business_description || 'N/A'}
Services: ${website?.services?.map(s => s.name).join(', ') || 'N/A'}
Important Pages: ${website?.important_pages?.map(p => p.url).join(', ') || 'N/A'}

--- EXISTING WEBSITE PAGE INVENTORY (CANDIDATES) ---
${topCandidates.map(p => `- URL: ${p.url} (Title: ${p.title || 'N/A'})`).join('\n')}

--- INSTRUCTIONS ---
Using exactly the data above, generate a highly detailed section-by-section JSON blueprint for the page.

IMPORTANT:
You MUST generate all blueprint fields.
NEVER return null for any required field.
NEVER omit required fields.

FAQ REQUIREMENT:
Generate at least 5 FAQs.

INTERNAL LINKING RULES:
1. You MUST ONLY select target_page values from the supplied Existing Website Page Inventory.
2. NEVER invent, construct, guess, or modify a target URL.
3. target_page must exactly correspond to one of the supplied existing pages after URL normalization.
4. Do not create a target URL from a topic, keyword, service name, or URL slug.
5. Do not link a page to itself.
6. Try to find the most relevant existing page from the inventory. If none are a perfect match, you may link to the Homepage (/) or a top-level service page if contextually appropriate.
7. You MUST try your absolute best to provide at least 1 internal link from the inventory. Do not return an empty array unless the inventory is completely empty.
8. Phase 1.2 target_topic describes the desired topic; it does NOT represent an existing URL.

TRUST / E-E-A-T REQUIREMENT:
If trust_strategy is provided, convert it into concrete trust_elements.
Do not return null or [].
Since the schema expects an array of strings, format each string to include the element, category, placement, and reason (e.g., "Element: ... | Category: ... | Placement: ... | Reason: ...").

Every generated internal link and trust element must be actionable and derived from the supplied Phase 1.2 strategy.

Generate structured JSON matching exactly this schema (do NOT use markdown):

{
  "search_intent": {
    "primary_intent": "String",
    "secondary_intent": "String",
    "confidence": "String",
    "evidence": "String"
  },
  "primary_keyword": "String",
  "secondary_keywords": ["String"],
  "entities": ["String"],
  "h1": {
    "heading": "String",
    "reason": "String",
    "primary_keyword": "String"
  },
  "sections": [
    {
      "type": "H2 or H3",
      "heading": "String",
      "purpose": "String",
      "keywords": ["String"],
      "entities": ["String"],
      "intent": "String",
      "competitor_evidence": ["String"],
      "content_gap": ["String"],
      "priority": "HIGH, MEDIUM, LOW",
      "recommended_depth": "String"
    }
  ],
  "faqs": [
    {
      "question": "String",
      "intent": "String",
      "priority": "String",
      "reason": "String"
    }
  ],
  "internal_links": [
    {
      "source_page": "String",
      "target_page": "String",
      "suggested_anchor_topic": "String",
      "reason": "String",
      "priority": "String"
    }
  ],
  "external_references": [
    {
      "recommended_source_type": "String",
      "section": "String",
      "reason": "String"
    }
  ],
  "trust_elements": ["String (Include element, category, placement, reason)"],
  "content_depth": {
    "estimated_content_depth": "String",
    "reasoning": "String",
    "minimum_required_sections": 5
  },
  "cannibalization": {
    "status": "String",
    "conflicting_URLs": ["String"],
    "affected_keywords": ["String"],
    "recommendation": "String"
  },
  "differentiation_strategy": ["String"]
}
`;

    console.log("Phase 1.3 prompt context check:", { 
      hasInternalLinks: context.includes('Internal Link Strategy'), 
      hasTrust: context.includes('Trust Strategy') 
    });

    // 5. Call LLM
    const cacheKey = buildCacheKey(['generate_blueprint_v3', keywordId, phase1_2.updated_at?.getTime(), website?.updated_at?.getTime()]);

    const outputText = await checkCacheOrGenerate(
      { cacheKey, operation: 'generate_blueprint', phase: '1.3', ttlDays: AI_CACHE_TTL.phase1_3, forceBypass: forceRegenerate },
      async () => generateText(context, { 
        phase: '1.3',
        operation: 'generate_blueprint',
        responseMimeType: "application/json", 
        temperature: 0.7,
        validateFn: (text) => {
          let cleanText = typeof text === 'string' ? text : JSON.stringify(text);
          if (cleanText.startsWith('```json')) {
            cleanText = cleanText.replace(/^```json\s*/, '').replace(/\s*```$/, '');
          } else if (cleanText.startsWith('```')) {
            cleanText = cleanText.replace(/^```\s*/, '').replace(/\s*```$/, '');
          }
          const parsed = JSON.parse(cleanText);

          const requiredFields = [
            'search_intent', 'primary_keyword', 'secondary_keywords', 'entities',
            'h1', 'sections', 'faqs', 'internal_links', 'trust_elements',
            'external_references', 'content_depth', 'cannibalization', 'differentiation_strategy'
          ];

          for (const field of requiredFields) {
            if (parsed[field] === undefined || parsed[field] === null) {
              const err = new Error(`Missing required field in blueprint: ${field}`);
              err.status = 'validation_failed';
              throw err;
            }
          }

          if (!Array.isArray(parsed.faqs) || parsed.faqs.length < 5) {
            const err = new Error(`Insufficient FAQs. Required: 5, Found: ${parsed.faqs?.length || 0}`);
            err.status = 'validation_failed';
            throw err;
          }

          // Validate internal links
          const currentUrl = normalizeUrl(phase1_1.approved_url || phase1_1.recommended_url, projectDomain);
          const validUrls = new Set(crawledPages.map(p => normalizeUrl(p.url, projectDomain)));

          if (Array.isArray(parsed.internal_links)) {
            const seenTargets = new Set();
            const validLinks = [];
            
            for (const link of parsed.internal_links) {
              if (!link.target_page) continue;
              
              const normalizedTarget = normalizeUrl(link.target_page, projectDomain);
              
              if (normalizedTarget === currentUrl) {
                const err = new Error(`Validation failed: Cannot link page to itself (${link.target_page})`);
                err.status = 'validation_failed';
                throw err;
              }
              
              if (!validUrls.has(normalizedTarget)) {
                const err = new Error(`Validation failed: Hallucinated or external URL detected (${link.target_page}). You MUST only use URLs from the Existing Website Page Inventory.`);
                err.status = 'validation_failed';
                throw err;
              }

              if (!seenTargets.has(normalizedTarget)) {
                seenTargets.add(normalizedTarget);
                validLinks.push(link);
              }
            }
            parsed.internal_links = validLinks;
          } else {
            parsed.internal_links = [];
          }

          const hasTrustStrategy = phase1_2.trust_strategy && phase1_2.trust_strategy.length > 0;
          if (hasTrustStrategy && (!Array.isArray(parsed.trust_elements) || parsed.trust_elements.length === 0)) {
            const err = new Error('trust_elements array must be non-empty when trust_strategy is provided.');
            err.status = 'validation_failed';
            throw err;
          }
        }
      })
    );

    await prisma.phase1_3Job.update({ where: { id: job.id }, data: { progress: 80 } });
    
    let cleanText = typeof outputText === 'string' ? outputText : JSON.stringify(outputText);
    if (cleanText.startsWith('```json')) {
      cleanText = cleanText.replace(/^```json\s*/, '').replace(/\s*```$/, '');
    } else if (cleanText.startsWith('```')) {
      cleanText = cleanText.replace(/^```\s*/, '').replace(/\s*```$/, '');
    }
    const parsedData = JSON.parse(cleanText);

    // Deduplicate and normalize targets for final save
    if (Array.isArray(parsedData.internal_links)) {
      const finalSeen = new Set();
      const finalLinks = [];
      for (const link of parsedData.internal_links) {
        if (!link.target_page) continue;
        const normalized = normalizeUrl(link.target_page, projectDomain);
        if (!finalSeen.has(normalized)) {
          finalSeen.add(normalized);
          // Optional: replace target_page with normalized version so it's clean
          link.target_page = normalized;
          finalLinks.push(link);
        }
      }
      parsedData.internal_links = finalLinks;
    }

    // 6. Save Blueprint
    await prisma.contentBlueprint.upsert({
      where: { keyword_id: keywordId },
      update: {
        phase1_3_job_id: job.id,
        search_intent: parsedData.search_intent,
        primary_keyword: parsedData.primary_keyword,
        secondary_keywords: parsedData.secondary_keywords,
        entities: parsedData.entities,
        h1: parsedData.h1,
        sections: parsedData.sections,
        faqs: parsedData.faqs,
        internal_links: parsedData.internal_links,
        external_references: parsedData.external_references,
        trust_elements: parsedData.trust_elements,
        content_depth: parsedData.content_depth,
        cannibalization: parsedData.cannibalization,
        differentiation_strategy: parsedData.differentiation_strategy,
        approved_blueprint: false
      },
      create: {
        keyword_id: keywordId,
        phase1_3_job_id: job.id,
        search_intent: parsedData.search_intent,
        primary_keyword: parsedData.primary_keyword,
        secondary_keywords: parsedData.secondary_keywords,
        entities: parsedData.entities,
        h1: parsedData.h1,
        sections: parsedData.sections,
        faqs: parsedData.faqs,
        internal_links: parsedData.internal_links,
        external_references: parsedData.external_references,
        trust_elements: parsedData.trust_elements,
        content_depth: parsedData.content_depth,
        cannibalization: parsedData.cannibalization,
        differentiation_strategy: parsedData.differentiation_strategy,
        approved_blueprint: false
      }
    });

    // 7. Complete Job
    await prisma.phase1_3Job.update({
      where: { id: job.id },
      data: { status: 'awaiting_user_decision', progress: 100, completed_at: new Date() }
    });

  } catch (error) {
    console.error('Phase 1.3 Generation Error:', error);
    await prisma.phase1_3Job.updateMany({
      where: { keyword_id: keywordId },
      data: { status: 'failed', error_message: error.message }
    });
  }
}
