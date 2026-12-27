'use strict';
(function(root){
 function displayTitle(tab){const name=typeof tab?.customTitle==='string'?tab.customTitle.trim():'';return name.slice(0,120)||tab?.entries?.[tab.pos]?.title||'New tab'}
 function reorder(all,id,target,side){
  const src=all.find(t=>t.id===id),dst=all.find(t=>t.id===target);
  if(!src||!dst||src===dst||src.space!==dst.space||src.pinned||dst.pinned||!['before','after'].includes(side))return all;
  const result=all.filter(t=>t!==src);result.splice(result.indexOf(dst)+(side==='after'?1:0),0,src);return result
 }
 function nextSelection(ids,selected,anchor,id,range=false){
  if(!ids.includes(id))return [...selected];const out=new Set(selected.filter(x=>ids.includes(x)));
  if(range&&ids.includes(anchor)){const a=ids.indexOf(anchor),b=ids.indexOf(id);for(const k of ids.slice(Math.min(a,b),Math.max(a,b)+1))out.add(k)}
  else if(out.has(id))out.delete(id);else out.add(id);return [...out]
 }
 function closeCandidates(tabs,keep,mode,selected=[]){
  const index=tabs.findIndex(t=>t.id===keep);if(index<0)return [];
  const t=tabs[index],url=t.entries?.[t.pos]?.url,kind=t.entries?.[t.pos]?.kind;
  return tabs.filter((x,i)=>!x.pinned&&(mode==='selected'?selected.includes(x.id):x.id!==keep&&(mode==='others'||mode==='below'&&i>index||mode==='duplicates'&&kind==='external'&&x.entries?.[x.pos]?.kind==='external'&&x.entries[x.pos].url===url))).map(x=>x.id)
 }
 const api={displayTitle,reorder,nextSelection,closeCandidates};if(typeof module!=='undefined')module.exports=api;else root.JelajahTabs=api
})(globalThis)
