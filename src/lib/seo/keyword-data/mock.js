import { KeywordDataProvider } from './provider-interface';

export class MockKeywordProvider extends KeywordDataProvider {
  constructor() {
    super('Mock Keyword API');
  }

  async getMetrics({ keyword, region, language }) {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 800));

    // Generate plausible mock data based on the keyword string
    const isHighVolume = keyword.toLowerCase().includes('ai') || keyword.toLowerCase().includes('software');
    
    return {
      search_volume: isHighVolume ? 12500 : 1200,
      keyword_difficulty: isHighVolume ? 75.5 : 35.0,
      competition: isHighVolume ? 0.8 : 0.4,
      cpc: isHighVolume ? 15.50 : 2.50,
      trend: [100, 120, 110, 150, 180, 200, 210, 250, 300, 280, 310, 350],
      source: this.name,
      endpoint: 'mock://api.keyword.data/v1/metrics',
      status_code: 200,
      raw_request: { keyword, region, language },
      raw_response: { success: true, message: "Mock data generated successfully" }
    };
  }
}
