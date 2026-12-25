/* Local browser personality. No browsing data, network, or inference. */
(function (root) {
'use strict';
const general = [
 "Where to next?", "What now, boss?", "Another tab? Seriously?", "What are we pretending to research?",
 "Surely this will be useful.", "Let's pretend we're working.", "What's the plan, genius?", "One more tab won't hurt.",
 "Famous last words.", "The internet awaits. Unfortunately.", "Let's make some questionable decisions.",
 "You again?", "Well, here we are.", "What could possibly go wrong?", "This better be good.",
 "Back for more nonsense?", "Let's find out the hard way.", "Go ahead. I'm listening.", "What are we avoiding today?",
 "Ah shit, here we go again.", "There goes another hour.", "Let's accomplish absolutely something.",
 "An excellent use of your time.", "I trust your judgment. Mostly.", "How are we wasting time today?",
 "This is probably research.", "Choose your own distraction.", "Plot twist: another tab.", "The plot thickens.",
 "Well, that escalated quickly.", "Today's agenda: the internet.", "Oh look, another rabbit hole.",
 "Please proceed with questionable intent.", "So much internet. So little time.", "It seemed like a good idea.",
 "An entirely reasonable decision.", "Back by popular demand. Yours.", "Here goes nothing.", "Sure. Why not?",
 "The world is your search bar."
];
const developer = [
 "Powered by questionable decisions.", "It works on my machine.", "Your RAM sends its regards.", "Please don't check the system monitor.",
 "Yes, I'm built with Electron.", "Another Chromium instance. Lovely.", "Technically, this is productivity.",
 "Have you tried turning it off?", "Works as intended. Probably.", "We ship on Fridays.",
 "The bugs are complimentary.", "No thoughts. Just Chromium.", "Somewhere, a CPU fan spins.",
 "Trust me, I'm a browser.", "The developer is also confused.", "This feature was unnecessary.",
 "Please ignore the implementation.", "The source code is a cry for help.", "Compiled with unreasonable confidence.",
 "Memory is a social construct.", "The documentation is a suggestion.", "This tab is not a unit test.",
 "One more process. As a treat.", "There was a perfectly good browser.", "The UI passed the vibe check.",
 "We call this a feature.", "It has a README. Relax.", "A dependency probably did this.",
 "Everything is fine in development.", "Have you committed your changes?"
];
const contextual = {
 late:["Go to sleep, bro.","Surely this is the last tab.","Tomorrow is going to be interesting.","Sleep is apparently optional.","We both know how this ends."],
 dawn:["At this point, good morning.","The birds are almost awake.","This is getting out of hand."],
 monday:["My condolences.","Ah yes, consequences.","Here we go again."],
 friday:["Almost free.","Please don't deploy anything.","Just close the laptop."],
 ten:["You know these can close, right?","Collecting tabs again?","A modest collection."],
 twenty:["We need to talk.","Your RAM has some concerns.","Are you actually reading these?"],
 thirty:["This is becoming a problem.","I'm calling the RAM police.","An impressive commitment to chaos."],
 fifty:["How are we still alive?","Your computer deserves better.","At least we're consistent.","This is a stress test now."]
};
const developerNotes=["Made with love and an unreasonable amount of RAM.","The developer also uses this browser. Allegedly.","No venture capital was harmed in the making of this browser.","Somewhere between a side project and a financial mistake.","We have absolutely no business being this functional.","Yes, another Chromium browser. We're aware.","Zero days since the last questionable decision."];
function eligible(date, tabs) {
 const h=date.getHours(),d=date.getDay(),p=[];
 if(h>=3&&h<5)p.push(...contextual.dawn);
 else if(h>=23||h<3)p.push(...contextual.late);
 if(d===1&&h>=6&&h<12)p.push(...contextual.monday);
 if(d===5&&h>=12&&h<18)p.push(...contextual.friday);
 if(tabs>=50)p.push(...contextual.fifty);
 else if(tabs>=30)p.push(...contextual.thirty);
 else if(tabs>=20)p.push(...contextual.twenty);
 else if(tabs>=10)p.push(...contextual.ten);
 return p;
}
function createPicker(random=Math.random) {
 const recent=[];
 const choose=(options)=>options.filter(x=>!recent.includes(x));
 return (date=new Date(),tabs=0)=>{
  const ctx=eligible(date,tabs),n=random();
  let pool=n<.55?general:n<.8?developer:ctx.length?ctx:general;
  let choices=choose(pool);
  if(!choices.length)choices=choose([...general,...developer,...ctx]);
  const pick=choices[Math.min(choices.length-1,Math.floor(random()*choices.length))];
  recent.push(pick);if(recent.length>12)recent.shift();
  return pick;
 };
}
const api={general,developer,contextual,eligible,createPicker,developerNotes,select:createPicker()};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JelajahPersonality=api;
})(globalThis);
