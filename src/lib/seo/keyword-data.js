/**
 * Keyword Data API Service Stub
 * In Phase 0, this provides mocked "real" keyword metrics (Search Volume, KD, etc).
 * This acts as an abstraction layer to later be plugged into DataForSEO, SEMrush, or Ahrefs.
 */

export async function fetchKeywordMetrics(keyword, region, language) {
  console.log(`[Keyword API] Fetching real data for keyword: "${keyword}" in ${region}/${language}`);
  
  // Simulate API delay
  await new Promise(resolve => setTimeout(resolve, 800));

  const lengthScore = keyword.length;
  
  // Deterministic mock data based on the keyword string
  let sv = 15000;
  let kd = 45;
  let comp = 0.5;
  let cpc = 2.50;
  let intent = 'Commercial';

  if (keyword.toLowerCase().includes('how') || keyword.toLowerCase().includes('what')) {
    intent = 'Informational';
    sv = 25000;
    kd = 30;
    cpc = 0.50;
  } else if (keyword.toLowerCase().includes('buy') || keyword.toLowerCase().includes('services')) {
    intent = 'Transactional';
    sv = 5000;
    kd = 75;
    cpc = 15.00;
  }

  return {
    search_volume: sv + (lengthScore * 100),
    keyword_difficulty: Math.min(100, kd + lengthScore),
    competition: comp, 
    cpc: cpc,
    search_intent: intent,
    is_mocked: true 
  };
}
