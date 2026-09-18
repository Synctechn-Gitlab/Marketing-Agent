import os
import re

target_dir = os.path.join(os.path.dirname(__file__), 'src', 'app', 'api', 'projects', '[id]')

import_statement = "import { requireProjectAccess } from '@/lib/auth';\n"
auth_snippet = """
    const authContext = await requireProjectAccess(params.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });
"""

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    if 'requireProjectAccess' in content:
        return

    content = import_statement + content

    if 'NextResponse' not in content:
        content = "import { NextResponse } from 'next/server';\n" + content

    lines = content.split('\n')
    new_lines = []
    
    in_handler = False
    context_name = ''
    has_context = False

    for line in lines:
        if re.search(r'export async function (GET|POST|PUT|DELETE|PATCH)', line):
            in_handler = True
            m = re.search(r'request\s*,\s*([^\)]+)', line)
            if m:
                context_name = m.group(1).strip()
                has_context = True
            else:
                has_context = False
                
        new_lines.append(line)

        if in_handler and 'try {' in line:
            in_handler = False
            snippet = auth_snippet
            if has_context and '{' not in context_name:
                snippet = f"\n    const params = await {context_name}.params;\n" + snippet
            
            new_lines.append(snippet)
            
    with open(filepath, 'w', encoding='utf-8') as f:
        f.write('\n'.join(new_lines))
        
    print(f"Protected: {filepath}")

for root, dirs, files in os.walk(target_dir):
    for file in files:
        if file == 'route.js':
            process_file(os.path.join(root, file))
