/* Original, dependency-free New Tab dot field. Paint only the dirty region
   around the pointer; settle and sleep rather than running a perpetual loop. */
(function(){
 'use strict';
 const STEP=24,RADIUS=144,PAD=RADIUS+STEP*2,BASE_RADIUS=1.05;
 function mount(host){
  const canvas=document.createElement('canvas');canvas.className='home-dot-grid';canvas.setAttribute('aria-hidden','true');
  host.prepend(canvas);
  const ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx){canvas.remove();return ()=>{}}
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let w=0,h=0,dpr=1,ink='',baseAlpha=.13,frame=0,disposed=false;
  let current={x:0,y:0,a:0},target={x:0,y:0,a:0},last={...current};
  const root=document.documentElement;
  function paint(rect,p){
   if(!w||!h)return;
   const x0=Math.max(0,Math.floor(rect.x)),y0=Math.max(0,Math.floor(rect.y));
   const x1=Math.min(w,Math.ceil(rect.x+rect.w)),y1=Math.min(h,Math.ceil(rect.y+rect.h));
   if(x1<=x0||y1<=y0)return;
   ctx.save();ctx.beginPath();ctx.rect(x0,y0,x1-x0,y1-y0);ctx.clip();ctx.clearRect(x0,y0,x1-x0,y1-y0);
   ctx.fillStyle=ink;
   for(let y=Math.max(STEP/2,Math.floor((y0-STEP)/STEP)*STEP+STEP/2);y<y1+STEP;y+=STEP){
    for(let x=Math.max(STEP/2,Math.floor((x0-STEP)/STEP)*STEP+STEP/2);x<x1+STEP;x+=STEP){
     const dx=x-p.x,dy=y-p.y,dist=Math.hypot(dx,dy),q=p.a*Math.max(0,1-dist/RADIUS)**2;
     const push=5*q,tx=x+(dist>.01?dx/dist*push:0),ty=y+(dist>.01?dy/dist*push:0);
     ctx.globalAlpha=baseAlpha+q*.45;
     ctx.beginPath();ctx.arc(tx,ty,BASE_RADIUS+q*1.8,0,Math.PI*2);ctx.fill();
    }
   }
   ctx.restore();
  }
  function full(){
   if(disposed)return;
   w=Math.max(1,host.clientWidth);h=Math.max(1,host.clientHeight);
   dpr=Math.min(1.5,window.devicePixelRatio||1);
   canvas.width=Math.ceil(w*dpr);canvas.height=Math.ceil(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
   ink=getComputedStyle(host).getPropertyValue('--ink').trim()||'#888';
   baseAlpha=root.dataset.theme==='dark'?.145:.175;
   paint({x:0,y:0,w,h},current);last={...current};
  }
  function dirty(a,b){
   const pts=[a,b].filter(p=>p.a>.0001);
   if(!pts.length)return;
   const x=Math.min(...pts.map(p=>p.x))-PAD,y=Math.min(...pts.map(p=>p.y))-PAD;
   const right=Math.max(...pts.map(p=>p.x))+PAD,bottom=Math.max(...pts.map(p=>p.y))+PAD;
   paint({x,y,w:right-x,h:bottom-y},b);
  }
  function schedule(){if(!frame&&!disposed&&!document.hidden&&!motion.matches)frame=requestAnimationFrame(tick)}
  function tick(){
   frame=0;if(disposed||!host.isConnected||document.hidden||motion.matches)return;
   const p={x:current.x+(target.x-current.x)*.27,y:current.y+(target.y-current.y)*.27,a:current.a+(target.a-current.a)*.26};
   const settled=Math.hypot(target.x-p.x,target.y-p.y)<.35&&Math.abs(target.a-p.a)<.008;
   current=settled?{...target}:p;if(settled&&current.a===0){full()}else{dirty(last,current);last={...current}}
   if(!settled)schedule();
  }
  function pointer(e){
   if(motion.matches||document.hidden||e.pointerType==='touch')return;
   const r=host.getBoundingClientRect(),x=(e.clientX-r.left)*w/Math.max(1,r.width),y=(e.clientY-r.top)*h/Math.max(1,r.height);
   if(current.a<.001){current.x=x;current.y=y;last={...current}}
   target={x,y,a:1};schedule();
  }
  function leave(){target={...current,a:0};schedule()}
  function reset(){
   if(frame)cancelAnimationFrame(frame);frame=0;current={...current,a:0};target={...current};full();
  }
  const resize=new ResizeObserver(full),theme=new MutationObserver(full);
  resize.observe(host);theme.observe(root,{attributes:true,attributeFilter:['data-theme','data-wash']});
  host.addEventListener('pointermove',pointer,{passive:true});host.addEventListener('pointerleave',leave);
  document.addEventListener('visibilitychange',reset);motion.addEventListener('change',reset);full();
  return ()=>{disposed=true;if(frame)cancelAnimationFrame(frame);resize.disconnect();theme.disconnect();host.removeEventListener('pointermove',pointer);host.removeEventListener('pointerleave',leave);document.removeEventListener('visibilitychange',reset);motion.removeEventListener('change',reset);canvas.remove()};
 }
 window.JelajahDotGrid={mount};
})();
