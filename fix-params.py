import os

target_dir = os.path.join(os.path.dirname(__file__), 'src', 'app', 'api', 'projects', '[id]')

bad_snippet = "const authContext = await requireProjectAccess(params.id);"
good_snippet = """const resolvedParams = await params;
    const authContext = await requireProjectAccess(resolvedParams.id);"""

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    if bad_snippet in content:
        content = content.replace(bad_snippet, good_snippet)
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"Fixed: {filepath}")

for root, dirs, files in os.walk(target_dir):
    for file in files:
        if file == 'route.js':
            process_file(os.path.join(root, file))
