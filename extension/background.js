/* background.js: only locks the vault when the idle time is over. */
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='lock')chrome.storage.session.clear()});
