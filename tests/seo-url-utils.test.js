import { describe, it, expect } from 'vitest';
import { normalizeUrl } from '../src/lib/seo/url-utils';

describe('normalizeUrl', () => {
  it('strips hash fragments', () => {
    expect(normalizeUrl('/about#team')).toBe('/about');
  });

  it('normalizes trailing slashes', () => {
    expect(normalizeUrl('/about/')).toBe('/about');
    expect(normalizeUrl('/')).toBe('/');
  });

  it('preserves pathname casing', () => {
    expect(normalizeUrl('/AboutUs')).toBe('/AboutUs');
  });

  it('handles absolute vs relative paths when domain matches', () => {
    expect(normalizeUrl('https://example.com/about/', 'example.com')).toBe('/about');
    expect(normalizeUrl('http://www.example.com/about#team', 'example.com')).toBe('/about');
  });

  it('handles external absolute paths when domain is provided', () => {
    expect(normalizeUrl('https://another-domain.com/about/', 'example.com')).toBe('https://another-domain.com/about');
  });

  it('adds leading slash to relative paths', () => {
    expect(normalizeUrl('about')).toBe('/about');
  });

  it('preserves query parameters', () => {
    expect(normalizeUrl('/about?ref=123')).toBe('/about?ref=123');
    expect(normalizeUrl('https://example.com/about/?ref=123', 'example.com')).toBe('/about?ref=123');
  });
});
