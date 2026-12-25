/* Answers for an address as Cloudflare Pages does, from the folder that scripts/build-site.sh made: the headers of _headers,
   an address without .html, and 404.html. Written against "wrangler pages dev", Cloudflare's own server (see README.md).
   Without a 404.html Pages answers every unknown address with the home page and 200, so a file that is missing looks present. */
'use strict';
const fs = require('fs'), path = require('path');
const TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript', mjs: 'application/javascript', css: 'text/css; charset=utf-8', wasm: 'application/wasm', woff2: 'font/woff2', gz: 'application/gzip', txt: 'text/plain; charset=utf-8' };

/* [{ host, path, set: [[name, value]] }]: a rule is an address, and the lines below it are its headers */
function rules(text) {
  const all = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\s/.test(line)) { const i = line.indexOf(':'); all.at(-1).set.push([line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim()]); continue; }
    const [, host, p] = /^(?:https:\/\/([^/]+))?(\/.*)$/.exec(line.trim());
    const re = s => new RegExp('^' + s.split(/(\*|:[a-z]\w*)/i).map(x => x === '*' ? '.*' : /^:[a-z]/i.test(x) ? '[^/.]+' : x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('') + '$');
    all.push({ host: host && re(host), path: re(p), set: [] });
  }
  return all;
}

/* a function (address) => { status, headers, body, file }, or null when the folder is not one that was built */
function pages(root) {
  const f = path.join(root, '_headers'), text = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '@';
  if (text.includes('@')) return null;                     // the source folder: its policies are still to be filled in
  const list = rules(text), isFile = p => fs.existsSync(p) && fs.statSync(p).isFile();
  return address => {
    const u = new URL(address), at = decodeURIComponent(u.pathname), headers = {};
    for (const r of list) if ((!r.host || r.host.test(u.host)) && r.path.test(at)) for (const [k, v] of r.set) headers[k] = headers[k] ? headers[k] + ', ' + v : v;
    const answer = (status, name) => ({ status, file: name, body: fs.readFileSync(path.join(root, name)), headers: { 'content-type': TYPES[name.split('.').pop()] || 'application/octet-stream', 'cache-control': status === 404 ? 'no-store' : 'public, max-age=0, must-revalidate', ...headers } });
    const go = to => ({ status: 308, body: '', headers: { location: to + u.search, ...headers } });
    if (at === '/') return answer(200, 'index.html');
    if (at === '/index') return go('/');
    const p = path.join(root, at), inside = p.startsWith(root + path.sep) && at !== '/_headers';
    if (inside && isFile(p)) return !at.endsWith('.html') ? answer(200, at.slice(1)) : go(at === '/index.html' ? '/' : at.slice(0, -5));
    if (inside && at.endsWith('/') && isFile(p.slice(0, -1) + '.html')) return go(at.slice(0, -1));
    if (inside && isFile(p + '.html')) return answer(200, at.slice(1) + '.html');
    return isFile(path.join(root, '404.html')) ? answer(404, '404.html') : answer(200, 'index.html');
  };
}
module.exports = { pages };
