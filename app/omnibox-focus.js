/* Native browser-style first focus, with ordinary caret placement afterwards. */
(function(root){
"use strict";
function install(doc){
 let engaged=null,restoring=false;
 const isField=e=>e instanceof doc.defaultView.HTMLInputElement&&e.matches('[data-omnibox]');
 const restore=(input,selection)=>{
  if(!isField(input)||!input.isConnected)return;
  restoring=true;
  try{
   if(doc.activeElement!==input)input.focus({preventScroll:true});
   if(selection)input.setSelectionRange(selection.start,selection.end,selection.direction||'none');
   engaged=input;
  }finally{restoring=false}
 };
 const select=input=>{if(isField(input))restore(input,{start:0,end:input.value.length,direction:'none'})};
 doc.addEventListener('focusin',e=>{
  if(!isField(e.target))return;
  engaged=e.target;
  if(!restoring)e.target.select();
 });
 doc.addEventListener('focusout',e=>{if(e.target===engaged&&!restoring)engaged=null});
 doc.defaultView.addEventListener('blur',()=>{engaged=null});
 doc.addEventListener('pointerdown',e=>{
  const input=e.target;
  if(e.button!==0||!isField(input))return;
  // Prevent only the initial click's default caret placement. A second
  // click, drag, double click or keyboard selection behaves normally.
  if(doc.activeElement!==input||engaged!==input){
   e.preventDefault();select(input);
  }
 },true);
 return {select,restore,reset:()=>{engaged=null}};
}
root.JelajahOmniboxFocus={install};
})(globalThis);
