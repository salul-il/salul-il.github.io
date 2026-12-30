#!/usr/bin/env python3
"""Raises the version of the site, checks a version before it is merged, and goes back to an earlier one.
It only changes files in this folder: it never commits, pushes, merges or touches the database.

  python3 scripts/release.py check                     the files agree with each other (this also runs on every pull request)
  python3 scripts/release.py check --base origin/main  and also: the version and ?v= are higher than what is on main
  python3 scripts/release.py up 1.43 notes.txt         new version: ?v= everywhere (and BUILD in errors.js), and an entry in changelog.js (one line of notes.txt per item)
  python3 scripts/release.py back 1.42                 the site as it was in 1.42, published as a new version
  python3 scripts/release.py back 1.47 --line <merge>^2    a version from the middle of a pull request that brought several versions: <merge> is its merge on main

Going back never reuses an old ?v=, and keeps the changelog: people see that a version was taken back.
It leaves supabase/ and workers/ alone, because what already ran on the live database stays there."""
import argparse, datetime, json, os, re, subprocess, sys
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = ['index.html', 'privacy.html']
SITE = PAGES + ['config.js', '_headers', 'assets']   # what the visitor gets, as in build-site.sh. 404.html stays when going back: the build needs it, and older versions do not have it
TESTS = 'tests/site'                                 # belongs to the screens, so it goes back together with them
LOG = 'assets/changelog.js'
START = 'window.MOSDIT_VERSIONS=[\n'
BUILD, NUMBER = 'assets/errors.js', re.compile(r'\bBUILD=(\d+)')     # the page compares it with its own ?v=. Versions up to 1.45 do not have it
FRESH = '''/* the ?v= of these files. An older page from the cache is loaded again, once */
const BUILD=0,asked=+(/\\?v=(\\d+)/.exec((document.currentScript||{}).src)||[])[1];
if(asked<BUILD)try{const s=sessionStorage;if(+s.fresh!==BUILD){s.fresh=BUILD;location.reload()}}catch(e){}
'''   # put into the files of a version from before it, when going back
AFTER = [((1, 47), (1, 49), 'separation.patch'), ((1, 49), (1, 49), 'calc-shared.patch')]   # going back from 1.50 or later: the tests of these versions fail on the newer scripts of the database, until these are applied
REF = re.compile(r'<(script|link)\b[^>]*?\b(?:src|href)="((?:assets/|config\.js)[^"?]*)(?:\?v=(\d+))?"[^>]*>')

def git(*a, ok=False):
    r = subprocess.run(['git', *a], cwd=ROOT, capture_output=True, text=True)
    if r.returncode and not ok: sys.exit(f'git {" ".join(a)}: {r.stderr.strip()}')
    return r.stdout if not r.returncode else None
def read(name):
    with open(os.path.join(ROOT, name), encoding='utf-8', newline='') as f: return f.read()
def write(name, s):
    with open(os.path.join(ROOT, name), 'w', encoding='utf-8', newline='') as f: f.write(s)
def key(v): return tuple(int(x) for x in v.split('.')) + (0,) * (3 - v.count('.') - 1)

def versions(text):
    """The entries of changelog.js. It is JavaScript, so node reads it."""
    r = subprocess.run(['node', '-e', 'const window={};eval(require("fs").readFileSync(0,"utf8"));console.log(JSON.stringify(window.MOSDIT_VERSIONS))'],
                       input=text, capture_output=True, text=True)
    if r.returncode: sys.exit(f'{LOG} is not valid:\n{r.stderr.strip()[:600]}')
    return json.loads(r.stdout)
def number(html): return max([int(m[3]) for m in REF.finditer(html) if m[3]], default=0)
def at(ref, name): return git('show', f'{ref}:{name}', ok=True)

def check(base=None):
    bad, seen, waits = [], {}, []
    for page in PAGES:
        for m in REF.finditer(read(page)):
            tag, name, v = m[1], m[2], m[3]
            if not os.path.isfile(os.path.join(ROOT, name)): bad.append(f'{page}: {name} does not exist')
            if v: seen.setdefault(v, []).append(f'{page}: {name}')
            elif (tag == 'script' or name.endswith('.css')) and not name.startswith('assets/vendor/'):  # vendor files carry their version in the name
                bad.append(f'{page}: {name} has no ?v=')
            if tag == 'script' and page == 'index.html' and not re.search(r'\sdefer\b', m[0]): waits.append(name)
        names = [m[2] for m in REF.finditer(read(page))]
        bad += [f'{page}: {n} is loaded twice' for n in sorted({n for n in names if names.count(n) > 1})]
    if waits and re.search(r'<script defer', read('index.html')):  # up to 1.41 no script had it, and that also works
        bad += [f'index.html: {n} is loaded without defer, so it runs before the others' for n in waits]
    if len(seen) > 1:
        most = max(seen, key=lambda v: len(seen[v]))
        bad += [f'{x} has ?v={v}, the others have {most}' for v in seen if v != most for x in seen[v]]
    n = NUMBER.search(read(BUILD)) if os.path.isfile(os.path.join(ROOT, BUILD)) else None
    if n and int(n[1]) != number(read('index.html')): bad.append(f'{BUILD}: BUILD={n[1]} is not the ?v= of index.html')
    V = versions(read(LOG)); order = [x['v'] for x in V]
    for x in V:
        if not re.fullmatch(r'\d+(\.\d+){1,2}', x['v']): bad.append(f'{LOG}: {x["v"]} is not a version number')
        if not re.fullmatch(r'\d{1,2}\.\d{1,2}\.\d{4}', x['date']): bad.append(f'{LOG}: the date of {x["v"]} is not valid')
        if not x['items'] or not all(isinstance(i, str) and i.strip() for i in x['items']): bad.append(f'{LOG}: {x["v"]} has an empty item')
    bad += [f'{LOG}: {b} comes after {a}, although it is not older' for a, b in zip(order, order[1:]) if key(a) <= key(b)]
    for folder, _, files in os.walk(os.path.join(ROOT, 'assets')):
        for f in sorted(files):
            if f.endswith('.js') and '.min.' not in f:
                p = os.path.join(folder, f); r = subprocess.run(['node', '--check', p], capture_output=True, text=True)
                if r.returncode: bad.append(f'{os.path.relpath(p, ROOT)} is not valid JavaScript: {(r.stderr.strip().splitlines() or [""])[-1]}')
    now = number(read('index.html'))
    if base:
        if git('rev-parse', '--verify', '-q', base + '^{commit}', ok=True) is None: sys.exit(f'{base} was not found. Run: git fetch origin main')
        if git('diff', '--name-only', base, '--', *SITE).strip():
            before, old = number(at(base, 'index.html') or ''), [x['v'] for x in versions(at(base, LOG))]
            if now <= before: bad.append(f'?v={now} is not higher than ?v={before} on {base}: browsers would keep the old files')
            if key(order[0]) <= key(old[0]): bad.append(f'version {order[0]} is not higher than {old[0]} on {base}')
            bad += [f'{LOG}: version {v}, which is on {base}, is missing' for v in old if v not in order]
    for b in bad: print('PROBLEM  ' + b)
    print(f'version {order[0]}, ?v={now}: ' + (f'{len(bad)} problems' if bad else 'ok'))
    return not bad

def publish(version, items, n):
    """Writes the new ?v= in the pages and the new entry at the top of the changelog."""
    for page in PAGES: write(page, REF.sub(lambda m: re.sub(r'\?v=\d+', f'?v={n}', m[0]), read(page)))
    if os.path.isfile(os.path.join(ROOT, BUILD)): write(BUILD, NUMBER.sub(f'BUILD={n}', read(BUILD)))   # going back may bring files from before it
    log = read(LOG)
    if log.count(START) != 1: sys.exit(f'{LOG}: the beginning of the list was not found')
    quote = lambda s: "'" + s.replace('\\', '\\\\').replace("'", "\\'") + "'"
    d = datetime.datetime.now(ZoneInfo('Asia/Jerusalem'))
    entry = f" {{v:'{version}',date:'{d.day}.{d.month}.{d.year}',items:[\n" + ',\n'.join('  ' + quote(i) for i in items) + ']},\n'
    write(LOG, log.replace(START, START + entry))

def main_number():
    """The highest ?v= here and on main, so that two branches never publish different files under one number."""
    return max(number(read('index.html')), number(at('origin/main', 'index.html') or ''))

def clean():
    if git('status', '--porcelain', '--', *SITE, TESTS).strip(): sys.exit('There are changes that were not committed. Commit them first, so that nothing is lost.')

def up(version, notes):
    if not re.fullmatch(r'\d+(\.\d+){1,2}', version): sys.exit(f'{version} is not a version number')
    with open(notes, encoding='utf-8-sig') as f: items = [x.strip() for x in f if x.strip()]
    if not items: sys.exit(f'{notes} is empty')
    top = versions(read(LOG))[0]['v']
    if key(version) <= key(top): sys.exit(f'version {version} is not higher than {top}')
    publish(version, items, main_number() + 1)

def back(version, line='HEAD'):
    clean()
    log = read(LOG); V = versions(log); top = V[0]['v']
    if version == top: sys.exit(f'{version} is the current version')
    # a line that is not a part of this branch would bring a version that never went up from here
    if git('rev-parse', '--verify', '-q', line + '^{commit}', ok=True) is None: sys.exit(f'--line {line} was not found. It is the merge of that pull request on main, and then ^2. Nothing was changed')
    if git('merge-base', '--is-ancestor', line, 'HEAD', ok=True) is None: sys.exit(f'--line {line} is not a part of this branch, so a version from there may never have been on the site. Start the branch from main, and take the merge from: git log --first-parent --merges. Nothing was changed')
    # the last commit of that version on the main line, without the commits inside its pull requests
    found = None
    for c in git('log', '--first-parent', '--format=%H', line, '--', *SITE).split():
        v = versions(at(c, LOG))[0]['v'] if at(c, LOG) else '0'
        if v == version: found = c; break
        if key(v) < key(version): break
    if not found: sys.exit(f'version {version} was not found in the history of this branch. If it went up together with others: --line <the merge of that pull request>^2')
    n, has_tests = main_number() + 1, git('ls-tree', found, TESTS + '/package.json').strip()
    folders = SITE + ([TESTS] if has_tests else [])
    git('rm', '-r', '-q', '--', *[x for x in folders if git('ls-files', '--', x).strip()])
    git('checkout', found, '--', *folders)
    write(LOG, log)
    errors, first = read(BUILD) if os.path.isfile(os.path.join(ROOT, BUILD)) else '', '"use strict";\n'
    if not NUMBER.search(errors):
        if errors.count(first) == 1: write(BUILD, errors.replace(first, first + FRESH))
        else: print(f'NOTICE: {BUILD} of {version} cannot reload an old page. Until the cache expires, people may have to refresh the page.')
    a, b, c = key(top)
    publish(f'{a}.{b}.{c + 1}', [f'חזרה זמנית לגרסה {version}, עד לתיקון תקלה. הנתונים השמורים לא נמחקו'], n)
    print(f'The site is back at {version} ({found[:7]}). Database and workers: not changed.')
    changed = git('diff', '--name-only', found, 'HEAD', '--', 'supabase', 'workers').split()
    if changed: print('Changed since then and left as they are:\n  ' + '\n  '.join(changed))
    if not has_tests: print(f'{version} had no {TESTS}, so the current tests stay, and they fail on screens that are not in {version}.')
    need = [f for a, b, f in AFTER if key(top) >= (1, 50, 0) and a <= key(version)[:2] <= b]
    if need: print(f'NOTICE: before the commit, git apply --index {" and ".join(need)} (in the folder of the project and not here: release-tool/groups/after-back/). Tests only: without it the checks on GitHub fail.')

if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest='do', required=True)
    s.add_parser('check').add_argument('--base')
    u = s.add_parser('up'); u.add_argument('version'); u.add_argument('notes')
    b = s.add_parser('back'); b.add_argument('version'); b.add_argument('--line', default='HEAD')
    o = p.parse_args()
    if o.do == 'up': up(o.version, o.notes)
    if o.do == 'back': back(o.version, o.line)
    sys.exit(0 if check(getattr(o, 'base', None)) else 1)
