'use strict';
document.getElementById('download-icon').innerHTML=JelajahLucide.icon('download');
function paintDownloadToast(spec){
 document.documentElement.dataset.theme=spec.theme==='light'?'light':'dark';
 const scale=[1,1.1,1.25,1.5].includes(spec.scale)?spec.scale:1;
 document.documentElement.style.zoom=String(scale);
 const n=document.getElementById('file-name');n.textContent=String(spec.name||'Download').slice(0,180);n.title=n.textContent;
}
