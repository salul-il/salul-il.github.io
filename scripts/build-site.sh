#!/usr/bin/env bash
# Build for Cloudflare Pages: copies only what the site needs to dist/ (no SQL files, tests or instructions)
# and fills in the security headers. Build command: bash scripts/build-site.sh   Output directory: dist
#
# Any branch other than main is a test copy and never talks to the real database: it uses the variables below
# (Cloudflare: Settings > Variables, environment "Preview"), and without them it shows "not connected".
#   MOSDIT_MINIFY=1   makes the scripts and styles smaller. Off unless it is set, and a failure stops the build, so the version on the air stays
#   MOSDIT_TEST_URL   https://<test project>.supabase.co      MOSDIT_TEST_KEY   its publishable key
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-dist}"                 # the tests build into an empty folder of their own
[ -n "${1:-}" ] || rm -rf "$OUT"
mkdir -p "$OUT"; [ -z "$(ls -A "$OUT")" ] || { echo "$OUT is not empty"; exit 1; }
cp -r index.html privacy.html 404.html config.js assets _headers "$OUT"/
cp google*.html "$OUT"/ 2>/dev/null || true
if [ "${MOSDIT_MINIFY:-}" = 1 ]; then
  npm ci --prefix scripts/minify --ignore-scripts --no-audit --no-fund --silent
  node scripts/minify/minify.js "$OUT"
fi

if [ "${CF_PAGES_BRANCH:-main}" != main ]; then
  python3 - "$OUT" "${MOSDIT_TEST_URL:-}" "${MOSDIT_TEST_KEY:-}" <<'PY'
import re, sys
out, url, key = sys.argv[1:]
if url and not re.fullmatch(r'https://[a-z0-9]+\.supabase\.co', url): sys.exit('MOSDIT_TEST_URL is not a Supabase address')
if url and f'"{url}"' in open(f'{out}/config.js', encoding='utf-8').read(): sys.exit('MOSDIT_TEST_URL is the real project: a test copy must not use it')
if key and not re.fullmatch(r'sb_publishable_[A-Za-z0-9_-]+', key): sys.exit('MOSDIT_TEST_KEY must be the publishable key')
def edit(name, pairs):
    s = open(f'{out}/{name}', encoding='utf-8').read()
    for pattern, new in pairs:
        s, n = re.subn(pattern, lambda m: new, s, count=1)
        if n != 1: sys.exit(f'{name}: {pattern} not found')
    open(f'{out}/{name}', 'w', encoding='utf-8').write(s)
edit('config.js', [(r'supabaseUrl: "[^"]*"', f'supabaseUrl: "{url}"'), (r'supabaseAnonKey: "[^"]*"', f'supabaseAnonKey: "{key}"'),
                   (r'captchaSiteKey: "[^"]*"', 'captchaSiteKey: ""'), (r'googleEnabled: \w+', 'googleEnabled: false')])
edit('index.html', [(r'connect-src https://[a-z0-9]+\.supabase\.co ?', f'connect-src {url} ' if url else 'connect-src '),
                    (r'<title>[^<]*</title>', '<title>מוסדית · סביבת בדיקות</title>')])
PY
fi

python3 - "$OUT" <<'PY'
import re, sys
out = sys.argv[1]
def csp(page):
    m = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', open(f'{out}/{page}', encoding='utf-8').read())
    if not m: sys.exit(f'{page}: no Content-Security-Policy line')
    return m[1].rstrip('; ')
s = open(f'{out}/_headers').read().replace('@INDEX_CSP@', csp('index.html')).replace('@PRIVACY_CSP@', csp('privacy.html'))
if '@' in s or max(map(len, s.splitlines())) > 2000: sys.exit('_headers is not valid')
open(f'{out}/_headers', 'w').write(s)
PY
echo "Built $OUT: $(find "$OUT" -type f | wc -l) files"
