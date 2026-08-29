export function calculateCompetitiveScore(comp) {
  let score = 0;
  const breakdown = {};

  // 1. Intent Alignment (Max 20)
  if (comp.content_structure?.search_intent === 'Exact Match') {
    score += 20; breakdown.intent = 20;
  } else if (comp.content_structure?.search_intent === 'Partial Match') {
    score += 10; breakdown.intent = 10;
  } else {
    score += 0; breakdown.intent = 0;
  }

  // 2. Technical / Completeness (Max 20)
  let techScore = 0;
  const metrics = comp.on_page_metrics || {};
  if (metrics.word_count > 1000) techScore += 5;
  else if (metrics.word_count > 500) techScore += 2;
  
  if (metrics.h2_count > 3) techScore += 5;
  else if (metrics.h2_count > 0) techScore += 2;

  if (metrics.internal_links_count > 5) techScore += 5;
  if (metrics.has_schema) techScore += 5;

  score += techScore;
  breakdown.technical = techScore;

  // 3. Trust & E-E-A-T (Max 20)
  let trustScore = 0;
  const trust = comp.trust_signals || [];
  if (trust.length > 0) trustScore += Math.min(20, trust.length * 5);
  score += trustScore;
  breakdown.trust = trustScore;

  // 4. Topic Coverage (Max 20)
  let topicScore = 0;
  const topics = comp.topics || [];
  if (topics.length > 0) topicScore += Math.min(20, topics.length * 3);
  score += topicScore;
  breakdown.topic_coverage = topicScore;

  // 5. Freshness (Max 20)
  let freshnessScore = 0;
  if (comp.freshness?.is_fresh) {
    freshnessScore = 20;
  } else if (comp.freshness?.has_outdated_info) {
    freshnessScore = 0;
  } else {
    // Default average freshness if unknown
    freshnessScore = 10;
  }
  score += freshnessScore;
  breakdown.freshness = freshnessScore;

  return {
    total: Math.min(100, score),
    breakdown
  };
}

export function calculateContentTypeFit(serpClassificationResult, keywordIntent, websiteProfile, keyword) {
  let blogScore = 0;
  let serviceScore = 0;

  const serpStatus = serpClassificationResult?.status || 'unavailable';
  const classifications = serpClassificationResult?.classifications || [];

  // 1. SERP Dominance (Max 50 points)
  let blogCount = 0;
  let serviceCount = 0;

  if (serpStatus === 'analyzed' || serpStatus === 'classification_failed') {
    for (const page of classifications) {
      if (page.type === 'blog') blogCount++;
      if (page.type === 'service_page') serviceCount++;
    }
    blogScore += blogCount * 5;
    serviceScore += serviceCount * 5;
  }

  // 2. Intent Match (Max 30 points)
  const intent = (keywordIntent || '').toLowerCase();
  const isIntentUnknown = !intent || intent === 'unknown' || intent === '';
  
  if (!isIntentUnknown) {
    if (intent.includes('commercial') || intent.includes('transactional')) {
      serviceScore += 30;
    } else if (intent.includes('informational')) {
      blogScore += 30;
    } else if (intent.includes('local') || intent.includes('navigational')) {
      serviceScore += 15;
    }
  }

  // 3. Website Alignment (Max 20 points)
  let websiteAlignment = 'Insufficient Data';
  let hasWebsiteData = false;

  if (websiteProfile && websiteProfile.services && websiteProfile.services.length > 0) {
    hasWebsiteData = true;
    const kw = keyword.toLowerCase();
    
    // Check if any service name or description contains the keyword
    const matchesService = websiteProfile.services.some(s => 
      s.name.toLowerCase().includes(kw) || kw.includes(s.name.toLowerCase()) ||
      (s.description && (s.description.toLowerCase().includes(kw) || kw.includes(s.description.toLowerCase())))
    );
    
    if (matchesService) {
      serviceScore += 20;
      websiteAlignment = 'Strong Service Match';
    } else {
      websiteAlignment = 'Low Match';
    }
  }

  // Cap scores
  blogScore = Math.min(100, blogScore);
  serviceScore = Math.min(100, serviceScore);

  // Determine Confidence and Recommendation
  const maxScore = Math.max(blogScore, serviceScore);
  let confidence = 'INSUFFICIENT';
  let recommended_type = null;

  if (serpStatus === 'unavailable' && isIntentUnknown && !hasWebsiteData) {
    confidence = 'INSUFFICIENT';
  } else if (maxScore < 20) {
    confidence = 'INSUFFICIENT';
  } else if (maxScore < 40) {
    confidence = 'LOW';
  } else if (maxScore < 60) {
    confidence = 'MEDIUM';
  } else {
    confidence = 'HIGH';
  }

  if (confidence !== 'INSUFFICIENT') {
    recommended_type = serviceScore >= blogScore ? 'landing_page' : 'blog';
  }

  // Generate clear, factual reason
  let reasonParts = [];
  
  if (isIntentUnknown) {
    reasonParts.push("Search intent is currently unknown.");
  } else {
    reasonParts.push(`Search intent is classified as ${keywordIntent}.`);
  }

  if (serpStatus === 'unavailable') {
    reasonParts.push("SERP data is currently unavailable.");
  } else if (serpStatus === 'classification_failed') {
    reasonParts.push(`SERP was analyzed but classification confidence is low. Found ${blogCount} blogs and ${serviceCount} service pages.`);
  } else {
    reasonParts.push(`SERP shows ${blogCount} blogs and ${serviceCount} service pages.`);
  }

  if (hasWebsiteData) {
    reasonParts.push(`Website alignment is determined as ${websiteAlignment}.`);
  } else {
    reasonParts.push("Insufficient website data for alignment scoring.");
  }

  if (confidence === 'INSUFFICIENT') {
    reasonParts.push("There is not enough strong evidence to make a confident recommendation.");
  } else if (recommended_type === 'landing_page') {
    reasonParts.push("Therefore, a Service/Landing page is the recommended fit for this keyword.");
  } else {
    reasonParts.push("Therefore, an Informational Blog post is the recommended fit for this keyword.");
  }

  return {
    blog_score: blogScore,
    service_page_score: serviceScore,
    recommended_type,
    confidence,
    reason: reasonParts.join(' '),
    serp_page_types: classifications,
    serp_status: serpStatus,
    website_alignment: websiteAlignment
  };
}
