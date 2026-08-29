import { load } from 'cheerio';

export async function crawlCompetitorPage(url) {
  const normalizedUrl = new URL(url);
  const domain = normalizedUrl.hostname;

  let res;
  try {
    res = await fetch(url, {
       headers: { 'User-Agent': 'SEO-Platform-Agent/1.0' },
       signal: AbortSignal.timeout(10000)
    });
  } catch (err) {
    return { status_code: null, error: err.message };
  }

  const pageData = {
    status_code: res.status,
    url: res.url,
    domain: domain,
  };

  if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) {
    pageData.error = `Invalid status or content type: ${res.status}`;
    return pageData;
  }

  const bodyText = await res.text();
  const $ = load(bodyText);
  
  pageData.title = $('title').text() || null;
  pageData.meta_description = $('meta[name="description"]').attr('content') || null;
  pageData.canonical_url = $('link[rel="canonical"]').attr('href') || null;
  pageData.robots_meta = $('meta[name="robots"]').attr('content') || null;
  
  const h1s = $('h1').map((i, el) => $(el).text().trim()).get();
  const h2s = $('h2').map((i, el) => $(el).text().trim()).get();
  const h3s = $('h3').map((i, el) => $(el).text().trim()).get();
  
  pageData.h1_count = h1s.length;
  pageData.h2_count = h2s.length;
  pageData.h1 = h1s;
  pageData.h2s = h2s;
  pageData.h3s = h3s;
  
  let internalCount = 0;
  let externalCount = 0;
  
  $('a[href]').each((i, el) => {
    let href = $(el).attr('href');
    try {
      const linkUrl = new URL(href, res.url);
      if (linkUrl.protocol !== 'http:' && linkUrl.protocol !== 'https:') return;
      if (linkUrl.hostname === domain || linkUrl.hostname.endsWith(domain)) {
        internalCount++;
      } else {
        externalCount++;
      }
    } catch(e) { }
  });

  pageData.internal_links_count = internalCount;
  pageData.external_links_count = externalCount;
  
  const images = $('img');
  pageData.image_count = images.length;
  pageData.images_missing_alt = images.filter((i, el) => !$(el).attr('alt')).length;
  
  pageData.has_schema = $('script[type="application/ld+json"]').length > 0;

  // Remove scripts, styles for word count
  $('script, style, noscript, iframe, svg, nav, footer, header').remove();
  const text = $('body').text().replace(/\s+/g, ' ').trim();
  pageData.visible_text_content = text.substring(0, 15000); // 15k chars for AI
  pageData.word_count = text ? text.split(/\s+/).length : 0;

  return pageData;
}
