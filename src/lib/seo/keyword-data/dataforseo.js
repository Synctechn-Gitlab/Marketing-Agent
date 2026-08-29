import { KeywordDataProvider } from './provider-interface';

export class DataForSEOProvider extends KeywordDataProvider {
  constructor() {
    super('DataForSEO');
    this.login = process.env.DATAFORSEO_LOGIN;
    this.password = process.env.DATAFORSEO_PASSWORD;
  }

  async getMetrics({ keyword, region, language }) {
    if (!this.login || !this.password) {
      throw new Error('API unavailable: DataForSEO credentials not configured.');
    }

    const endpoint = 'https://api.dataforseo.com/v3/dataforseo_labs/google/keyword_metrics/live';
    const requestPayload = [
      {
        keyword: keyword,
        location_name: region,
        language_name: language
      }
    ];

    try {
      const auth = btoa(`${this.login}:${this.password}`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${auth}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestPayload)
      });

      const responsePayload = await res.json().catch(() => ({}));

      if (res.status === 401 || res.status === 403) {
        throw new Error('invalid credentials');
      }
      if (res.status === 429) {
         throw new Error('rate limit');
      }
      if (!res.ok) {
         throw new Error(`API error: ${res.status}`);
      }

      // Check if keyword found
      if (
        responsePayload.tasks &&
        responsePayload.tasks[0] &&
        responsePayload.tasks[0].result &&
        responsePayload.tasks[0].result[0] &&
        responsePayload.tasks[0].result[0].items &&
        responsePayload.tasks[0].result[0].items.length > 0
      ) {
        const item = responsePayload.tasks[0].result[0].items[0];
        const metrics = item.keyword_info || {};

        return {
          search_volume: metrics.search_volume ?? null,
          keyword_difficulty: metrics.keyword_difficulty ?? null,
          competition: metrics.competition_level ?? null,
          cpc: metrics.cpc ?? null,
          trend: metrics.monthly_searches ?? null,
          source: this.name,
          raw_request: requestPayload,
          raw_response: responsePayload,
          status_code: res.status,
          endpoint
        };
      }

      // Keyword not found or unsupported region
      return {
          search_volume: null,
          keyword_difficulty: null,
          competition: null,
          cpc: null,
          trend: null,
          source: this.name,
          raw_request: requestPayload,
          raw_response: responsePayload,
          status_code: res.status,
          endpoint
      };

    } catch (error) {
      if (error.message.includes('fetch') || error.message.includes('network') || error.message.includes('ECONNREFUSED')) {
        throw new Error('API unavailable');
      }
      throw error;
    }
  }
}
