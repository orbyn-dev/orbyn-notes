"use strict";
const {SUBJECTS,CARDS,copy}=QZ,KEY="orbyn-mock-quiz-test-1",$=s=>document.querySelector(s);
/* Saved quizzes and attempts live in QZ. A test in progress lives here, one per quiz, in this tab only. */
const store={get(){try{return JSON.parse(sessionStorage.getItem(KEY))||{}}catch{return{}}},set(v){try{sessionStorage.setItem(KEY,JSON.stringify(v))}catch{}}};
let lives=store.get(),U={view:"none"},tick=null,last=0,warned=false,toastT=null,confirmFn=null,undoFn=null,beat=0;
const LEVEL={1:"Easier",2:"Medium",3:"Harder"},KIND={note:"Note",pdf:"PDF",link:"Link",homework:"Homework"};
const PRE={total:[120,300,600,900],perQuestion:[15,30,45,60]},LIM={total:[10,10800],perQuestion:[5,600]};

/* ---------- Helpers ---------- */
const esc=t=>String(t).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ic=(n,c="")=>`<svg class="ic ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const n=(c,w)=>`${c} ${w}${c===1?"":"s"}`,L=i=>"ABCD"[i];
const mmss=(ms,up=true)=>{const s=Math.max(0,up?Math.ceil(ms/1000):Math.round(ms/1000));return`${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`};
const day=at=>{const d=at.slice(0,10);return d===QZ.TODAY?"Today":new Date(d+"T12:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short"})};
const when=at=>`${day(at)}, ${at.slice(11,16)}`;
const nowAt=()=>{const d=new Date,p=x=>String(x).padStart(2,"0");return`${QZ.TODAY}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`};
const say=t=>{$("#live").textContent="";setTimeout(()=>$("#live").textContent=t,30)};
function toast(html,ms=7000){clearTimeout(toastT);$("#toast").innerHTML=html;if(html)toastT=setTimeout(()=>$("#toast").innerHTML="",ms)}
const S=()=>SUBJECTS[U.z.subject],mat=id=>S().mats.find(m=>m.id===id);
const itemUrl=q=>`subject-space.html?subject=${U.z.subject}${mat(q.mat)?.item?`&item=${mat(q.mat).item}`:""}`;
const studyUrl=(v="")=>`study.html?subject=${U.z.subject}${v?`&view=${v}`:""}`;
const srcLine=q=>{const m=mat(q.mat);return`${ic(m?.kind||"note")}${esc(m?.name||"Source")} · ${esc(q.place)}`};
const attempts=()=>QZ.load().attempts.filter(a=>a.quizId===U.z.id);
const score=QZ.score,pc=a=>Math.round(100*score(a)/a.items.length),right=(a,i)=>a.answers[i]===a.items[i].ans;
const misses=a=>a.items.map((_,i)=>i).filter(i=>!right(a,i));
const median=x=>{const s=[...x].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
/* Slow: at least 1.5 times the usual time in this attempt, and at least 5 seconds */
const slow=(a,i)=>a.items.length>2&&a.msPer[i]>=5000&&a.msPer[i]>=1.5*median(a.msPer);
const outOfTime=(a,i)=>a.timeUp!==false&&a.timer.mode==="perQuestion"&&a.msPer[i]>=a.timer.seconds*1000;
const timerText=t=>t.mode==="off"?"No timer":t.mode==="total"?`${mmss(t.seconds*1000)} for the whole quiz`:`${mmss(t.seconds*1000)} per question`;
const mix=x=>{for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]]}return x};
const planned=`<span class="st">Planned</span>`;
/* A mock exam is a saved quiz with kind:"exam": one clock, no hints, no answers until the end. Retrying its misses is ordinary practice. */
const isExam=()=>U.z?.kind==="exam",W=()=>isExam()?"exam":"quiz",inExam=()=>!!X()?.exam;

/* ---------- Test in progress ---------- */
const X=()=>lives[U.z?.id],saveLive=()=>store.set(lives);
const used=x=>x.ms.reduce((a,b)=>a+b,0);
const left=x=>x.timer.mode==="total"?x.timer.seconds*1000-used(x):x.timer.mode==="perQuestion"?x.timer.seconds*1000-x.ms[x.cur]:Infinity;
const lowAt=x=>x.timer.mode==="total"?Math.min(6e4,x.timer.seconds*200):Math.min(1e4,x.timer.seconds*250);
const running=()=>U.view==="take"&&X()&&!X().paused&&!X().closed[X().cur];
function missItems(a){const z=U.z.items;return misses(a).map(i=>copy(z.find(q=>q.qid===a.items[i].qid)||a.items[i]))}
/* A retry keeps the same pace as the whole quiz */
const paced=(t,k)=>t.mode!=="total"||k>=U.z.items.length?{...t}:{mode:"total",seconds:Math.max(10,Math.ceil(t.seconds*k/U.z.items.length/5)*5)};
function begin({from=null,reshuffle=false}={}){
  const go=()=>{const s=U.z.settings,src=from?missItems(from):copy(U.z.items),before=attempts().at(-1)?.items.map(q=>q.qid).join();
    let items=src;if(s.shuffleQuestions||reshuffle){mix(items);for(let t=0;reshuffle&&t<9&&items.length>1&&items.map(q=>q.qid).join()===before;t++)mix(items)}
    if(s.shuffleAnswers||reshuffle)items=items.map(q=>{const o=mix(q.opts.map((_,i)=>i));return{...q,opts:o.map(i=>q.opts[i]),ans:o.indexOf(q.ans)}});
    const e=v=>items.map(()=>v);
    lives[U.z.id]={items,answers:e(null),flags:e(false),ms:e(0),sure:e(null),hints:e(null),closed:e(false),cur:0,timer:paced(s.timer,items.length),feedback:isExam()&&from?"each":s.feedback,exam:isExam()&&!from,hide:false,paused:false,retryOf:from?.id||null};
    toast("");X().go=true;saveLive();if(!url(`?quiz=${U.z.id}`))return;delete X().go;U={...U,view:"take",retry:null};warned=false;show()};
  if(X()?.answers.some(a=>a!=null))ask("Start a new test?",`<p>You have a test in progress with ${n(X().answers.filter(a=>a!=null).length,"answer")}. Starting again throws those answers away.</p>`,"Keep it","Start new",go);else go()}
function startTick(){stopTick();last=performance.now();tick=setInterval(step,200)}
function stopTick(){clearInterval(tick);tick=null}
function step(){const t=performance.now(),d=t-last;last=t;if(!running())return;const x=X(),l=left(x);
  x.ms[x.cur]+=Math.min(d,l);if(++beat%10===0)saveLive();
  if(l-d<=0)return timeOut();
  const low=l-d<=lowAt(x);drawClock();
  if(low&&!warned){warned=true;say(`${mmss(l-d)} left${x.timer.mode==="total"?` for the ${W()}`:" for this question"}`)}}
function timeOut(){const x=X();if(dlg.open)dlg.close();
  if(x.timer.mode==="total")return finish(true);
  const i=x.cur;x.closed[i]=true;
  if(x.feedback==="each"){say("Time is up for this question. The answer is shown.");return show()}
  const order=x.items.map((_,k)=>(i+1+k)%x.items.length).filter(k=>!x.closed[k]),nx=order.find(k=>x.answers[k]==null)??order.find(k=>x.flags[k]);
  if(nx==null)return finish(true);
  go(nx);toast(`Time was up on question ${i+1}. ${x.answers[i]==null?"It has no answer.":"Your answer was kept."}`,4000);say(`Time was up on question ${i+1}. Now question ${nx+1}.`)}
function go(i){const x=X();if(i<0||i>=x.items.length)return;step();if(U.view!=="take"||X()!==x)return;x.cur=i;warned=false;show()}
function check(){const x=X(),i=x.cur;if(x.answers[i]==null||x.closed[i])return;step();if(U.view!=="take"||x.closed[i])return;x.closed[i]=true;render();$("#fb")?.focus({preventScroll:true});$("#fb")?.scrollIntoView({block:"nearest"})}
function next(){const x=X();x.cur<x.items.length-1?go(x.cur+1):done()}
function done(){const x=X(),un=x.answers.map((a,i)=>a==null?i:-1).filter(i=>i>=0),fl=x.flags.map((f,i)=>f&&!x.closed[i]?i:-1).filter(i=>i>=0);
  const open=un.filter(i=>!x.closed[i]);
  if(!un.length&&!fl.length)return finish(false);
  ask(x.exam?"Submit your exam?":"Finish the test?",`${un.length?`<p><b style="font-weight:500">${n(un.length,"question")} not answered</b> (${un.map(i=>i+1).join(", ")}). ${un.length===1?"It counts":"They count"} as wrong.</p>`:"<p>Every question is answered.</p>"}${fl.length?`<p>Flagged: ${fl.map(i=>i+1).join(", ")}.</p>`:""}<p class="t3">You can’t change answers after this.${x.timer.mode==="off"||!running()?"":" The timer is still running."}</p>`,"Keep going",x.exam?"Submit exam":"Finish and score",()=>finish(false),open.length?`<button class="ghost" data-act="jump" data-v="${open[0]}">Go to question ${open[0]+1}</button>`:"")}
function finish(){stopTick();if(dlg.open)dlg.close();const x=X(),ms=x.ms.map(Math.round);
  const a={id:QZ.id("a"),quizId:U.z.id,subject:U.z.subject,title:U.z.title,at:nowAt(),usedMs:ms.reduce((p,c)=>p+c,0),timer:x.timer,timeUp:null,items:x.items,answers:x.answers,msPer:ms,flags:x.flags,
    /* Optional extras, beyond the shared shape */ sure:x.sure,hints:x.hints.map(h=>h!=null),retryOf:x.retryOf,...(x.exam?{kind:"exam"}:{})};
  a.timeUp=x.timer.mode==="total"?a.usedMs>=x.timer.seconds*1000-1:a.items.some((_,i)=>outOfTime(a,i));
  QZ.load().attempts.push(a);QZ.save();delete lives[U.z.id];saveLive();toast("");
  if(!url(`?quiz=${U.z.id}&attempt=${a.id}`))return;result(a);say(`${a.timeUp&&x.timer.mode==="total"?"Time ran out. ":""}${score(a)} of ${a.items.length} right`)}
function result(a){U={...U,view:"result",a,retry:null,filter:misses(a).length?"missed":"all"};show()}
function pause(){const x=X();if(!x||x.paused)return;step();if(U.view!=="take"||X()!==x)return;x.paused=true;show()}
function resume(){const x=X();x.paused=false;U.view="take";show()}

/* ---------- Dialogs ---------- */
const dlg=$("#dlg");
function openDlg(h){dlg.innerHTML=`<div class="dl">${h}</div>`;if(!dlg.open)dlg.showModal()}
function ask(t,body,stay,yes,fn,extra=""){confirmFn=fn;openDlg(`<h2 id="dt">${t}</h2>${body}<div class="acts"><button class="ghost" data-act="close" autofocus>${stay}</button>${extra}<button class="btn" data-act="confirm">${yes}</button></div>`)}
let keysOn=true;
function keysDlg(){openDlg(`<h2 id="dt">Keys</h2><dl class="keysl">${[["1 to 4","Choose an answer"],["Enter",inExam()?"Next question":"Check, or next question"],["N","Skip or next"],["B","Back"],["F","Flag"],["H","Hint"],["G","Just guessing"],["S","Sure"],["P","Pause or resume"],["T","Hide or show the timer"]].filter(([k])=>!inExam()||!"HGSP".includes(k)).map(([k,v])=>`<dt><kbd>${k}</kbd></dt><dd>${v}</dd>`).join("")}</dl>
  <label class="chk"><input type="checkbox" id="keysOn" ${keysOn?"checked":""}><span>Use single keys<small>Turn off if you use voice control or press keys by accident.</small></span></label><div class="acts"><button class="btn" data-act="close" autofocus>Done</button></div>`)}
const hasCard=q=>CARDS[U.z.subject].includes(q.qid)||QZ.load().addedCards.some(c=>c.subject===U.z.subject&&c.qid===q.qid);
function cardsDlg(){const a=U.a,m=misses(a),free=m.filter(i=>!hasCard(a.items[i]));
  openDlg(`<h2 id="dt">Turn misses into flashcards</h2><p class="t3">${free.length?"The question goes on the front and the right answer on the back. They are due today.":"All of these are already flashcards."}</p>
  <div class="fq">${m.map(i=>{const q=a.items[i],h=hasCard(q);return`<label class="fl ${h?"off":""}"><input type="checkbox" name="card" value="${i}" ${h?"disabled":"checked"}><span>${esc(q.q)}<small>${h?"Already a flashcard":esc(q.opts[q.ans])}</small></span></label>`}).join("")}</div>
  <div class="acts"><button class="ghost" data-act="close" ${free.length?"":"autofocus"}>${free.length?"Cancel":"Close"}</button>${free.length?`<button class="btn" id="addC" data-act="addCards" autofocus>Add ${n(free.length,"flashcard")}</button>`:`<a class="btn" href="${studyUrl("cards")}">Open flashcards</a>`}</div>`)}

/* ---------- Views ---------- */
function side(){const sub=U.z?.subject,dead=(i,t)=>`<button class="nav" data-act="dead">${ic(i)}${t}</button>`;
  return`<nav class="side" id="side" aria-label="Orbyn Notes">${dead("note","All notes")}${dead("sun","Journal")}<a class="nav on" href="study.html${sub?`?subject=${sub}`:""}">${ic("cards")}Study</a>${dead("clip","Clips")}<a class="nav" href="subjects-graph.html${sub?`?subject=${sub}`:""}">${ic("graph")}Graph</a>
  <div class="grp">Subjects</div>${Object.entries(SUBJECTS).map(([k,s])=>`<a class="nav" href="subject-space.html?subject=${k}"><span class="dot" style="background:var(--s-${s.color})"></span>${s.name}</a>`).join("")}<div style="margin-top:auto">${dead("gear","Settings")}</div></nav><div class="scrim" id="scrim" data-act="menu"></div>`}
const head=(t,sub,back,label)=>`<header class="ph"><button class="icb menu" data-act="menu" aria-label="Open sidebar" aria-expanded="false">${ic("menu")}</button><a class="icb" href="${back}" ${label==="Back to the quiz"?'data-act="setup"':""} aria-label="${label}">${ic("left")}</a><h1 tabindex="-1">${t}</h1><span class="sub">${sub}</span><div class="acts">${planned}</div></header>`;
const radios=(name,list,cur)=>list.map(([v,t])=>`<label class="opt"><input type="radio" name="${name}" value="${v}" data-k="${name}${v}" ${String(v)===String(cur)?"checked":""}><span>${t}</span></label>`).join("");
function attemptList(cur){const l=attempts().reverse();return`<section class="sec" id="hist"><div><h2>Attempts</h2><span class="t3 sm-t">${l.length?"Newest first":""}</span></div>${l.length?l.map(a=>`<a class="row" href="?quiz=${esc(U.z.id)}&attempt=${esc(a.id)}" data-act="open" data-v="${esc(a.id)}" ${a.id===cur?'aria-current="page"':""}><span class="g">${when(a.at)}${a.id===cur?`<span class="st">This one</span>`:""}<small>${mmss(a.usedMs,false)} used${a.retryOf?" · missed only":""}${a.timeUp?" · time ran out":""}</small></span><span class="num t3">${pc(a)}%</span><span class="num">${score(a)} of ${a.items.length}</span></a>`).join(""):`<p class="empty t3">No attempts yet. Your first score will show here.</p>`}</section>`}
const scaleText=()=>{const t=U.z.settings.timer,k=U.set.count,p=paced(t,k);return t.mode==="total"?(k<U.z.items.length?`${mmss(p.seconds*1000)} for these ${k}, the same pace as the whole ${W()}. `:`About ${mmss(p.seconds*1000/k)} for each question. `)+`When it ends, the ${W()} is scored with the answers you have.`:t.mode==="perQuestion"?`Up to ${mmss(t.seconds*1000*k)} in all. ${U.z.settings.feedback==="each"?"When a question’s time ends it closes and shows the answer.":"When a question’s time ends it closes and the next one opens."}`:"Take as long as you need. Time used is still shown at the end."};

const V={
none(){return`<div class="page"><header class="ph"><button class="icb menu" data-act="menu" aria-label="Open sidebar" aria-expanded="false">${ic("menu")}</button><h1 tabindex="-1">${U.empty?esc(U.z.title):"This quiz isn’t here"}</h1></header><div class="pad"><p class="t3">${U.empty?"It has no questions yet.":"It may have been deleted, or the link is incomplete."}</p><div class="nx">${U.empty?`<a class="btn" href="quiz-build.html?quiz=${esc(U.z.id)}">Add questions</a><a class="ghost" href="${studyUrl()}">Back to Study</a>`:`<a class="btn" href="study.html">Back to Study</a>`}</div></div></div>`},

setup(){const z=U.z,s=z.settings,x=X(),r=U.retry,all=attempts(),la=all.filter(a=>!a.retryOf).at(-1)||all.at(-1),m=s.timer.mode,items=r?missItems(r):z.items,k=items.length;U.set.count=k;
  const title=r?`Retry the ${k===1?"one":k} you missed`:esc(z.title);
  if(r&&!k)return`<div class="page">${head("Nothing to retry",`${esc(z.title)} · ${S().name}`,studyUrl(),"Back to Study")}<div class="pad"><p>You got every question right on ${day(r.at)}.</p><div class="nx"><a class="btn" href="?quiz=${esc(z.id)}" data-act="setup">Take the whole ${W()}</a>${isExam()?"":`<a class="ghost" href="quiz-build.html?quiz=${esc(z.id)}">Make a harder version</a>`}</div>${attemptList()}</div></div>`;
  return`<div class="page">${head(title,`${r?esc(z.title)+" · ":""}${S().name}`,studyUrl(),"Back to Study")}<div class="pad">
  ${U.note?`<div class="banner warn" role="status">${ic("info")}<span>${U.note}</span></div>`:""}
  ${x?`<div class="facts"><div><b style="font-weight:500;font-size:15px">${x.exam?"Exam":"Test"} in progress, paused</b><small>${x.retryOf?"Missed questions only · ":""}${x.answers.filter(a=>a!=null).length} of ${x.items.length} answered${x.timer.mode==="total"?` · ${mmss(left(x))} left`:""}</small></div><div style="flex-direction:row;gap:8px;margin-left:auto" class="nx"><button class="ghost lg" data-act="over">Start over</button><button class="btn lg" data-act="resume" data-k="go">Resume</button></div></div>`
  :`<div class="facts"><dl><div><dt>Questions</dt><dd class="num">${k}</dd></div><div><dt>Last score</dt><dd class="num">${la?`${score(la)} of ${la.items.length}`:"None yet"}</dd>${la?`<small>${day(la.at)}</small>`:""}</div><div><dt>Timer</dt><dd class="num" id="tfact">${m==="off"?"Off":mmss(paced(s.timer,k).seconds*1000)}</dd><small id="tmode">${m==="off"?"":m==="total"?`whole ${W()}`:"per question"}</small></div></dl><button class="btn lg" data-act="start" data-k="go">${ic("play")}${isExam()&&!r?"Start exam":"Start"}</button></div>`}
  ${r&&!x?`<p><a class="lnk" href="?quiz=${esc(z.id)}" data-act="setup">Take the whole ${W()} instead</a></p>`:""}
  <div class="cols">${x?"":`<div class="setf" role="group" aria-label="Test settings">
  ${isExam()?`<p class="t2">${r?"This is practice, so you see the answer after each question.":"Exam rules: one clock, no hints, and answers only after you submit. If you leave, the clock pauses and your answers are kept."}</p>`:""}
  <fieldset><legend>${isExam()?"Time limit":"Timer"}</legend>${isExam()?"":`<div class="opts">${radios("mode",[["off","Off"],["total","Whole quiz"],["perQuestion","Per question"]],m)}</div>`}
  ${m==="off"||isExam()&&r?"":`<div class="opts" style="margin-top:10px" role="radiogroup" aria-label="Preset times">${radios("pre",PRE[m].map(v=>[v,m==="total"?`${v/60} min`:v===60?"1 min":`${v} s`]),s.timer.seconds)}</div>
  <div class="tin"><label for="typed">Or type a time</label><input id="typed" type="text" inputmode="text" autocomplete="off" value="${esc(U.set.typed??mmss(s.timer.seconds*1000))}" aria-describedby="tfmt terr"><span class="cap" id="tfmt">${m==="total"?"Minutes, or minutes:seconds":"Seconds, or minutes:seconds"}</span></div><p class="err-t" id="terr" role="alert"></p>`}
  <p class="help" id="thelp">${scaleText()}</p></fieldset>
  ${isExam()?"":`<fieldset><legend>Show the right answer</legend><div class="opts">${radios("feedback",[["each","After each question"],["end","At the end"]],s.feedback)}</div></fieldset>
  <fieldset><legend>Shuffle</legend><label class="chk"><input type="checkbox" name="shuffleQuestions" ${s.shuffleQuestions?"checked":""}><span>Questions<small>A new order each time</small></span></label><label class="chk"><input type="checkbox" name="shuffleAnswers" ${s.shuffleAnswers?"checked":""}><span>Answers<small>So you learn the answer, not its place</small></span></label></fieldset>`}
  ${isExam()&&r?"":`<p class="cap">Changes are saved for this ${W()}.</p>`}</div>`}${attemptList()}</div></div></div>`},

take(){const x=X(),i=x.cur,q=x.items[i],a=x.answers[i],k=x.items.length,cl=x.closed[i],each=x.feedback==="each",rev=cl&&each,timed=x.timer.mode!=="off",out=x.timer.mode==="perQuestion"&&cl&&left(x)<=0,un=x.answers.filter(v=>v==null).length,lastQ=i===k-1;
  const top=`<header class="sh"><button class="ghost" data-act="leave" aria-label="Leave the ${x.exam?"exam":"test"}. Your answers are kept.">${ic("left")}<span class="hidem">Leave</span></button><span class="hidem">${esc(U.z.title)}${x.retryOf?" · missed only":""}</span><span class="bar" role="progressbar" aria-label="Answered" aria-valuemin="0" aria-valuemax="${k}" aria-valuenow="${k-un}"><i style="width:${100*(k-un)/k}%"></i></span><span class="num">${i+1} of ${k}</span>`;
  if(x.paused)return top+`</header><div class="pause"><h1 tabindex="-1">Paused</h1><p class="t3">${k-un} of ${k} answered.${x.timer.mode==="total"?` ${mmss(left(x))} left.`:x.timer.mode==="perQuestion"&&!cl?` ${mmss(left(x))} left on question ${i+1}.`:""} The question is hidden until you resume.</p><div><button class="ghost lg" data-act="leave">Leave</button><button class="btn lg" data-act="resume" data-k="go">${ic("play")}Resume</button></div></div>`;
  const mark=j=>x.flags[j]?ic("flag"):"",res=j=>each&&x.closed[j]?(x.answers[j]===x.items[j].ans?ic("ok","g"):ic("x","b")):x.closed[j]?ic("clock","z"):"";
  return top+`${timed?`<span class="clock" id="clock" role="timer" aria-label="Time left"></span><button class="icb" data-act="hide" data-k="hide" title="${x.hide?"Show timer":"Hide timer"}" aria-label="${x.hide?"Show timer":"Hide timer"}">${ic(x.hide?"eye":"eyeoff")}</button>${x.exam?"":`<button class="icb" data-act="pause" data-k="pause" title="Pause" aria-label="Pause">${ic("pause")}</button>`}`:""}<button class="icb keyb" data-act="keys" data-k="keys" title="Keys" aria-label="Keys">${ic("keys")}</button></header>
  <div class="exam"><div class="quiz" style="width:100%"><div><span class="cap">${x.exam?`Question ${i+1}`:`${esc(q.topic)} · ${esc(mat(q.mat)?.name||"")}, ${esc(q.place)}`}</span><h1 tabindex="-1" id="qh">${esc(q.q)}</h1></div>
  <div class="ans" role="radiogroup" aria-labelledby="qh">${q.opts.map((o,j)=>{const r=rev&&j===q.ans,w=rev&&j===a&&!r,h=x.hints[i]===j;return`<label class="a ${r?"right":w?"wrong":""} ${cl||h?"lock":""} ${h?"out":""}"><input type="radio" name="ans" data-k="ans${j}" value="${j}" ${a===j?"checked":""} ${cl||h?"disabled":""}><span><span class="key">${L(j)}</span><span class="g">${esc(o)}</span>${r?`<span class="st ok">${ic("ok")}Right answer</span>`:w?`<span class="st err">${ic("x")}Your answer</span>`:h?`<span class="st">Ruled out</span>`:""}</span></label>`}).join("")}</div>
  ${cl||x.exam?"":`<div class="sure" role="group" aria-label="How sure are you? Optional" aria-disabled="${a==null}"><span>How sure are you?</span><div class="opts">${[["guess","Just guessing"],["sure","Sure"]].map(([v,t])=>`<button class="ghost" data-act="sure" data-v="${v}" data-k="sure${v}" aria-pressed="${x.sure[i]===v}" ${a==null?"disabled":""}>${t}</button>`).join("")}</div><span class="cap">Optional. Finds lucky guesses.</span></div>`}
  ${rev?`<div class="fb" id="fb" tabindex="-1" role="status"><b class="${a===q.ans?"ok-c":"no-c"}">${out?"Time is up. ":""}${a===q.ans?"Right":a==null?"No answer":"Not quite"}</b><p>${a===q.ans?"":`The answer is ${L(q.ans)}, ${esc(q.opts[q.ans])}. `}${esc(q.why)}</p><div class="src"><small>${srcLine(q)}</small>${esc(q.passage)}</div>${timed?`<span class="cap">The timer is stopped while you read this.</span>`:""}</div>`:cl?`<div class="fb" role="status"><b>Time is up for this question</b><p>${a==null?"It has no answer.":"Your answer was kept."}</p></div>`:""}
  <div class="foot"><button class="ghost" data-act="flag" data-k="flag" aria-pressed="${x.flags[i]}">${ic("flag")}${x.flags[i]?"Flagged":x.exam?"Flag for later":"Flag"}</button>${cl||x.exam?"":`<button class="ghost" data-act="hint" data-k="hint" ${x.hints[i]!=null?"disabled":""}>${ic("bulb")}${x.hints[i]!=null?"Hint used":"Hint"}</button><span class="cap">${x.hints[i]!=null?"Noted in your results. No points lost.":"Rules out one wrong answer. No points lost."}</span>`}</div>
  <div class="foot go"><span class="cap keys">${!keysOn?"":a==null&&!cl?"1 to 4 to choose, N to skip":each&&!cl?"Enter to check":lastQ?"Enter to finish":"Enter for next"}</span><div class="r"><button class="ghost lg" data-act="prev" data-k="prev" ${i?"":"disabled"}>Back</button>${cl?`<button class="btn lg next" data-act="next" data-k="nx">${lastQ?"See score":"Next question"}</button>`:a==null?`<button class="ghost lg next" data-act="next" data-k="nx">${lastQ?x.exam?"Submit exam":"Finish":"Skip"}</button>`:each?`<button class="btn lg next" data-act="check" data-k="nx">Check answer</button>`:`<button class="btn lg next" data-act="next" data-k="nx">${lastQ?x.exam?"Submit exam":"Finish":"Next question"}</button>`}</div></div></div>
  <nav class="navi" aria-label="Questions"><div style="display:flex;justify-content:space-between"><span>Questions</span><span class="t3">${un?`${un} not answered`:"All answered"}</span></div><ol>${x.items.map((_,j)=>`<li><button data-act="go" data-v="${j}" data-k="n${j}" class="${x.answers[j]!=null?"d":""} ${j===i?"c":""}" ${j===i?'aria-current="step"':""} aria-label="Question ${j+1}, ${x.answers[j]!=null?"answered":"not answered"}${x.flags[j]?", flagged":""}${each&&x.closed[j]?(x.answers[j]===x.items[j].ans?", right":", wrong"):x.closed[j]?", time is up":""}">${j+1}${mark(j)}${res(j)}</button></li>`).join("")}</ol><span class="cap">Filled means answered. ${each?"":"Right answers are shown "+(x.exam?"after you submit.":"at the end.")}</span><button class="ghost" style="background:var(--main);box-shadow:0 0 0 1px var(--line2)" data-act="done" data-k="done">${x.exam?"Submit exam":"Finish test"}</button></nav></div>`},

result(){const a=U.a,z=U.z,s=score(a),k=a.items.length,m=misses(a),all=attempts(),pos=all.findIndex(b=>b.id===a.id);
  const src=a.retryOf&&QZ.load().attempts.find(b=>b.id===a.retryOf),prev=a.retryOf?null:all.slice(0,pos<0?0:pos).filter(b=>!b.retryOf).at(-1);
  let ch;if(a.retryOf)ch=`<span class="st info">Missed only</span><span class="t3">${s} of the ${k} you missed${src?` on ${day(src.at)}`:""} ${s===1?"is":"are"} now right.</span>`;
  else if(!prev)ch=`<span class="st info">First attempt</span>`;
  else{const same=prev.items.length===k,d=same?s-score(prev):pc(a)-pc(prev),u=same?"":" points";ch=`<span class="st ${d>0?"ok":""}">${d>0?`Up ${d}${u}`:d<0?`Down ${-d}${u}`:"Same as last time"}</span><span class="t3">Last time: ${score(prev)} of ${prev.items.length}, ${day(prev.at)}</span>`}
  const un=a.answers.filter(v=>v==null).length,late=a.items.filter((_,i)=>outOfTime(a,i)).length,lucky=a.items.map((_,i)=>i).filter(i=>right(a,i)&&a.sure?.[i]==="guess"),over=m.filter(i=>a.sure?.[i]==="sure"),hints=(a.hints||[]).filter(Boolean).length;
  const group=f=>{const t=new Map;a.items.forEach((q,i)=>{const g=t.get(f(q))||{r:0,t:0};g.t++;g.r+=right(a,i);t.set(f(q),g)});return[...t]};
  const rows=l=>l.map(([t,g])=>`<div class="row"><div class="g">${esc(t)}<span class="bar"><i style="width:${100*g.r/g.t}%"></i></span></div><span class="num">${g.r} of ${g.t}</span></div>`).join("");
  const F=[["all","All",a.items.map((_,i)=>i)],["missed","Missed",m],["flagged","Flagged",a.items.map((_,i)=>i).filter(i=>a.flags[i])],["slow","Slow",a.items.map((_,i)=>i).filter(i=>slow(a,i))],...(lucky.length?[["lucky","Lucky guesses",lucky]]:[]),...(over.length?[["over","Sure but wrong",over]]:[])];
  const cur=F.find(f=>f[0]===U.filter)||F[0],max=Math.max(...a.msPer,1);
  const cards=m.filter(i=>!hasCard(a.items[i])).length;
  return`<div class="page">${head(a.kind==="exam"?"Exam score":"Score",`${esc(a.title)} · ${S().name} · ${when(a.at)}`,`?quiz=${esc(z.id)}`,"Back to the quiz")}<div class="pad">
  ${a.timeUp?`<div class="banner">${ic("clock")}<span>${a.timer.mode==="total"?`<b>Time ran out.</b> The ${W()} was scored with the answers you had${un?`. ${n(un,"question")} had no answer`:""}.`:`<b>Time ran out on ${n(late,"question")}.</b> Answers you had chosen were kept.`}</span></div>`:""}
  <div class="big"><b class="num">${s} of ${k}</b><span class="pc num">${pc(a)}%</span>${ch}</div>
  <p class="num">${s===k?"Every answer was right. ":""}${mmss(a.usedMs,false)} used, about ${mmss(a.usedMs/k,false)} per question. ${a.timer.mode==="off"?"No timer.":`Timer: ${timerText(a.timer).replace("whole quiz",`whole ${W()}`)}.`}</p>
  <p class="t3 sm-t">How it is counted: 1 point for each right answer. Wrong answers and questions with no answer get 0. Nothing is taken away.${a.kind==="exam"?"":` Hints${hints?` (${hints} used)`:""} and how sure you were do not change the score.`}</p>
  ${over.length?`<div class="banner warn">${ic("alert")}<span><b>${n(over.length,"answer")} you were sure of ${over.length===1?"was":"were"} wrong.</b> Go over ${over.length===1?"it":"them"} first.</span><div class="end"><button class="ghost" data-act="see" data-v="over">Show</button></div></div>`:""}
  ${lucky.length?`<div class="banner">${ic("info")}<span><b>${n(lucky.length,"lucky guess").replace("guesss","guesses")}.</b> Right, but you said you were guessing.</span><div class="end"><button class="ghost" data-act="see" data-v="lucky">Show</button></div></div>`:""}
  <div class="nx" role="group" aria-label="Next step">${m.length?`<button class="btn lg" data-act="retry">Retry the ${m.length===1?"one":m.length} you missed</button><button class="ghost lg" data-act="cards" data-k="cards">${cards?"Turn misses into flashcards":"Misses are in flashcards"}</button>`:""}${U.gone?"":`${isExam()?`<a class="${m.length?"ghost":"btn"} lg" href="study.html?subject=${z.subject}&exam=new">New mock exam</a>`:m.length?"":`<a class="btn lg" href="quiz-build.html?quiz=${esc(z.id)}">Make a harder version</a>`}<button class="ghost lg" data-act="again">Take it again, reshuffled</button>${m.length&&!isExam()?`<a class="ghost lg" href="quiz-build.html?quiz=${esc(z.id)}">Make a harder version</a>`:""}`}<a class="ghost lg" href="${studyUrl()}">Back to Study</a></div>
  <div class="two"><section class="sec"><div><h2>By topic</h2></div>${rows(group(q=>q.topic))}</section><section class="sec"><div><h2>By level</h2></div>${rows(group(q=>q.level).sort((p,q)=>p[0]-q[0]).map(([l,g])=>[LEVEL[l]||"Other",g]))}</section></div>
  <section class="sec"><div><h2>Time per question</h2></div><ol>${a.items.map((q,i)=>`<li><button class="tm" data-act="toQ" data-v="${i}"><span class="num t3">${i+1}</span>${right(a,i)?ic("ok","ok-c"):a.answers[i]==null?ic("dash","no-c"):ic("x","no-c")}<span class="sr">${right(a,i)?"Right":a.answers[i]==null?"No answer":"Wrong"}</span><span class="q1">${esc(q.q)}</span><span class="bar"><i style="width:${100*a.msPer[i]/max}%"></i></span><span class="num">${slow(a,i)?`<span class="t3">Slow </span>`:""}${mmss(a.msPer[i],false)}</span></button></li>`).join("")}</ol></section>
  <section class="sec" id="review"><div><h2 tabindex="-1" id="rh">Review</h2></div><div class="opts" role="radiogroup" aria-label="Show">${radios("filter",F.map(f=>[f[0],`${f[1]} ${f[2].length}`]),cur[0])}</div>
  ${cur[0]==="slow"?`<p class="help">Slow means at least 1.5 times your usual time here (${mmss(median(a.msPer),false)}).</p>`:""}<div style="margin-top:14px">${cur[2].length?cur[2].map(i=>one(a,i)).join(""):`<p class="empty t3">${{missed:"No misses. Nothing to go over.",flagged:"You didn’t flag any questions.",slow:"No question took much longer than the rest."}[cur[0]]||""}</p>`}</div></section>
  ${attemptList(a.id)}</div></div>`}
};
const one=(a,i)=>{const q=a.items[i],g=a.answers[i],ok=right(a,i);return`<article class="miss" id="q${i}" tabindex="-1" aria-label="Question ${i+1}"><h3 class="q">${i+1}. ${esc(q.q)}</h3>
  <dl><dt>Your answer</dt><dd>${g==null?`No answer <span class="st err">${ic("dash")}0 points</span>`:`${esc(q.opts[g])} <span class="st ${ok?"ok":"err"}">${ic(ok?"ok":"x")}${ok?"Right":"Wrong"}</span>`}</dd>${ok?"":`<dt>Right answer</dt><dd><b style="font-weight:500">${esc(q.opts[q.ans])}</b></dd>`}</dl><p>${esc(q.why)}</p>
  <div class="src"><small>${srcLine(q)}</small>${esc(q.passage)}</div><a class="lnk" style="width:max-content" href="${itemUrl(q)}">Open in ${S().name}</a>
  <div class="chips"><span class="st">${esc(q.topic)}</span><span class="st">${LEVEL[q.level]||""}</span><span class="st num">${mmss(a.msPer[i],false)}${slow(a,i)?", slow":""}</span>${outOfTime(a,i)?`<span class="st">${ic("clock")}Time ran out</span>`:""}${a.flags[i]?`<span class="st">${ic("flag")}Flagged</span>`:""}${a.hints?.[i]?`<span class="st">${ic("bulb")}Hint used</span>`:""}${a.sure?.[i]?`<span class="st">${a.sure[i]==="sure"?"You were sure":"You were guessing"}</span>`:""}</div></article>`};

function drawClock(){const el=$("#clock");if(!el)return;const x=X(),l=left(x),low=l<=lowAt(x)&&!(x.closed[x.cur]&&x.feedback==="each"&&l>0);el.classList.toggle("low",low);
  const t=x.hide?(low?"Almost out of time":"Timer hidden"):mmss(l),w=low&&!x.hide?"Low":"",h=`${ic("clock")}${w?`<span class="w">${w}</span>`:""}<span>${t}</span>`;if(el.dataset.h!==h){el.dataset.h=h;el.innerHTML=h}}
function render(focus){const f=U.view==="take",k=document.activeElement?.dataset?.k,sc=$(".sheet")?.scrollTop||0;
  $("#app").className="app"+(f?" focus":"");$("#app").innerHTML=(f?"":side())+`<main class="sheet">${V[U.view]()}</main>`;
  document.title=`${U.view==="result"?"Score":isExam()?"Mock exam":"Quiz"} · ${U.z?U.z.title+" · ":""}Orbyn Notes (Planned mock)`;
  if(f){drawClock();saveLive();if(!tick)startTick()}else stopTick();
  if(focus)$(X()?.paused&&f?'[data-k="go"]':"h1")?.focus({preventScroll:true});else{$(".sheet").scrollTop=sc;if(k)$(`[data-k="${CSS.escape(k)}"]`)?.focus({preventScroll:true})}}
const show=()=>render(true);

/* ---------- Where we are ---------- */
/* Opened straight from a file, the browser may refuse to change the address in place. Then load the page instead: false means "leaving". */
function url(q){if(location.search===q)return true;try{history.pushState(null,"",q);return true}catch{stopTick();U.view="none";location.search=q;return false}}
function route(first){if(dlg.open)dlg.close();toast("");const p=new URLSearchParams(location.search),d=QZ.load(),id=p.get("quiz"),aid=p.get("attempt"),at=d.attempts.find(a=>a.id===aid&&(!id||a.quizId===id));
  let z=d.quizzes.find(q=>q.id===(id||at?.quizId)),gone=false;
  if(!z&&at){gone=true;z={id:at.quizId,subject:at.subject,title:at.title,items:at.items,settings:{timer:{mode:"off",seconds:0},shuffleQuestions:true,shuffleAnswers:true,feedback:"each"}}}
  U={view:"none",z,gone,set:{count:0,typed:null},retry:null,note:""};
  if(!z)return show();
  const retry=p.get("retry")==="missed";
  if(at&&!retry)return result(at);
  if(!z.items.length){U.empty=true;return show()}
  if(aid&&!at)U.note="That result isn’t here any more. These are the ones you have.";
  if(retry){U.retry=at||attempts().at(-1)||null;if(!U.retry)U.note="You haven’t taken this quiz yet, so there is nothing to retry."}
  U.view="setup";
  if(X()?.go){delete X().go;X().paused=false;U.view="take";warned=false}
  else if(X()){X().paused=true;saveLive();if(first&&["reload","back_forward"].includes(performance.getEntriesByType("navigation")[0]?.type))U.view="take"}
  show()}

/* ---------- Timer setting ---------- */
function parseTime(v,m){v=v.trim();let s=null,r;if(/^\d+$/.test(v)||m==="total"&&/^\d+[.,]\d+$/.test(v))s=m==="total"?Math.round(parseFloat(v.replace(",","."))*60):+v;else if(r=v.match(/^(\d+):([0-5]\d)$/))s=r[1]*60+ +r[2];
  const[a,b]=LIM[m],ex=m==="total"?"10, or 7:30":"40, or 1:15";
  if(s==null)return{err:`Type a time like ${ex}.`};
  return s<a||s>b?{err:`Choose from ${mmss(a*1000)} to ${mmss(b*1000)}.`}:{s}}
function typed(){const el=$("#typed");if(!el)return true;const t=U.z.settings.timer,r=parseTime(el.value,t.mode);U.set.typed=el.value;
  el.setAttribute("aria-invalid",!!r.err);const e=$("#terr"),h=r.err?`${ic("alert")}<span>${r.err}</span>`:"";if(e.innerHTML!==h)e.innerHTML=h;
  document.querySelectorAll("[name=pre]").forEach(p=>p.checked=!r.err&&+p.value===r.s);
  if(r.err){$("#thelp").textContent="";$("#tfact")&&($("#tfact").textContent="Not set");return false}
  t.seconds=r.s;U.set[t.mode]=r.s;QZ.save();$("#thelp").textContent=scaleText();if($("#tfact"))$("#tfact").textContent=mmss(paced(t,U.set.count).seconds*1000);return true}

/* ---------- Actions ---------- */
const A={
  dead:()=>toast("Not part of this mock."),close:()=>dlg.close(),confirm(){const f=confirmFn;dlg.close();f?.()},
  menu(){const o=$("#side").classList.toggle("open");$("#scrim").classList.toggle("open",o);$(".menu").setAttribute("aria-expanded",o);(o?$("#side a,#side button"):$(".menu")).focus()},
  setup(){if(url(`?quiz=${U.z.id}`))route()},open(v){if(url(`?quiz=${U.z.id}&attempt=${v}`))route()},
  start(){if(!typed()){$("#typed").focus();$("#typed").select();return}begin({from:U.retry})},
  resume,pause,keys:keysDlg,check,next,done,prev:()=>go(X().cur-1),go:v=>go(+v),jump(v){dlg.close();go(+v)},
  over:()=>ask("Start over?",`<p>This throws away ${n(X().answers.filter(a=>a!=null).length,"answer")} from the test in progress. Past scores stay.</p>`,"Keep it","Start over",()=>{delete lives[U.z.id];saveLive();show()}),
  leave(){const x=X();step();if(X()!==x||U.view!=="take")return;x.paused=true;saveLive();route()},
  hide(){X().hide=!X().hide;render()},flag(){const x=X();x.flags[x.cur]=!x.flags[x.cur];render();say(x.flags[x.cur]?"Flagged":"Flag removed")},
  sure(v){const x=X(),i=x.cur;if(x.exam||x.answers[i]==null||x.closed[i])return;x.sure[i]=x.sure[i]===v?null:v;render()},
  hint(){const x=X(),i=x.cur,q=x.items[i];if(x.exam||x.hints[i]!=null||x.closed[i])return;const w=q.opts.map((_,j)=>j).filter(j=>j!==q.ans&&j!==x.answers[i]);x.hints[i]=w[Math.floor(Math.random()*w.length)];render();if(document.activeElement===document.body)$("#qh").focus({preventScroll:true});say(`${L(x.hints[i])} is ruled out`)},
  retry:()=>begin({from:U.a}),again:()=>begin({reshuffle:true}),cards:cardsDlg,
  addCards(){const a=U.a,ids=[...dlg.querySelectorAll("[name=card]:checked:not(:disabled)")].map(c=>a.items[c.value].qid),d=QZ.load();if(!ids.length)return;
    d.addedCards.push(...ids.map(qid=>({subject:a.subject,qid,from:a.id})));QZ.save();dlg.close();render();
    undoFn=()=>{d.addedCards=d.addedCards.filter(c=>!(c.subject===a.subject&&c.from===a.id&&ids.includes(c.qid)));QZ.save();render();toast("Removed again.",3000)};
    toast(`<span>${n(ids.length,"flashcard")} added.</span><button class="ghost" data-act="undo">Undo</button><a class="ghost" href="${studyUrl("cards")}">Open</a>`,9000);say(`${n(ids.length,"flashcard")} added`)},
  undo:()=>undoFn?.(),
  see(v){U.filter=v;render();$("#rh").focus({preventScroll:true});$("#review").scrollIntoView({block:"start"})},
  toQ(v){U.filter="all";render();const e=$("#q"+v);e.focus({preventScroll:true});e.scrollIntoView({block:"start"})},
  skipClock(){$("#tools").open=false;const x=U.z&&X();if(U.view!=="take"||x.paused||x.closed[x.cur]||x.timer.mode==="off")return toast("Start a test with a timer first.");x.ms[x.cur]+=Math.max(0,left(x)-10000);drawClock()},
  reset(){$("#tools").open=false;stopTick();lives={};saveLive();QZ.reset();if(new URLSearchParams(location.search).get("attempt")&&!QZ.load().attempts.some(a=>a.id===U.a?.id)&&!url(`?quiz=${U.z.id}`))return;route();toast("Sample data reset.")}
};
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");
  if(b&&!b.disabled&&!(b.href&&(e.metaKey||e.ctrlKey||e.shiftKey))){if(b.href)e.preventDefault();A[b.dataset.act](b.dataset.v)}
  if(!e.target.closest("#tools"))$("#tools").open=false});
document.addEventListener("input",e=>{if(e.target.id==="typed")typed()});
document.addEventListener("change",e=>{const t=e.target,s=U.z?.settings;
  if(t.id==="theme")return theme(t.value,true);
  if(t.id==="keysOn"){keysOn=t.checked;render();return}
  if(t.name==="card"){const c=dlg.querySelectorAll("[name=card]:checked:not(:disabled)").length,b=$("#addC");b.disabled=!c;b.textContent=c?`Add ${n(c,"flashcard")}`:"Choose at least one";return}
  if(t.name==="ans")return choose(+t.value);
  if(t.name==="filter"){U.filter=t.value;return render()}
  if(t.name==="mode"){if(s.timer.mode!=="off")U.set[s.timer.mode]=s.timer.seconds;const m=t.value;s.timer={mode:m,seconds:m==="off"?0:U.set[m]||(m==="total"?Math.min(180,Math.max(1,U.z.items.length))*60:45)};U.set.typed=null;QZ.save();return render()}
  if(t.name==="pre"){$("#typed").value=mmss(t.value*1000);return typed()}
  if(t.name==="feedback"){s.feedback=t.value;QZ.save();$("#thelp")&&typed()&&($("#thelp").textContent=scaleText());return}
  if(t.name==="shuffleQuestions"||t.name==="shuffleAnswers"){s[t.name]=t.checked;QZ.save()}});
function choose(i){const x=X();if(x.closed[x.cur]||x.hints[x.cur]===i||i>=x.items[x.cur].opts.length)return;x.answers[x.cur]=i;render();$(`[data-k="ans${i}"]`)?.focus({preventScroll:true})}
document.addEventListener("keydown",e=>{if(e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;
  if(e.key==="Escape"&&$("#side")?.classList.contains("open"))return A.menu();
  if(e.key==="Enter"&&e.target.id==="typed"){e.preventDefault();return A.start()}
  if(dlg.open||U.view!=="take"||e.target.closest?.(".strip"))return;
  const x=X(),k=e.key.toLowerCase(),btn=e.target.closest?.("button,a,select");
  if(e.key==="Enter"){if(btn||x.paused)return;e.preventDefault();if(x.closed[x.cur])next();else if(x.answers[x.cur]!=null)x.feedback==="each"?check():next();return}
  if(!keysOn)return;
  if(k==="p"&&(x.paused||x.timer.mode!=="off"&&!x.exam))return x.paused?resume():pause();
  if(x.paused)return;
  const i="1234".indexOf(k);if(i>=0)return choose(i);
  ({n:next,b:()=>go(x.cur-1),f:A.flag,h:A.hint,g:()=>A.sure("guess"),s:()=>A.sure("sure"),t:()=>x.timer.mode!=="off"&&A.hide(),"?":keysDlg})[k]?.()});
dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
addEventListener("popstate",()=>{if(U.view==="take"&&X()){step();if(X())X().paused=true;saveLive()}route()});
addEventListener("pagehide",()=>{if(U.view==="take"&&X()){step();if(X()){X().paused=true;saveLive()}}});
/* Another page may have changed the shared data, so never reuse a frozen copy of this one */
addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
function theme(t,save){document.documentElement.dataset.theme=t;$("#theme").value=t;if(save)for(const s of["sessionStorage","localStorage"])try{window[s].setItem("orbyn-mock-theme",t)}catch{}}
{let t;for(const s of["sessionStorage","localStorage"])try{t||=window[s].getItem("orbyn-mock-theme")}catch{}
 theme(["light","dark","dim"].includes(t)?t:matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light");QZ.save();route(true)}
