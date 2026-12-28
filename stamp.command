#!/bin/zsh
# Run this after changing the app. It updates the file list in sw.js, which is how phones notice a new version.
cd "${0:A:h}" || exit 1
exec python3 - <<'PY'
import hashlib, json, pathlib, re
files = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon.png', *sorted(str(p) for d, e in (('css', 'css'), ('js', 'js'), ('example', 'jpg')) for p in pathlib.Path(d).glob(f'*.{e}'))]
stamps = {f: hashlib.sha256(pathlib.Path(f).read_bytes()).hexdigest()[:12] for f in files}
sw = pathlib.Path('sw.js')
text, n = re.subn(r'const FILES = \{.*?\};', lambda m: 'const FILES = ' + json.dumps(stamps, indent=2) + ';', sw.read_text(), count=1, flags=re.S)
assert n == 1
sw.write_text(text)
print(f'sw.js lists {len(files)} files')
PY
