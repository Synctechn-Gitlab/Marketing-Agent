export class KeywordDataProvider {
  constructor(name) {
    this.name = name;
  }

  /**
   * Retrieves keyword metrics for a specific region and language.
   * @param {Object} params
   * @param {string} params.keyword
   * @param {string} params.region
   * @param {string} params.language
   * @returns {Promise<{
   *   search_volume: number | null,
   *   keyword_difficulty: number | null,
   *   competition: number | null,
   *   cpc: number | null,
   *   trend: any | null,
   *   source: string,
   *   raw_request: any,
   *   raw_response: any,
   *   status_code: number,
   *   endpoint: string
   * }>}
   */
  async getMetrics(params) {
    throw new Error('getMetrics() must be implemented by the provider.');
  }
}
