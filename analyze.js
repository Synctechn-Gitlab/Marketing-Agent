const fs = require('fs');
const cheerio = require('cheerio');

function analyzeFile(filename) {
  console.log(`\n=================== ${filename} ===================`);
  const data = JSON.parse(fs.readFileSync(filename, 'utf8'));
  
  let fullHtml = '';
  if (data.sections) {
    data.sections.forEach(s => fullHtml += s.content + '\n');
  }
  if (data.faqs) {
    data.faqs.forEach(f => fullHtml += f.answer + '\n');
  }

  const $ = cheerio.load(fullHtml);
  
  const tables = $('table');
  console.log("Tables found:", tables.length);
  
  const links = $('a');
  console.log("\nLinks found:", links.length);
  links.each((i, el) => {
    console.log(`  ${$(el).text()} -> ${$(el).attr('href')}`);
  });
  
  // CTAs - any link wrapped in a strong tag, or just stand out text
  const strongLinks = $('strong > a');
  console.log(`\nCTAs (strong>a) found:`, strongLinks.length);
  strongLinks.each((i, el) => {
    console.log(`  ${$(el).text()} -> ${$(el).attr('href')}`);
  });

  console.log("\nFAQs found:", (data.faqs || []).length);
}

analyzeFile('audit-blog.json');
analyzeFile('audit-service.json');
