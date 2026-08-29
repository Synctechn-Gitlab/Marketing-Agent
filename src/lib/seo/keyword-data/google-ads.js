import { KeywordDataProvider } from './provider-interface';

export class GoogleAdsProvider extends KeywordDataProvider {
  constructor() {
    super('Google Ads API');
    this.developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN;
    this.customerId = process.env.GOOGLE_ADS_CUSTOMER_ID;
    this.accessToken = process.env.GOOGLE_ADS_ACCESS_TOKEN; // In a production app, this would be generated via a refresh token flow
  }

  async getMetrics({ keyword, region, language }) {
    if (!this.developerToken || !this.customerId) {
      throw new Error('API unavailable: Google Ads credentials not configured.');
    }

    if (!this.accessToken) {
       throw new Error('API unavailable: Google Ads access token missing.');
    }

    const endpoint = `https://googleads.googleapis.com/v17/customers/${this.customerId}:generateKeywordHistoricalMetrics`;
    
    // Note: In a robust implementation, region and language would be mapped to Google's geo/language constants.
    const requestPayload = {
      keywords: [keyword],
      keywordPlanNetwork: "GOOGLE_SEARCH"
    };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'developer-token': this.developerToken,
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
        responsePayload.results &&
        responsePayload.results.length > 0 &&
        responsePayload.results[0].keywordMetrics
      ) {
        const metrics = responsePayload.results[0].keywordMetrics;

        // Convert Google Ads HIGH/MEDIUM/LOW competition to a float if it is a string
        let competitionVal = metrics.competition;
        if (typeof competitionVal === 'string') {
           if (competitionVal === 'HIGH') competitionVal = 1.0;
           else if (competitionVal === 'MEDIUM') competitionVal = 0.5;
           else if (competitionVal === 'LOW') competitionVal = 0.1;
           else competitionVal = null;
        }

        return {
          search_volume: metrics.avgMonthlySearches ? parseInt(metrics.avgMonthlySearches) : null,
          keyword_difficulty: null, // Google Ads API does not provide Keyword Difficulty
          competition: competitionVal ?? null,
          cpc: metrics.highTopOfPageBidMicros ? (parseInt(metrics.highTopOfPageBidMicros) / 1000000) : null,
          trend: metrics.monthlySearchVolumes ?? null,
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
