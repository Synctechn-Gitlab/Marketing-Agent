import { describe, it, expect, vi, beforeEach } from 'vitest';
import { isPrivateIp, verifyWebsite } from '../src/lib/seo/verifier';
import dns from 'dns/promises';

vi.mock('dns/promises', () => ({
  default: {
    lookup: vi.fn()
  }
}));

describe('SEO Verifier - SSRF Protection', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('blocks localhost (127.0.0.1)', async () => {
    dns.lookup.mockResolvedValue({ address: '127.0.0.1' });
    const result = await isPrivateIp('localhost');
    expect(result).toBe(true);
  });

  it('blocks internal IPv4 (192.168.1.1)', async () => {
    dns.lookup.mockResolvedValue({ address: '192.168.1.1' });
    const result = await isPrivateIp('internal.test');
    expect(result).toBe(true);
  });

  it('blocks internal IPv4 (10.0.0.5)', async () => {
    dns.lookup.mockResolvedValue({ address: '10.0.0.5' });
    const result = await isPrivateIp('internal.test');
    expect(result).toBe(true);
  });
  
  it('blocks internal IPv6 (::1)', async () => {
    dns.lookup.mockResolvedValue({ address: '::1' });
    const result = await isPrivateIp('localhost6');
    expect(result).toBe(true);
  });

  it('allows public IPs (8.8.8.8)', async () => {
    dns.lookup.mockResolvedValue({ address: '8.8.8.8' });
    const result = await isPrivateIp('google.com');
    expect(result).toBe(false);
  });
});

describe('SEO Verifier - Logic', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    global.fetch = vi.fn();
  });

  it('fails verification if SSRF protection triggers', async () => {
    dns.lookup.mockResolvedValue({ address: '127.0.0.1' });
    
    const result = await verifyWebsite('http://localhost');
    
    expect(result.verification_status).toBe('FAILED');
    expect(result.error_message).toContain('SSRF Prevention');
  });

  it('verifies a valid public website successfully', async () => {
    dns.lookup.mockResolvedValue({ address: '93.184.216.34' }); 
    
    // Mock the main page fetch
    global.fetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/html' }),
      text: () => Promise.resolve('<html><head><link rel="canonical" href="https://example.com" /></head><body></body></html>')
    }));
    
    // Mock robots.txt fetch
    global.fetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      text: () => Promise.resolve('User-agent: *\nSitemap: https://example.com/sitemap.xml')
    }));
    
    const result = await verifyWebsite('https://example.com');
    
    expect(result.verification_status).toBe('SUCCESS');
    expect(result.status_code).toBe(200);
    expect(result.canonical_url).toBe('https://example.com');
    expect(result.robots_exists).toBe(true);
    expect(result.sitemap_exists).toBe(true);
    expect(result.sitemap_url).toBe('https://example.com/sitemap.xml');
  });
});
