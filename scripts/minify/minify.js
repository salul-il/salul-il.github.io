/* minify.js <built folder>: the site's own scripts and styles without comments and spaces, each file by itself, so the order, the names and ?v= stay.
   Names at the top of a file are not shortened, because the files share them. The libraries in assets/vendor are left as they are. */
'use strict';
const fs = require('fs'), path = require('path'), { transformSync } = require('esbuild');
const dir = path.join(process.argv[2], 'assets'); let was = 0, now = 0;
for (const f of fs.readdirSync(dir)) {
  if (!/\.(js|css)$/.test(f)) continue;
  const p = path.join(dir, f), text = fs.readFileSync(p, 'utf8'), { code, warnings } = transformSync(text, { loader: f.endsWith('css') ? 'css' : 'js', charset: 'utf8', target: 'es2022', minify: true });
  if (warnings.length || !code.trim()) { console.error(`${f}: ${warnings.map(w => w.text).join(', ') || 'empty'}`); process.exit(1); }
  fs.writeFileSync(p, code); was += Buffer.byteLength(text); now += Buffer.byteLength(code);
}
console.log(`Minified: ${Math.round(was / 1024)} KB to ${Math.round(now / 1024)} KB`);
