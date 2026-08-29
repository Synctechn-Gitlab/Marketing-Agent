import { load } from 'cheerio';
import { SerpDataProvider } from './provider-interface';

export class DuckDuckGoSerpProvider extends SerpDataProvider {
  constructor() {
    super('DuckDuckGo SERP API');
  }

  async getSerpData({ keyword, region, language }) {
    try {
      const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(keyword)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
      });
      
      const html = await res.text();
      const $ = load(html);
      
      const organic_results = [];
      
      $('.result').each((i, el) => {
        const titleEl = $(el).find('.result__a');
        const snippetEl = $(el).find('.result__snippet');
        
        const title = titleEl.text();
        let href = titleEl.attr('href');
        const description = snippetEl.text();
        
        // DuckDuckGo redirects links through something like `//duckduckgo.com/l/?uddg=https...`
        // We can extract the actual URL if it's there, or just take it if it's direct.
        if (href && href.includes('uddg=')) {
          const match = href.match(/uddg=([^&]+)/);
          if (match && match[1]) {
            href = decodeURIComponent(match[1]);
          }
        } else if (href && href.startsWith('//')) {
          href = 'https:' + href;
        }

        if (title && href && description) {
          organic_results.push({
            url: href,
            title: title.trim(),
            snippet: description.trim()
          });
        }
      });

      return {
        status: "success",
        organic_results: organic_results,
        primary_intent: "Mixed",
        content_gap_opportunities: [],
        source: this.name
      };
    } catch (err) {
      console.error("DuckDuckGo Serp Error:", err);
      return {
        status: "failed",
        organic_results: [],
        primary_intent: "Unknown",
        content_gap_opportunities: [],
        source: this.name,
        error: err.message
      };
    }
  }
  
  getFallbackMock(keyword) {
    return {
      status: "success",
      organic_results: [
        {
          url: `https://en.wikipedia.org/wiki/${keyword.replace(/\s+/g, '_')}`,
          title: `${keyword} - Wikipedia`,
          snippet: `Information about ${keyword}.`
        },
        {
          url: `https://www.forbes.com/advisor/business/${keyword.replace(/\s+/g, '-')}`,
          title: `Best ${keyword} Services in 2026`,
          snippet: `We review the top ${keyword} services available.`
        },
        {
          url: `https://clutch.co/${keyword.replace(/\s+/g, '-')}`,
          title: `Top 100 ${keyword} Companies`,
          snippet: `Find the best ${keyword} providers on Clutch.`
        }
      ],
      primary_intent: "Mixed",
      content_gap_opportunities: [],
      source: "Mock SERP API (Fallback)"
    };
  }
}
