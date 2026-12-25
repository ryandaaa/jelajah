'use strict';
const KEYS=['camera','microphone','notifications','geolocation','clipboard-read'];
const MODES=['ask','allow','block'];
function originOf(v){try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.origin:null}catch{return null}}
function sanitize(value){const out=Object.create(null);if(!value||typeof value!=='object')return out;for(const [origin,row] of Object.entries(value).slice(0,1000)){if(originOf(origin)!==origin||!row||typeof row!=='object')continue;const clean=Object.create(null);for(const k of KEYS)if(['allow','block'].includes(row[k]))clean[k]=row[k];if(Object.keys(clean).length)out[origin]=clean}return out}
function keysFor(permission,details={},request=false){
 if(permission==='media'){
  const types=request?details.mediaTypes:[details.mediaType];
  if(!Array.isArray(types)||!types.length||types.some(x=>!['audio','video'].includes(x)))return request?[]:['camera','microphone'];
  return [...new Set(types.map(x=>x==='audio'?'microphone':'camera'))]
 }
 return KEYS.includes(permission)?[permission]:[]
}
function status(map,origin){return Object.fromEntries(KEYS.map(k=>[k,map?.[origin]?.[k]||'ask']))}
function decision(map,origin,keys){if(!origin||!keys.length)return 'block';if(keys.some(k=>status(map,origin)[k]==='block'))return 'block';return keys.every(k=>status(map,origin)[k]==='allow')?'allow':'ask'}
function set(map,origin,key,value){if(originOf(origin)!==origin||!KEYS.includes(key)||!MODES.includes(value))return false;if(!map[origin])map[origin]=Object.create(null);if(value==='ask')delete map[origin][key];else map[origin][key]=value;if(!Object.keys(map[origin]).length)delete map[origin];return true}
module.exports={KEYS,MODES,originOf,sanitize,keysFor,status,decision,set};
