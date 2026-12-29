/* The files that only an open screen needs (calculators, file reading, checks) load after the site is open, and not before
   it, so a phone on a slow network gets to the first screen sooner.
   In index.html they are written <script type="later" defer data-src="assets/x.js?v=N">: the browser skips such a line, and
   this file loads them, in the order of the page. Each one runs only after the one before it, exactly as if it was loaded
   with the others. All of them load soon after the first screen, also when no such screen was opened: a page that stays
   open while a new version is published does not mix files of two versions, and the screens open at once.
   data-for="shared" or "admin": files that most users never open. They are left out until this user needs them (FOR), and
   then a screen waits for them as for the others. They come after all the other files, so no other file may use them.

   data-screen="ofek": a large file that only that screen uses. It is downloaded when the screen is opened, and no other file may
   use it (with data-for as well, only the files of that data-for). Before that, a page that has been open for more than a minute
   asks which version the site has now, so that a new file never joins an old page. A page from the cache asks at once.

   MosditLater.has(id) nothing is missing for this screen, apart from the files of everyone.
   MosditLater.open(id,f,fail) runs f when the files of everyone and of this screen are here. fail(true): there is a new version,
                       and the page has to be refreshed. A failure here does not stop any other screen.
   MosditLater.run(f)  runs f now if everything is loaded, and otherwise when it is. Also starts the loading.
   MosditLater.when(f) the same, without starting: for code that runs while the page itself is loading, before the first screen.
   MosditLater.done    everything is loaded.
   MosditLater.old     files are missing (they did not arrive, or a user who needs more of them signed in on the same page), and the page was opened long ago. The site may have a new version since, and
                       the address of a file gives its newest content, so nothing more is loaded: the page has to be refreshed.
   Code of a file that loads first must reach a file that loads later only through run(), or from a screen that waits
   (route() in app.js). tests/site/speed.test.js opens the site with the later files missing. */
(function(){
"use strict";
const FOR={shared:()=>!!window.MosditShared&&MosditShared.live().length>0,admin:()=>!!window.MosditAuth&&MosditAuth.isAdmin()};
const files=[...document.querySelectorAll('script[type="later"]')].map(s=>({src:s.dataset.src,who:s.dataset.for||'',screens:(s.dataset.screen||'').split(' ').filter(Boolean)})),TRIES=3,OLD=30*6e4,opened=Date.now();
/* what is still missing for this user, the files of everyone first */
const left=()=>files.filter(f=>!f.ran&&(f.who?FOR[f.who]():!f.screens.length)).sort((a,b)=>!!a.who-!!b.who);
let busy=false,failed=false,waiting=[],onfail=[];
const add=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();lost(src);no(new Error(src))};document.head.append(s)});
/* A file that the server does not have is a fault of the site, and is reported. A lost connection is not. */
function lost(src){try{const r=performance.getEntriesByName(new URL(src,document.baseURI).href).pop();if(r&&r.responseStatus>=400)window.MosditErrors.missing(src)}catch(e){}}
/* one download of a file at a time, whoever asked for it */
const load=f=>f.ran?null:f.wait||(f.wait=(async()=>{try{for(let i=1;;i++)try{await add(f.src+(i>1?'&try='+i:''));break}catch(e){if(i===TRIES)throw e;await pause((i-1)*1000)}f.ran=true}finally{f.wait=null}})());
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
/* A download that failed: the browser repeats the failure to whoever asks for the same address, so a new try adds to it. */
/* the download of all of them starts together; the running is one after the other */
const hint=()=>left().forEach(f=>{if(f.hinted)return;f.hinted=true;const l=document.createElement('link');l.rel='preload';l.as='script';l.href=f.src;document.head.append(l)});
const old=()=>(failed||files.some(f=>f.ran))&&Date.now()-opened>OLD;
async function start(){
  if(busy||!left().length)return;
  if(old())return tellFailed();
  busy=true;failed=false;await sure;if(!files.some(f=>f.ran))files.forEach(f=>{f.hinted=false});hint();
  try{for(let f;f=left()[0];)await load(f)}
  catch(e){busy=false;failed=true;return tellFailed()}
  busy=false;const w=waiting;waiting=[];onfail=[];
  for(const f of w)try{f()}catch(e){setTimeout(()=>{throw e})} // one that fails does not stop the others, and is still reported
}
function tellFailed(){const f=onfail;onfail=[];f.forEach(g=>g())}
const ready=()=>!busy&&!left().length,when=f=>{if(ready())f();else waiting.push(f)};
/* fail: called when the files could not be loaded. The next run() or start() tries again from the file that failed */
function run(f,fail){if(ready())return f();waiting.push(f);if(fail)onfail.push(fail);start()}
/* The address of a file gives its newest content. errors.js knows its version, and says it when it is asked for again */
const MINE=+(/\?v=(\d+)/.exec((document.querySelector('script[src*="assets/errors.js"]')||{}).src)||[])[1],FRESH=6e4,WAIT=5000;
const ask=async()=>{window.MOSDIT_BUILD=0;await add(`assets/errors.js?v=${MINE}&now=${Date.now()}`);return window.MOSDIT_BUILD};
const current=async()=>Date.now()-opened<FRESH||await ask()===MINE;
/* A page that the browser took from its cache (a tab that was put to sleep and returns, or a visit some minutes after the last)
   comes with the first files of its own version, and may be older than the files that still have to arrive. So it asks before
   them, and is loaded again, once. Without an answer (no network, or a slow one) the site goes on as usual. */
const cached=()=>{const n=performance.getEntriesByType('navigation')[0];return !n||!n.transferSize};
const sure=cached()?Promise.race([ask(),pause(WAIT).then(()=>MINE)]).then(b=>{
  if(!(b>MINE))return;try{const s=sessionStorage;if(+s.fresh===b)return;s.fresh=b}catch(e){return}
  location.reload();return new Promise(()=>{})},()=>{}):null;
const missing=id=>files.filter(f=>!f.ran&&f.screens.includes(id));
function open(id,f,fail){run(async()=>{
  try{if(missing(id).length&&!await current())return fail(true);for(const x of missing(id))await load(x)}catch(e){return fail()}
  f()},fail)}
addEventListener('online',()=>{if(failed)start()});
window.MosditLater=Object.freeze({run,open,has:id=>!missing(id).length,when,start,get old(){return old()},get done(){return ready()},get failed(){return failed}});
})();
