const fs = require('fs');
const path = require('path');

const targetDir = path.join(__dirname, 'src', 'app', 'api', 'projects', '[id]');

const importStatement = "import { requireProjectAccess } from '@/lib/auth';\n";
const authSnippet = `
    const authContext = await requireProjectAccess(params.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });
`;

function processFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf-8');

  // Skip if already protected
  if (content.includes('requireProjectAccess')) return;

  // Add import at the top
  content = importStatement + content;

  // Ensure NextResponse is imported if not already
  if (!content.includes('NextResponse')) {
    content = "import { NextResponse } from 'next/server';\n" + content;
  }

  // Split by line and insert authSnippet after "try {" inside handlers
  const lines = content.split('\\n');
  let newLines = [];
  let inHandler = false;
  let inTry = false;
  let hasContext = false;
  let contextName = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    
    if (line.match(/export async function (GET|POST|PUT|DELETE|PATCH)/)) {
      inHandler = true;
      inTry = false;
      // Extract context var (like { params } or just paramsObj)
      const match = line.match(/request\\s*,\\s*([^\\)]+)/);
      if (match) {
        contextName = match[1].trim();
        hasContext = true;
      } else {
        hasContext = false;
      }
    }

    newLines.push(line);

    if (inHandler && line.includes('try {')) {
      inTry = true;
      inHandler = false; // We only want the first try { block
      
      let snippet = authSnippet;
      if (hasContext && !contextName.includes('{')) {
        // e.g. contextName is 'context', we need to await context.params
        snippet = \`\\n    const params = await \${contextName}.params;\\n\` + snippet;
      }
      
      newLines.push(snippet);
    }
  }

  fs.writeFileSync(filePath, newLines.join('\\n'), 'utf-8');
  console.log('Protected:', filePath);
}

function walk(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      walk(fullPath);
    } else if (file === 'route.js') {
      processFile(fullPath);
    }
  }
}

walk(targetDir);
