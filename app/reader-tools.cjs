'use strict';
// Evaluated in a site renderer on explicit request. Only plain text from
// article-like regions is returned; no HTML, scripts, links, cookies or forms.
function readArticle(){
 const candidates=[...document.querySelectorAll('article,main,[role="main"]')].slice(0,30);
 if(!candidates.length)return null;
 const skip='nav,aside,footer,header,form,button,script,style,[aria-hidden="true"],[hidden],[role="navigation"],[role="complementary"],[role="dialog"]';
 function blocks(node){
  const out=[];let chars=0;
  for(const p of node.querySelectorAll('h1,h2,h3,h4,p,blockquote,li')){
   if(p.closest(skip)||p.closest('blockquote,li')&&p.closest('blockquote,li')!==p||p.querySelector('p,li,blockquote'))continue;
   const style=getComputedStyle(p);if(style.display==='none'||style.visibility==='hidden'||!p.getClientRects().length)continue;
   const text=(p.innerText||'').replace(/\s+/g,' ').trim().slice(0,12000);
   if(!text||text.length<2)continue;
   const tag=p.tagName.toLowerCase();out.push({kind:tag,text});if(tag==='p'||tag==='blockquote'||tag==='li')chars+=text.length;
   if(out.length>=300||chars>=160000)break;
  }return {out,chars}
 }
 const best=candidates.map(blocks).sort((a,b)=>b.chars-a.chars)[0];
 if(!best||best.chars<400||best.out.filter(x=>x.kind==='p').length<2)return null;
 return {title:(document.querySelector('article h1,main h1,h1')?.innerText||document.title||'Reader').trim().slice(0,300),blocks:best.out};
}
function cleanArticle(value){
 if(!value||typeof value.title!=='string'||!Array.isArray(value.blocks))return null;
 const types=new Set(['h1','h2','h3','h4','p','blockquote','li']);let total=0,blocks=[];
 for(const x of value.blocks.slice(0,300)){if(!types.has(x?.kind)||typeof x.text!=='string')continue;const text=x.text.trim().slice(0,12000);if(!text||total+text.length>180000)break;total+=text.length;blocks.push({kind:x.kind,text})}
 return total>=400?{title:value.title.slice(0,300),blocks}:null
}
module.exports={expression:'('+readArticle.toString()+')()',cleanArticle};
