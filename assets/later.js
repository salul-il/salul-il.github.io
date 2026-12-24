/* The files that only an open screen needs (calculators, file reading, checks) load after the site is open, and not before
   it, so a phone on a slow network gets to the first screen sooner.
   In index.html they are written <script type="later" defer data-src="assets/x.js?v=N">: the browser skips such a line, and
   this file loads them, in the order of the page. Each one runs only after the one before it, exactly as if it was loaded
   with the others. All of them load soon after the first screen, also when no such screen was opened: a page that stays
   open while a new version is published does not mix files of two versions, and the screens open at once.

   MosditLater.run(f)  runs f now if everything is loaded, and otherwise when it is. Also starts the loading.
   MosditLater.done    everything is loaded.
   Code of a file that loads first must reach a file that loads later only through run(), or from a screen that waits
   (route() in app.js). tests/site/speed.test.js opens the site with the later files missing. */
(function(){
"use strict";
const list=[...document.querySelectorAll('script[type="later"]')].map(s=>s.dataset.src),TRIES=3;
let at=0,busy=false,failed=false,waiting=[],onfail=[];
const add=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(new Error(src))};document.head.append(s)});
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
/* A download that failed: the browser repeats the failure to whoever asks for the same address, so a new try adds to it. */
/* the download of all of them starts together; the running is one after the other */
const hint=()=>list.forEach(src=>{const l=document.createElement('link');l.rel='preload';l.as='script';l.href=src;document.head.append(l)});
async function start(){
  if(busy||at===list.length)return;
  busy=true;failed=false;if(!at)hint();
  try{for(;at<list.length;at++)for(let i=1;;i++)try{await add(list[at]+(i>1?'&try='+i:''));break}catch(e){if(i===TRIES)throw e;await pause((i-1)*1000)}}
  catch(e){busy=false;failed=true;const f=onfail;onfail=[];f.forEach(g=>g());return}
  busy=false;const w=waiting;waiting=[];onfail=[];
  for(const f of w)try{f()}catch(e){setTimeout(()=>{throw e})} // one that fails does not stop the others, and is still reported
}
/* fail: called when the files could not be loaded. The next run() or start() tries again from the file that failed */
function run(f,fail){if(at===list.length&&!busy)return f();waiting.push(f);if(fail)onfail.push(fail);start()}
addEventListener('online',()=>{if(failed)start()});
window.MosditLater=Object.freeze({run,start,get done(){return at===list.length&&!busy},get failed(){return failed}});
})();
