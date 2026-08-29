import { load } from 'cheerio';
import robotsParser from 'robots-parser';
import { isPrivateIp } from './verifier';
import { prisma } from '@/lib/prisma';

/**
 * Runs a crawl job asynchronously.
 */
export async function runCrawlJob(jobId, projectId, startUrl, config) {
  await prisma.crawlJob.update({ where: { id: jobId }, data: { status: 'running' } });

  const { max_pages = 50, max_depth = 3, timeout = 5000, crawl_delay = 500 } = config;
  const baseUrl = new URL(startUrl);
  const domain = baseUrl.hostname;

  let robots = null;
  try {
    const robotsUrl = `${baseUrl.protocol}//${domain}/robots.txt`;
    const robotsRes = await fetch(robotsUrl, { signal: AbortSignal.timeout(timeout) });
    if (robotsRes.ok) {
      robots = robotsParser(robotsUrl, await robotsRes.text());
    }
  } catch (e) {
    // Ignore robots errors
  }

  const queue = [{ url: startUrl, depth: 0 }];
  const visited = new Set();
  let pagesCrawled = 0;

  try {
    while (queue.length > 0 && pagesCrawled < max_pages) {
      const current = queue.shift();
      
      // Normalize URL to remove fragments
      const normalizedUrl = new URL(current.url);
      normalizedUrl.hash = '';
      const urlToVisit = normalizedUrl.toString();

      if (visited.has(urlToVisit)) continue;
      visited.add(urlToVisit);

      if (current.depth > max_depth) continue;

      if (robots && !robots.isAllowed(urlToVisit, 'SEO-Platform-Agent/1.0')) {
        continue;
      }

      if (await isPrivateIp(normalizedUrl.hostname)) {
        continue;
      }
      
      if (pagesCrawled > 0 && crawl_delay > 0) {
        await new Promise(r => setTimeout(r, crawl_delay));
      }

      let res, bodyText;
      try {
        res = await fetch(urlToVisit, {
           headers: { 'User-Agent': 'SEO-Platform-Agent/1.0' },
           signal: AbortSignal.timeout(timeout)
        });
        
        if (res.ok && res.headers.get('content-type')?.includes('text/html')) {
          bodyText = await res.text();
        }
      } catch (err) {
        await prisma.crawledPage.create({
          data: { job_id: jobId, url: urlToVisit, error_message: err.message }
        });
        continue;
      }

      const pageData = {
        job_id: jobId,
        url: urlToVisit,
        status_code: res.status,
        final_url: res.url,
      };

      if (bodyText) {
        const $ = load(bodyText);
        
        pageData.title = $('title').text() || null;
        pageData.meta_description = $('meta[name="description"]').attr('content') || null;
        pageData.canonical_url = $('link[rel="canonical"]').attr('href') || null;
        pageData.robots_meta = $('meta[name="robots"]').attr('content') || null;
        
        pageData.h1 = $('h1').map((i, el) => $(el).text().trim()).get();
        pageData.h2 = $('h2').map((i, el) => $(el).text().trim()).get();
        pageData.h3 = $('h3').map((i, el) => $(el).text().trim()).get();
        
        const internalLinks = [];
        const externalLinks = [];
        
        $('a[href]').each((i, el) => {
          let href = $(el).attr('href');
          try {
            const linkUrl = new URL(href, res.url);
            if (linkUrl.protocol !== 'http:' && linkUrl.protocol !== 'https:') return;

            if (linkUrl.hostname === domain) {
              internalLinks.push(linkUrl.href);
              linkUrl.hash = '';
              const cleanLink = linkUrl.toString();
              if (!visited.has(cleanLink) && current.depth < max_depth) {
                // Ensure it's not already in the queue
                if (!queue.some(q => q.url === cleanLink)) {
                  queue.push({ url: cleanLink, depth: current.depth + 1 });
                }
              }
            } else {
              externalLinks.push(linkUrl.href);
            }
          } catch(e) { }
        });

        pageData.internal_links = [...new Set(internalLinks)];
        pageData.external_links = [...new Set(externalLinks)];
        
        const images = $('img');
        pageData.image_count = images.length;
        pageData.images_missing_alt = images.filter((i, el) => !$(el).attr('alt')).length;
        
        const schemas = [];
        $('script[type="application/ld+json"]').each((i, el) => {
           try { schemas.push(JSON.parse($(el).html())); } catch(e) {}
        });
        pageData.structured_data = schemas;

        $('script, style, noscript, iframe').remove();
        const text = $('body').text().replace(/\s+/g, ' ').trim();
        pageData.visible_text_content = text.substring(0, 10000); // Truncate safe
        pageData.word_count = text ? text.split(/\s+/).length : 0;
      }

      await prisma.crawledPage.create({ data: pageData });
      pagesCrawled++;
    }

    await prisma.crawlJob.update({
      where: { id: jobId },
      data: { status: 'completed', total_pages_crawled: pagesCrawled, completed_at: new Date() }
    });

  } catch (error) {
    await prisma.crawlJob.update({
      where: { id: jobId },
      data: { status: 'failed', error_message: error.message, completed_at: new Date() }
    });
  }
}
