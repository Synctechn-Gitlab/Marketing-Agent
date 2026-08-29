import { describe, it, expect, vi } from 'vitest';
import * as cheerio from 'cheerio';
import { processPhase1_4Job, regenerateSection, processHtmlWithCheerio } from '../src/lib/seo/phase1-4.js';
import { prisma } from '../src/lib/prisma.js';



describe('Phase 1.4 Post-Processing', () => {
  it('absolute approved URL vs relative generated URL', () => {
    const html = '<a href="/contact-us">Contact</a>';
    const approved = new Set(['https://synctechn.com/contact-us']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).toContain('<a href="/contact-us">');
  });

  it('trailing slash', () => {
    const html = '<a href="/about/">About</a>';
    const approved = new Set(['/about']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).toContain('<a href="/about/">');
  });

  it('query parameters', () => {
    const html = '<a href="/pricing?utm_source=test">Pricing</a>';
    const approved = new Set(['/pricing']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).toContain('<a href="/pricing?utm_source=test">');
  });

  it('hash fragments', () => {
    const html = '<a href="https://synctechn.com/services#ai">Services</a>';
    const approved = new Set(['/services', 'https://synctechn.com/about']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).toContain('<a href="https://synctechn.com/services#ai">');
  });

  it('same-domain absolute URL', () => {
    const html = '<a href="https://synctechn.com/contact">Contact</a>';
    const approved = new Set(['https://synctechn.com/about', '/contact']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).toContain('<a href="https://synctechn.com/contact">');
  });

  it('invalid internal path', () => {
    const html = '<a href="/fake-page">Fake</a>';
    const approved = new Set(['/real-page']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).not.toContain('<a href="/fake-page">');
    expect(result).toContain('Fake'); // Unwrapped
  });

  it('unknown URL', () => {
    const html = '<a href="https://synctechn.com/unknown">Unknown</a>';
    const approved = new Set(['https://synctechn.com/known']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).not.toContain('<a href="https://synctechn.com/unknown">');
  });

  it('external URL', () => {
    const html = '<a href="https://competitor.com/about">Competitor</a>';
    const approved = new Set(['https://synctechn.com/about']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).not.toContain('<a href="https://competitor.com/about">');
  });

  it('duplicate URL normalization', () => {
    const html = '<p><a href="/blog/">Blog</a> and <a href="/blog?page=2">Page 2</a></p>';
    const approved = new Set(['https://synctechn.com/blog', '/blog/']);
    const result = processHtmlWithCheerio(html, approved);
    expect(result).toContain('<a href="/blog/">');
    expect(result).toContain('<a href="/blog?page=2">');
  });

  it('unwraps nested anchors', () => {
    const html = '<a href="/services/ai-development">Check out <a href="/other">this nested</a> link.</a>';
    const approvedUrls = new Set(['/services/ai-development', '/other']);
    const result = processHtmlWithCheerio(html, approvedUrls);
    expect(result).not.toMatch(/<a[^>]*>.*<a[^>]*>.*<\/a>.*<\/a>/);
  });

  it('extracts improperly nested tables', () => {
    const html = '<p>Here is a table: <table><tr><td>Data</td></tr></table></p>';
    const result = processHtmlWithCheerio(html, new Set());
    expect(result).not.toMatch(/<p>[^<]*<table/);
    expect(result).toContain('<table>');
    expect(result).toContain('<p>Here is a table: </p>');
  });

  it('href="#"', () => {
    const html = '<a href="#">Link</a>';
    const result = processHtmlWithCheerio(html, new Set(['/']));
    expect(result).not.toContain('<a href="#">');
    expect(result).toContain('Link');
  });

  it('href="#section"', () => {
    const html = '<a href="#section">Link</a>';
    const result = processHtmlWithCheerio(html, new Set(['/']));
    expect(result).not.toContain('<a href="#section">');
    expect(result).toContain('Link');
  });

  it('href=""', () => {
    const html = '<a href="">Link</a>';
    const result = processHtmlWithCheerio(html, new Set(['/']));
    expect(result).not.toContain('<a href="">');
    expect(result).toContain('Link');
  });

  it('href="   "', () => {
    const html = '<a href="   ">Link</a>';
    const result = processHtmlWithCheerio(html, new Set(['/']));
    expect(result).not.toContain('<a href="   ">');
    expect(result).toContain('Link');
  });

  it('javascript URL', () => {
    const html = '<a href="javascript:alert(1)">Link</a>';
    const result = processHtmlWithCheerio(html, new Set(['/']));
    expect(result).not.toContain('javascript:alert(1)');
    expect(result).toContain('Link');
  });

  it('valid relative internal URL', () => {
    const html = '<a href="/contact-us">Link</a>';
    const result = processHtmlWithCheerio(html, new Set(['/contact-us']));
    expect(result).toContain('<a href="/contact-us">');
  });

  it('valid absolute same-domain URL', () => {
    const html = '<a href="https://synctechn.com/contact-us">Link</a>';
    const result = processHtmlWithCheerio(html, new Set(['https://synctechn.com/contact-us']));
    expect(result).toContain('<a href="https://synctechn.com/contact-us">');
  });

  it('preserves CTA semantic structure without inline CSS', () => {
    const html = `<div data-seo-cta="true">
  <p>
    <strong>
      <a href="/approved-page">Contextual CTA text</a>
    </strong>
  </p>
</div>`;
    const result = processHtmlWithCheerio(html, new Set(['/approved-page']));
    expect(result).toContain('<div data-seo-cta="true">');
    expect(result).toContain('<strong>');
    expect(result).toContain('<a href="/approved-page">');
  });

  it('preserves valid table structure', () => {
    const html = `<table>
  <thead>
    <tr>
      <th>Capability</th>
      <th>Use Case</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>AI</td>
      <td>Automation</td>
    </tr>
  </tbody>
</table>`;
    const result = processHtmlWithCheerio(html, new Set());
    expect(result).toContain('<table>');
    expect(result).toContain('<thead>');
    expect(result).toContain('<tbody>');
    expect(result).toContain('<th>Capability</th>');
  });
});
