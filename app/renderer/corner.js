"use strict";
const mask=document.getElementById("mask");
if(new URLSearchParams(location.search).get("side")==="1")mask.classList.add("bottom");
function paintCorner(spec){
 document.documentElement.dataset.theme=spec.theme;
 document.documentElement.dataset.wash=spec.wash;
 const r=spec.width||12;mask.style.width=r+'px';mask.style.height=r+'px';mask.style.clipPath=mask.classList.contains('bottom')?`path('M 0 ${r} H ${r} A ${r} ${r} 0 0 1 0 0 Z')`:`path('M 0 0 H ${r} A ${r} ${r} 0 0 0 0 ${r} Z')`;
 mask.style.backgroundSize=spec.w+"px "+spec.h+"px";
 mask.style.backgroundPosition=(-spec.x)+"px "+(-spec.y)+"px";
}
