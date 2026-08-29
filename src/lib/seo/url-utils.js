/**
 * Safely normalizes a URL for comparison.
 * 
 * Rules applied:
 * 1. Remove hash fragments
 * 2. Remove trailing slashes
 * 3. Preserve pathname casing
 * 4. Preserve query parameters exactly as they are
 * 5. Handle absolute vs relative paths uniformly. 
 *    If a domain is provided, it can be passed as `projectDomain` to strip the domain and leave a relative path.
 * 
 * @param {string} url - The URL to normalize.
 * @param {string} [projectDomain] - Optional project domain (e.g., "example.com" or "https://example.com"). If the url matches this domain, it is converted to a relative path.
 * @returns {string} The normalized relative or absolute path.
 */
export function normalizeUrl(url, projectDomain = null) {
  if (!url || typeof url !== 'string') return '';
  
  let normalized = url.trim();

  // Strip hash fragment
  const hashIndex = normalized.indexOf('#');
  if (hashIndex !== -1) {
    normalized = normalized.substring(0, hashIndex);
  }

  // Pre-process Domain for stripping
  let domainStr = null;
  if (projectDomain) {
    domainStr = projectDomain.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
  }

  // Parse URL properly to handle pathname and search string independently
  let isAbsolute = normalized.startsWith('http://') || normalized.startsWith('https://');
  let urlObj;
  
  try {
    urlObj = new URL(isAbsolute ? normalized : `http://localhost${normalized.startsWith('/') ? '' : '/'}${normalized}`);
  } catch (e) {
    return normalized; // Invalid URL, fallback
  }

  if (isAbsolute) {
    let hostname = urlObj.hostname.toLowerCase();
    if (domainStr && (hostname === domainStr || hostname === `www.${domainStr}` || `www.${hostname}` === domainStr)) {
      isAbsolute = false; // Convert to relative
    }
  }

  // Normalize pathname: remove trailing slash unless it's just '/'
  let pathname = urlObj.pathname;
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  if (isAbsolute) {
    return `${urlObj.protocol}//${urlObj.hostname.toLowerCase()}${pathname}${urlObj.search}`;
  } else {
    return `${pathname}${urlObj.search}`;
  }
}
