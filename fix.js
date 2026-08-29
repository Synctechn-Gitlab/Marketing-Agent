const fs = require('fs');
let content = fs.readFileSync('src/lib/seo/phase1-4.js', 'utf8');
content = content.replace(/\\`/g, '`').replace(/\\\$/g, '$');
fs.writeFileSync('src/lib/seo/phase1-4.js', content);
console.log('Fixed phase1-4.js');
