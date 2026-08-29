import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GoogleAdsProvider } from '../src/lib/seo/keyword-data/google-ads';

// Mock global fetch
global.fetch = vi.fn();

describe('GoogleAdsProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN = 'test_dev_token';
    process.env.GOOGLE_ADS_CUSTOMER_ID = '1234567890';
    process.env.GOOGLE_ADS_ACCESS_TOKEN = 'test_access_token';
  });

  it('throws an error if credentials are not configured', async () => {
    delete process.env.GOOGLE_ADS_DEVELOPER_TOKEN;
    const provider = new GoogleAdsProvider();
    
    await expect(provider.getMetrics({ keyword: 'AI', region: 'US', language: 'en' }))
      .rejects
      .toThrow('API unavailable: Google Ads credentials not configured.');
  });

  it('throws an error if access token is missing', async () => {
    delete process.env.GOOGLE_ADS_ACCESS_TOKEN;
    const provider = new GoogleAdsProvider();
    
    await expect(provider.getMetrics({ keyword: 'AI', region: 'US', language: 'en' }))
      .rejects
      .toThrow('API unavailable: Google Ads access token missing.');
  });

  it('returns correctly parsed metrics on a successful API call', async () => {
    const mockFixture = {
      results: [{
        keywordMetrics: {
          avgMonthlySearches: "5400",
          competition: "HIGH",
          highTopOfPageBidMicros: "2500000",
          monthlySearchVolumes: [{ year: 2023, month: 10, searchVolume: 5000 }]
        }
      }]
    };

    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockFixture
    });

    const provider = new GoogleAdsProvider();
    const result = await provider.getMetrics({ keyword: 'AI', region: 'US', language: 'en' });

    expect(result.search_volume).toBe(5400);
    expect(result.keyword_difficulty).toBeNull(); // KD should be null for Google Ads
    expect(result.competition).toBe(1.0); // "HIGH" -> 1.0
    expect(result.cpc).toBe(2.5); // 2500000 micros -> 2.5
    expect(result.source).toBe('Google Ads API');
    expect(result.status_code).toBe(200);
    expect(result.trend.length).toBe(1);
    
    // Verify auth header
    expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      headers: expect.objectContaining({
        'Authorization': `Bearer test_access_token`,
        'developer-token': 'test_dev_token'
      })
    }));
  });

  it('handles rate limits correctly', async () => {
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({})
    });

    const provider = new GoogleAdsProvider();
    await expect(provider.getMetrics({ keyword: 'AI', region: 'US', language: 'en' }))
      .rejects
      .toThrow('rate limit');
  });

  it('handles invalid credentials correctly', async () => {
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({})
    });

    const provider = new GoogleAdsProvider();
    await expect(provider.getMetrics({ keyword: 'AI', region: 'US', language: 'en' }))
      .rejects
      .toThrow('invalid credentials');
  });

  it('returns nulls if keyword is not found in provider database', async () => {
    const emptyFixture = {
      results: [] // No keyword data
    };

    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => emptyFixture
    });

    const provider = new GoogleAdsProvider();
    const result = await provider.getMetrics({ keyword: 'UnknownKeyword123', region: 'US', language: 'en' });

    expect(result.search_volume).toBeNull();
    expect(result.keyword_difficulty).toBeNull();
    expect(result.competition).toBeNull();
    expect(result.cpc).toBeNull();
  });
});
