import fs from 'fs';
import * as cheerio from 'cheerio';

function analyzeFile(filename, label) {
  const db = JSON.parse(fs.readFileSync(filename, 'utf-8'));
  console.log(`\n=================== ${label.toUpperCase()} ===================\n`);
  
  let html = '';
  db.sections.forEach(s => html += s.content);
  db.faqs.forEach(f => html += f.answer);
  
  const $ = cheerio.load(html, null, false);
  
  // 1. Internal Links
  let totalLinks = 0;
  let approvedLinks = 0;
  let removedLinksCount = 0; // we can't see removed links from final HTML, but we can see what's left
  let exactHrefs = [];
  
  $('a').each((i, el) => {
    totalLinks++;
    const href = $(el).attr('href');
    exactHrefs.push(href);
  });
  
  console.log(`--- INTERNAL LINKS ---`);
  console.log(`Total <a> tags: ${totalLinks}`);
  console.log(`Exact href values: ${JSON.stringify(exactHrefs)}`);
  
  // 2. CTAs
  let ctas = [];
  $('div[data-seo-cta="true"]').each((i, el) => {
    ctas.push($.html(el));
  });
  console.log(`\n--- CTA ---`);
  console.log(`Number of CTA blocks: ${ctas.length}`);
  ctas.forEach(ctaHtml => {
    console.log(`Exact CTA HTML:\n${ctaHtml}`);
  });

  // 3. Tables
  let tables = [];
  $('table').each((i, el) => {
    tables.push($.html(el));
  });
  console.log(`\n--- TABLES ---`);
  console.log(`Number of <table> elements: ${tables.length}`);
  tables.forEach(tableHtml => {
    const table$ = cheerio.load(tableHtml);
    console.log(`Has thead: ${table$('thead').length > 0}`);
    console.log(`Has tbody: ${table$('tbody').length > 0}`);
    console.log(`Has th: ${table$('th').length > 0}`);
    console.log(`Headings: ${table$('th').map((i, el) => table$(el).text()).get().join(', ')}`);
  });

  // 4. Trust/E-E-A-T
  console.log(`\n--- TRUST / E-E-A-T ---`);
  console.log(`(Manual inspection of content recommended)`);

  // 5. FAQ
  console.log(`\n--- FAQ ---`);
  console.log(`Phase 1.4 final FAQ count: ${db.faqs.length}`);
  
  // 6. HTML Safety
  let nestedA = $('a a').length;
  let nestedTables = $('p table, h1 table, h2 table, h3 table, a table, strong table').length;
  console.log(`\n--- HTML SAFETY ---`);
  console.log(`Nested <a>: ${nestedA}`);
  console.log(`Nested tables: ${nestedTables}`);
}

analyzeFile('audit-blog.json', 'Blog');
analyzeFile('audit-service.json', 'Service');
