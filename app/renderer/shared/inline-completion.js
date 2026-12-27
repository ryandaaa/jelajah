/* Inline completion is deliberately local: no suggestion requests to a search engine. */
(function(root){
 'use strict';
 const defaults=['google.com','youtube.com','github.com','wikipedia.org'];
 function hosts(entries){
  const seen=new Map();
  for(const e of entries||[]){try{const u=new URL(e.url||e);if(!['https:','http:'].includes(u.protocol)||!u.hostname.includes('.')||u.username||u.password)continue;const host=u.hostname.replace(/^www\./,'').toLowerCase();if(host.length>253)continue;seen.set(host,(seen.get(host)||0)+1)}catch{}}
  return [...seen].sort((a,b)=>b[1]-a[1]).map(x=>x[0]).slice(0,150);
 }
 function candidate(raw,list){
  if(!/^[a-z0-9][a-z0-9.-]{0,252}$/i.test(raw))return '';
  const q=raw.toLowerCase();if(q==='g')return 'google.com';
  const matches=[...new Set([...(list||[]),...defaults])].filter(x=>typeof x==='string'&&x.startsWith(q)&&x.length>q.length);
  return matches[0]||'';
 }
 function apply(input,event,list){
  const raw=input.value;
  if(event?.isComposing||String(event?.inputType||'').startsWith('delete')||event?.inputType==='insertFromPaste'||input.selectionStart!==raw.length||input.selectionEnd!==raw.length)return raw;
  const match=candidate(raw,list);if(match){input.value=raw+match.slice(raw.length);input.setSelectionRange(raw.length,input.value.length)}
  return raw;
 }
 const api={hosts,candidate,apply};if(typeof module==='object')module.exports=api;else root.JelajahCompletion=api;
})(typeof window==='object'?window:globalThis);
