/* Dwindle-style binary split tree: IDs only, no website content or privileges. */
(function(root){
'use strict';
const MAX=6;
const leaf=id=>({kind:'leaf',id});
const split=(axis,ratio,first,second)=>({kind:'split',axis,ratio,first,second});
function ids(t,depth=0){if(!t||depth>MAX)return [];if(t.kind==='leaf')return typeof t.id==='string'?[t.id]:[];return t.kind==='split'?[...ids(t.first,depth+1),...ids(t.second,depth+1)]:[]}
function isValid(t,allowed,depth=0){if(!t||depth>MAX)return false;if(t.kind==='leaf')return typeof t.id==='string'&&allowed.has(t.id);return t.kind==='split'&&['x','y'].includes(t.axis)&&Number.isFinite(t.ratio)&&t.ratio>0&&t.ratio<1&&isValid(t.first,allowed,depth+1)&&isValid(t.second,allowed,depth+1)}
function valid(t,allowed){const a=ids(t);return a.length>=2&&a.length<=MAX&&new Set(a).size===a.length&&isValid(t,new Set(allowed))}
function migrate(t){if(t&&typeof t.left==='string'&&typeof t.right==='string'&&t.left!==t.right)return split('x',Math.max(.2,Math.min(.8,Number(t.ratio)||.5)),leaf(t.left),leaf(t.right));return t}
function remove(t,id){if(!t)return null;if(t.kind==='leaf')return t.id===id?null:t;const f=remove(t.first,id),s=remove(t.second,id);return !f?s:!s?f:split(t.axis,t.ratio,f,s)}
function insert(t,target,id,edge){if(!t||id===target||!ids(t).includes(target))return t;const original=ids(t);if(original.length>=MAX&&!original.includes(id))return null;let tree=remove(t,id);const axis=edge==='left'||edge==='right'?'x':'y',before=edge==='left'||edge==='top';function go(x){if(x.kind==='leaf')return x.id===target?split(axis,.5,before?leaf(id):x,before?x:leaf(id)):x;return split(x.axis,x.ratio,go(x.first),go(x.second))}return go(tree)}
function at(t,path){if(typeof path!=='string'||!/^r[01]*$/.test(path))return null;for(const c of path.slice(1)){if(t?.kind!=='split')return null;t=c==='0'?t.first:t.second}return t||null}
function swapSibling(t,id){if(!t||t.kind!=='split')return false;if((t.first.kind==='leaf'&&t.first.id===id)||(t.second.kind==='leaf'&&t.second.id===id)){[t.first,t.second]=[t.second,t.first];t.ratio=1-t.ratio;return true}return swapSibling(t.first,id)||swapSibling(t.second,id)}
function signature(t){return t.kind==='leaf'?t.id:'('+t.axis+signature(t.first)+','+signature(t.second)+')'}
function edgeFor(rect,x,y){const rx=(x-rect.x)/rect.width,ry=(y-rect.y)/rect.height;const edges=[['left',rx],['right',1-rx],['top',ry],['bottom',1-ry]].sort((a,b)=>a[1]-b[1]);if(edges[0][1]<.3)return edges[0][0];return rect.width>=rect.height?(rx<.5?'left':'right'):(ry<.5?'top':'bottom')}
function preview(rect,edge){const r={x:rect.x,y:rect.y,width:rect.width,height:rect.height};if(edge==='left'||edge==='right'){r.width=rect.width/2;if(edge==='right')r.x+=r.width}else{r.height=rect.height/2;if(edge==='bottom')r.y+=r.height}return r}
function ratio(value,size,axis){const n=Number(value),minimum=axis==='x'?160:105,m=Math.min(.45,Math.max(.20,minimum/Math.max(1,size-1)));return Math.min(1-m,Math.max(m,Number.isFinite(n)?n:.5))}
const api={MAX,leaf,split,ids,valid,migrate,remove,insert,at,swapSibling,signature,edgeFor,preview,ratio};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JelajahTiling=api;
})(globalThis);
