import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runCrawlJob } from '../src/lib/seo/crawler';
import { prisma } from '../src/lib/prisma';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    crawlJob: { update: vi.fn() },
    crawledPage: { create: vi.fn() }
  }
}));

vi.mock('../src/lib/seo/verifier', () => ({
  isPrivateIp: vi.fn().mockResolvedValue(false)
}));

describe('Crawler Logic', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    global.fetch = vi.fn();
  });

  it('crawls a page and extracts metadata successfully', async () => {
    // Mock robots.txt
    global.fetch.mockResolvedValueOnce({
      ok: true,
      text: async () => 'User-agent: *\nAllow: /'
    });

    // Mock HTML page
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      url: 'https://example.com/',
      headers: new Headers({ 'content-type': 'text/html' }),
      text: async () => `
        <html>
          <head>
            <title>Test Page</title>
            <meta name="description" content="This is a test description">
            <link rel="canonical" href="https://example.com/">
            <meta name="robots" content="index, follow">
            <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"}</script>
          </head>
          <body>
            <h1>Heading 1</h1>
            <h2>Heading 2</h2>
            <a href="/internal">Internal Link</a>
            <a href="https://external.com">External Link</a>
            <img src="/image.png" alt="Test Image">
            <img src="/image2.png"> 
            <p>Some visible text here.</p>
          </body>
        </html>
      `
    });

    // The internal link will trigger another fetch (depth 1)
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      url: 'https://example.com/internal',
      headers: new Headers({ 'content-type': 'text/html' }),
      text: async () => '<html><body><h1>Internal</h1></body></html>'
    });

    await runCrawlJob('job1', 'proj1', 'https://example.com/', { max_pages: 5, crawl_delay: 0 });

    // Assert Job update (started)
    expect(prisma.crawlJob.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'running' } })
    );

    // Assert Page creation for root
    expect(prisma.crawledPage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          url: 'https://example.com/',
          title: 'Test Page',
          meta_description: 'This is a test description',
          canonical_url: 'https://example.com/',
          robots_meta: 'index, follow',
          h1: ['Heading 1'],
          h2: ['Heading 2'],
          word_count: 12,
          internal_links: ['https://example.com/internal'],
          external_links: ['https://external.com/'],
          image_count: 2,
          images_missing_alt: 1,
        })
      })
    );

    // Assert Job completion (2 pages total crawled)
    expect(prisma.crawlJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'completed', total_pages_crawled: 2 })
      })
    );
  });
});
