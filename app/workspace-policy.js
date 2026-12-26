/* Shared bounded workspace transfer policy for the browser shell and main process. */
(function(root){
'use strict';
const Tiles=typeof module!=='undefined'&&module.exports?require('./tiling.js'):root.JelajahTiling;
const MAX_SPACES=40,MAX_TABS=300,MAX_BYTES=16*1024*1024;
function safeName(name){return typeof name==='string'&&name.trim().length>0&&name.length<=120&&!['prototype',...Object.getOwnPropertyNames(Object.prototype).map(x=>x.toLowerCase())].includes(name.trim().toLowerCase())}
function materializedCount(spaces){return spaces.reduce((sum,s)=>sum+Math.max(1,s.tabs.length),0)}
function fits(state,spaces,replace=false){return Array.isArray(spaces)&&spaces.length>0&&(replace?0:state.spaces.length)+spaces.length<=MAX_SPACES&&(replace?0:state.tabs.length)+materializedCount(spaces)<=MAX_TABS}
function plan(state,data,makeTab,entryFor){
 const replace=data.mode==='replace',spaces=data.spaces;
 if(!fits(state,spaces,replace))throw Error('Workspace or tab limit exceeded. No workspaces imported.');
 const next={...state,spaces:replace?[]:[...state.spaces],tabs:replace?[]:[...state.tabs],activeBySpace:replace?{}:{...state.activeBySpace},splits:replace?{}:{...state.splits},mru:replace?{}:{...state.mru},closedTabs:replace?[]:state.closedTabs};
 const names=new Set(next.spaces.map(s=>s.toLowerCase())),usedIds=new Set(next.tabs.map(t=>t.id));
 for(const s of spaces){
  if(!safeName(s.name))throw Error('Invalid workspace name.');
  let name=s.name.trim(),i=2;while(names.has(name.toLowerCase()))name=s.name.trim().slice(0,100)+' ('+(i++)+')';
  names.add(name.toLowerCase());next.spaces.push(name);
  const ids=new Map();
  function add(entry,pinned=false){const t=makeTab(name,entry,pinned);if(!t||usedIds.has(t.id))throw Error('Could not allocate tab.');usedIds.add(t.id);next.tabs.push(t);return t}
  for(const old of s.tabs){const t=add(entryFor(old.entry),old.pinned);t.zoom=old.zoom;t.muted=old.muted;if(old.customTitle)t.customTitle=old.customTitle;ids.set(old.id,t.id)}
  if(!ids.size){const t=add(undefined);next.activeBySpace[name]=t.id}
  else next.activeBySpace[name]=ids.get(s.activeId)||[...ids.values()][0];
  function remap(n){if(!n)return null;if(n.kind==='leaf')return ids.has(n.id)?Tiles.leaf(ids.get(n.id)):null;const a=remap(n.first),b=remap(n.second);return a&&b?Tiles.split(n.axis,n.ratio,a,b):a||b}
  const tree=remap(s.split);if(Tiles.valid(tree,[...ids.values()]))next.splits[name]=tree;
 }
 if(replace)next.space=next.spaces[0];
 return next
}
const api={MAX_SPACES,MAX_TABS,MAX_BYTES,safeName,materializedCount,fits,plan};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JelajahWorkspacePolicy=api;
})(globalThis);
