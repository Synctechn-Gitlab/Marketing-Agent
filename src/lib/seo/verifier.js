import dns from 'dns/promises';

/**
 * Checks if a hostname resolves to a private or internal IP address to prevent SSRF.
 */
export async function isPrivateIp(hostname) {
  try {
    const records = await dns.lookup(hostname);
    const ip = records.address;
    
    // IPv4 private/local ranges
    if (ip.startsWith('10.') || 
        ip.startsWith('127.') || 
        ip.startsWith('192.168.') || 
        ip.startsWith('169.254.') ||
        ip.startsWith('0.')) {
      return true;
    }
    
    if (ip.startsWith('172.')) {
      const secondOctet = parseInt(ip.split('.')[1], 10);
      if (secondOctet >= 16 && secondOctet <= 31) return true;
    }

    // IPv6 private/local ranges
    if (ip === '::1' || 
        ip.toLowerCase().startsWith('fc00:') || 
        ip.toLowerCase().startsWith('fd00:') || 
        ip.toLowerCase().startsWith('fe80:')) {
      return true;
    }
    
    return false;
  } catch (error) {
    throw new Error(`DNS lookup failed for ${hostname}: ${error.message}`);
  }
}

/**
 * Verifies a website by checking its HTTP status, redirects, robots.txt, and sitemap.
 */
export async function verifyWebsite(urlStr) {
  const result = {
    checked_url: urlStr,
    final_url: null,
    status_code: null,
    https_enabled: false,
    redirect_chain: [],
    response_time_ms: null,
    canonical_url: null,
    robots_exists: false,
    robots_url: null,
    sitemap_exists: false,
    sitemap_url: null,
    verification_status: 'FAILED',
    error_message: null
  };

  const startTime = Date.now();
  
  try {
    let currentUrl = new URL(urlStr);
    
    if (currentUrl.protocol !== 'http:' && currentUrl.protocol !== 'https:') {
      throw new Error('Invalid protocol. Only http and https are allowed.');
    }

    let redirects = 0;
    const maxRedirects = 5;
    let finalResponse = null;
    let bodyText = null;

    while (redirects <= maxRedirects) {
      if (await isPrivateIp(currentUrl.hostname)) {
        throw new Error(`SSRF Prevention: Access to internal/private IP for ${currentUrl.hostname} is forbidden.`);
      }

      const res = await fetch(currentUrl.toString(), {
        redirect: 'manual',
        headers: { 'User-Agent': 'SEO-Platform-Agent/1.0' },
        signal: AbortSignal.timeout(5000) 
      });

      result.status_code = res.status;
      
      if (res.status >= 300 && res.status < 400 && res.headers.has('location')) {
        const location = res.headers.get('location');
        result.redirect_chain.push({ from: currentUrl.toString(), to: location, status: res.status });
        currentUrl = new URL(location, currentUrl);
        
        if (currentUrl.protocol !== 'http:' && currentUrl.protocol !== 'https:') {
           throw new Error('Redirected to invalid protocol.');
        }
        redirects++;
      } else {
        finalResponse = res;
        result.final_url = currentUrl.toString();
        result.https_enabled = currentUrl.protocol === 'https:';
        if (res.ok && res.headers.get('content-type')?.includes('text/html')) {
           bodyText = await res.text();
        }
        break;
      }
    }
    
    if (redirects > maxRedirects) {
       throw new Error('Too many redirects');
    }

    result.response_time_ms = Date.now() - startTime;
    result.verification_status = finalResponse.ok ? 'SUCCESS' : 'FAILED';
    if (!finalResponse.ok) {
       result.error_message = `HTTP Status: ${finalResponse.status}`;
    }

    // Canonical
    if (bodyText) {
       const canonicalMatch = bodyText.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i) || 
                              bodyText.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["'][^>]*>/i);
       if (canonicalMatch && canonicalMatch[1]) {
           result.canonical_url = canonicalMatch[1];
       }
    }

    // Robots.txt
    try {
      const robotsUrl = new URL('/robots.txt', currentUrl).toString();
      result.robots_url = robotsUrl;
      const robotsRes = await fetch(robotsUrl, { 
        headers: { 'User-Agent': 'SEO-Platform-Agent/1.0' },
        signal: AbortSignal.timeout(3000) 
      });
      if (robotsRes.ok) {
        result.robots_exists = true;
        const robotsText = await robotsRes.text();
        const sitemapMatch = robotsText.match(/^Sitemap:\s*(.+)$/im);
        if (sitemapMatch && sitemapMatch[1]) {
           result.sitemap_url = sitemapMatch[1].trim();
           result.sitemap_exists = true;
        }
      }
    } catch (e) {
      // Ignore robots fetch errors (timeout, invalid, etc.)
    }

    // Fallback Sitemap if not found in robots
    if (!result.sitemap_exists) {
       try {
         const sitemapUrl = new URL('/sitemap.xml', currentUrl).toString();
         const sitemapRes = await fetch(sitemapUrl, { 
           method: 'HEAD', 
           headers: { 'User-Agent': 'SEO-Platform-Agent/1.0' },
           signal: AbortSignal.timeout(3000) 
         });
         if (sitemapRes.ok) {
           result.sitemap_url = sitemapUrl;
           result.sitemap_exists = true;
         }
       } catch (e) {
          // Ignore sitemap fetch errors
       }
    }

  } catch (error) {
    result.error_message = error.message;
    result.verification_status = 'FAILED';
    if (result.response_time_ms === null) {
       result.response_time_ms = Date.now() - startTime;
    }
  }

  return result;
}
