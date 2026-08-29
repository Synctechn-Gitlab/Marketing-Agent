export class SerpDataProvider {
  constructor(name) {
    this.name = name;
  }

  /**
   * Retrieves SERP data for a keyword, region, and language.
   * @param {Object} params
   * @param {string} params.keyword
   * @param {string} params.region
   * @param {string} params.language
   * @returns {Promise<{
   *   organic_results: Array<{ url: string, title: string, description: string }>,
   *   primary_intent: string,
   *   content_gap_opportunities: string[],
   *   source: string
   * }>}
   */
  async getSerpData(params) {
    throw new Error('getSerpData() must be implemented by the provider.');
  }
}
