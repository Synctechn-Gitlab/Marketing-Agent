import { SerpDataProvider } from './provider-interface';

export class MockSerpProvider extends SerpDataProvider {
  constructor() {
    super('Mock SERP API');
  }

  async getSerpData({ keyword, region, language }) {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 800));

    // For the sake of the mock, we generate plausible SERP data based on the keyword
    const isService = keyword.toLowerCase().includes('company') || keyword.toLowerCase().includes('services') || keyword.toLowerCase().includes('agency');
    
    return {
      status: "success",
      organic_results: [
        {
          url: `https://example.com/best-${keyword.replace(/\s+/g, '-')}`,
          title: `Top 10 ${keyword} Providers in 2026`,
          snippet: `Looking for ${keyword}? We review the best options...`
        },
        {
          url: `https://competitor.com/services/${keyword.replace(/\s+/g, '-')}`,
          title: `${keyword} Services | Expert Solutions`,
          snippet: `We offer enterprise-grade ${keyword} for scaling businesses.`
        },
        {
          url: `https://blog.com/what-is-${keyword.replace(/\s+/g, '-')}`,
          title: `What is ${keyword}? A Complete Guide`,
          snippet: `Everything you need to know about ${keyword} and how it works.`
        }
      ],
      primary_intent: isService ? "Commercial / Transactional" : "Informational",
      content_gap_opportunities: [
        "Lack of detailed pricing models in current SERP",
        "Few case studies demonstrating ROI",
        "Most pages lack depth on specific industry applications"
      ],
      source: this.name
    };
  }
}
