import { calculateContentTypeFit } from '../src/lib/seo/scoring';
import { classifySerpPageTypes } from '../src/lib/seo/intelligence';
import { DuckDuckGoSerpProvider } from '../src/lib/seo/serp-data/real-serp';
import { test } from 'vitest';

test('Real Data Verification', async () => {
  const provider = new DuckDuckGoSerpProvider();
  console.log('Fetching real SERP data for "enterprise seo services"...');
  const serpData = await provider.getSerpData({ keyword: 'enterprise seo services' });
  console.log('SERP Status:', serpData.status);
  console.log('Found Results:', serpData.organic_results.length);
  
  console.log('\nClassifying SERP (Requires Gemini)...');
  const classification = await classifySerpPageTypes(serpData);
  console.log('Classification Status:', classification.status);
  console.log('Classifications:', classification.classifications);
  
  console.log('\nCalculating Fit Score...');
  const fit = calculateContentTypeFit(
    classification, 
    'commercial', 
    { services: [{ name: 'Enterprise SEO' }] }, 
    'enterprise seo services'
  );
  console.log(JSON.stringify(fit, null, 2));
}, 30000);
