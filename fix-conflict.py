import os
import re

target_dir = os.path.join(os.path.dirname(__file__), 'src', 'app', 'api', 'projects', '[id]')

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    # We need to replace:
    # const resolvedParams = await params;
    # const authContext = await requireProjectAccess(resolvedParams.id);
    # with:
    # const _authParams = await params;
    # const authContext = await requireProjectAccess(_authParams.id);
    
    old_snippet = """const resolvedParams = await params;
    const authContext = await requireProjectAccess(resolvedParams.id);"""
    
    new_snippet = """const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);"""

    if old_snippet in content:
        content = content.replace(old_snippet, new_snippet)
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"Fixed variable conflict in: {filepath}")

for root, dirs, files in os.walk(target_dir):
    for file in files:
        if file == 'route.js':
            process_file(os.path.join(root, file))
