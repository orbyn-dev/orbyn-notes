"use strict";
/* ---------- Setup ---------- */
const $=s=>document.querySelector(s),copy=x=>JSON.parse(JSON.stringify(x)),DAY=864e5,KEY="orbyn-mock-study-1";
const store={get(k){for(const w of["sessionStorage","localStorage"])try{const v=window[w].getItem(k);if(v)return v}catch{}return null},json(k){try{return JSON.parse(sessionStorage.getItem(k))}catch{return null}},set(k,v){try{sessionStorage.setItem(k,JSON.stringify(v))}catch{}}};
const TODAY=new Date(QZ.TODAY+"T00:00:00").getTime();
/* The date comes from the sample data. Only the time of day is real. */
const now=()=>{const d=new Date;return TODAY+(d.getHours()*3600+d.getMinutes()*60+d.getSeconds())*1000+d.getMilliseconds()};
/* Local time, as in the shared data */
const stamp=()=>`${QZ.TODAY}T${new Date().toTimeString().slice(0,8)}`;
const HUE={green:"var(--s-green)",blue:"var(--s-blue)",amber:"var(--s-amber)",purple:"var(--s-purple)"};
const KIND={note:"Note",pdf:"PDF",link:"Link",homework:"Homework"},TYPE={basic:"Basic",reversed:"Reversed",cloze:"Fill in the blank"};
const WEAK=.7,MIN=3,ENOUGH=3; /* under 70% right after 3 or more answers; a score chart needs 3 full attempts */
const G=["again","hard","good","easy"],cap=t=>t[0].toUpperCase()+t.slice(1);

/* ---------- Helpers ---------- */
const esc=t=>String(t).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ic=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const n=(c,w)=>`${c} ${w}${c===1?"":w.endsWith("s")?"es":w.endsWith("z")?"zes":"s"}`;
const slug=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,"-");
const day0=t=>{const d=new Date(t);d.setHours(0,0,0,0);return d.getTime()};
const days=t=>Math.round((day0(t)-TODAY)/DAY);
const date=t=>{const d=new Date(t);return d.toLocaleDateString("en-GB",{day:"numeric",month:"short",...(d.getFullYear()!==new Date(TODAY).getFullYear()&&{year:"numeric"})})};
const near=t=>{const k=days(t);return k<=0?"Today":k===1?"Tomorrow":date(t)};
const time=t=>new Date(t).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"});
const mmss=ms=>{const s=Math.round(ms/1000);return`${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`};
const list=a=>a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a.at(-1);
const say=t=>{$("#live").textContent="";setTimeout(()=>$("#live").textContent=t,30)};
let toastT;function toast(html,ms=7000){clearTimeout(toastT);$("#toast").innerHTML=html;if(html)toastT=setTimeout(()=>$("#toast").innerHTML="",ms)}
let undoFn=null;const undoToast=(text,fn)=>{undoFn=fn;toast(`<span>${text}</span><button class="ghost" data-act="undo">Undo</button>`,9000)};
const planned=`<span class="st">Planned</span>`;

/* ---------- State. Cards and reviews live here; quizzes, attempts and added cards live in QZ ---------- */
const SUBJ=copy(QZ.SUBJECTS);
try{for(const x of JSON.parse(store.get("orbyn-mock-subjects"))||[])if(x&&typeof x.name==="string"&&/^[\w-]+$/.test(x.id)&&!Object.hasOwn(SUBJ,x.id)&&!(x.items||[]).length)SUBJ[x.id]={name:x.name,color:HUE[x.colour]?x.colour:"purple",exam:/^\d{4}-\d\d-\d\d$/.test(x.exam)?date(x.exam+"T00:00"):null,topics:[],mats:[]}}catch{}
const sched=(state,due,ivl)=>({state,intervalDays:ivl,ease:2.5,repetitions:state==="new"?0:2,lapses:0,due,last:state==="new"?null:due-ivl*DAY});
const blanks=t=>[...t.matchAll(/\{\{([\w-]{1,100})::(.*?)\}\}/g)];
const keysOf=e=>e.type==="reversed"?["forward","reverse"]:e.type==="cloze"?blanks(e.text).map(b=>b[1]):["forward"];
const fromQ=(s,q,sch)=>({id:`${s}:${q.qid}`,qid:q.qid,subject:s,deck:null,topic:q.topic,type:"basic",front:q.q,back:q.opts[q.ans],tags:[],mat:q.mat,place:q.place,passage:q.passage,from:null,rev:[{key:"forward",sch}]});
function seed(empty){
  const t=now(),E=[],s0={entries:E,decks:[],log:[],seen:{},next:1,pace:{},set:{newPerDay:10,reviewsPerDay:100,dayStart:4,showNext:true,bring:true}};
  if(empty)return s0;
  for(const s in QZ.CARDS){let a=0,b=0;for(const id of QZ.CARDS[s])E.push(fromQ(s,QZ.find(s,id),QZ.DUE[s].includes(id)?sched("review",t-(9-a++)*6e4,3):sched("review",t+(b+++4)*DAY,7)))}
  /* Two decks from today's Study, made before subjects existed. Nothing in them is due, so the shared due counts still match. */
  s0.decks=[{id:"d1",title:"Chapter 5 revision",subject:null},{id:"d2",title:"Portuguese basics",subject:null}];
  const old=(deck,type,x,tags,at)=>{const e={id:"o"+s0.next++,qid:null,subject:null,deck,topic:null,type,front:"",back:"",text:"",tags,mat:null,from:null,...x};e.rev=keysOf(e).map((key,i)=>({key,sch:sched("review",t+(at+i)*DAY,at+i+2)}));E.push(e)};
  old("d1","basic",{front:"What does ATP stand for?",back:"Adenosine triphosphate"},["respiration"],6);
  old("d1","reversed",{front:"Glycolysis",back:"Splits one glucose into two pyruvate"},["respiration"],6);
  old("d1","cloze",{text:"{{a::NADH}} and {{b::FADH2}} carry electrons to the electron transport chain."},["respiration"],8);
  old("d2","basic",{front:"Bom dia",back:"Good morning"},["trip"],9);
  old("d2","reversed",{front:"Obrigado",back:"Thank you"},["trip"],10);
  return s0}
const none=()=>({quizzes:[],attempts:[],addedCards:[],next:1});
let S,Z,U,SUBJECTS=SUBJ;
function enter(world){
  U.world=world;SUBJECTS=SUBJ;Z=QZ.load();S=store.json(KEY)||seed();
  if(world==="first"){Z=none();S=seed(true)}
  else if(world==="done"){Z=copy(Z);S=copy(S);let i=0;for(const e of S.entries)for(const r of e.rev)if(r.sch.due<=now()+DAY){r.sch.due=now()+(1+i++%3)*DAY;r.sch.last=now()}}
  else if(world==="empty"){Z=copy(Z);S=copy(S);SUBJECTS={...SUBJ,chemistry:{name:"Chemistry",color:"purple",exam:null,topics:[],mats:[]}}}
  if(world!=="empty"&&U.sub==="chemistry"&&!SUBJ.chemistry)U.sub="";
  sync()}
const save=()=>{if(U.world==="sample"){store.set(KEY,S);QZ.save()}store.set(KEY+"-ui",{...U,menu:null})};
const newId=p=>U.world==="sample"?QZ.id(p):p+"x"+(Z.next++);
/* Misses added as cards, here or on the result page. A miss that has no card makes one; a miss that has a card brings it to today. */
function sync(){
  const live=new Set;
  for(const a of Z.addedCards){if(!SUBJECTS[a.subject])continue;const k=`${a.from}:${a.qid}`;live.add(k);if(S.seen[k])continue;
    let e=S.entries.find(e=>e.subject===a.subject&&e.qid===a.qid);
    if(e){const r=e.rev[0];S.seen[k]={id:e.id,due:r.sch.due,from:e.from,last:r.sch.last};e.from=a.from;if(S.set.bring&&r.sch.due>now())r.sch.due=now()}
    else{const q=pool(a.subject).get(a.qid)||(QZ.BANK[a.subject]||[]).find(q=>q.qid===a.qid);if(!q)continue;e=fromQ(a.subject,q,sched("new",now(),0));e.from=a.from;S.entries.push(e);S.seen[k]={id:e.id,made:true}}}
  for(const k in S.seen)if(!live.has(k)){const x=S.seen[k],e=S.entries.find(e=>e.id===x.id);delete S.seen[k];if(!e)continue;
    if(x.made){if(!e.rev[0].sch.last)S.entries=S.entries.filter(y=>y!==e);else e.from=null}
    else{e.from=x.from;if(e.rev[0].sch.last===x.last)e.rev[0].sch.due=x.due}}
  /* Proposal: a card you missed in a quiz since its last review is due today. Its interval stays; only a grade changes that. */
  for(const s of ids())for(const k of record(s).values()){if(k.ok)continue;const e=S.entries.find(e=>e.subject===s&&e.qid===k.q.qid),r=e?.rev[0].sch;if(!e||Date.parse(k.a.at)<=(r.last??Infinity))continue;e.from=k.a.id;if(S.set.bring&&r.due>now())r.due=now()}}

/* ---------- Reading the data ---------- */
const ids=()=>Object.keys(SUBJECTS),sub=s=>SUBJECTS[s];
const dot=s=>`<span class="dot" style="background:${HUE[sub(s).color]||HUE.purple}"></span>`;
const inSub=(x,s=U.sub)=>s?x.subject===s:x.subject==null||!!SUBJECTS[x.subject];
const cards=f=>S.entries.filter(f).flatMap(e=>e.rev.map(r=>({e,r,id:e.id+"|"+r.key})));
const scoped=()=>cards(e=>inSub(e));
const cardBy=id=>{const k=id.lastIndexOf("|"),e=S.entries.find(e=>e.id===id.slice(0,k)),r=e?.rev.find(r=>r.key===id.slice(k+1));return r&&{e,r,id}};
function face(c){const{e,r}=c;if(e.type!=="cloze")return r.key==="reverse"?[e.back,e.front]:[e.front,e.back];
  const show=q=>e.text.replace(/\{\{([\w-]{1,100})::(.*?)\}\}/g,(_,k,a)=>q&&k===r.key?"[...]":a);return[show(true),show(false)]}
const studyDay=t=>day0(t-S.set.dayStart*36e5);
const todayLog=()=>S.log.filter(l=>studyDay(l.at)===studyDay(now()));
/* Same queue rules as reviewQueue in web/src/study/model.ts: daily limits, new cards last, then oldest due */
function queue(cs){const t=todayLog(),fresh=new Set(t.filter(l=>l.before.state==="new").map(l=>l.id)),seen=new Set(t.map(l=>l.id));
  let a=Math.max(0,S.set.newPerDay-fresh.size),b=Math.max(0,S.set.reviewsPerDay-(seen.size-fresh.size));
  const ok=new Set(cards(()=>true).filter(c=>c.r.sch.due<=now()).sort(order).filter(c=>seen.has(c.id)||(c.r.sch.state==="new"?a-->0:b-->0)).map(c=>c.id));
  return cs.filter(c=>ok.has(c.id)).sort(order)}
const order=(x,y)=>(x.r.sch.state==="new")-(y.r.sch.state==="new")||x.r.sch.due-y.r.sch.due||x.id.localeCompare(y.id);
const nextOf=cs=>{const f=cs.map(c=>c.r.sch.due).filter(d=>d>now()).sort((a,b)=>a-b);return f.length?{at:f[0],k:f.filter(d=>day0(d)===day0(f[0])).length}:null};
const nextText=cs=>{const x=nextOf(cs);return x?`Next review ${days(x.at)<=0?"later today":near(x.at).replace("Tomorrow","tomorrow")}, ${n(x.k,"card")}`:""};
const attempts=(s=U.sub)=>Z.attempts.filter(a=>s?a.subject===s:!!SUBJECTS[a.subject]).sort((a,b)=>b.at.localeCompare(a.at));
const quizzes=(s=U.sub)=>Z.quizzes.filter(z=>s?z.subject===s:!!SUBJECTS[z.subject]);
const pct=(r,t)=>Math.round(100*r/t);
const missed=a=>a.items.filter((q,i)=>a.answers[i]!==q.ans);
/* quiz-test.html marks a retry of missed questions with retryOf. It can't be compared with a full attempt */
const isRetry=a=>!!a.retryOf;
/* Per question: times asked, times missed, and the newest answer */
function record(s){const m=new Map;for(const a of attempts(s).reverse())a.items.forEach((q,i)=>{const k=m.get(q.qid)||{q,s,asked:0,wrong:0};k.asked++;k.ok=a.answers[i]===q.ans;if(!k.ok)k.wrong++;k.a=a;k.g=a.answers[i];if(!k.ok)k.miss=a;m.set(q.qid,k)});return m}
const records=(s=U.sub)=>(s?[s]:ids()).flatMap(x=>[...record(x).values()]);
function byTopic(as){const t={};for(const a of as)a.items.forEach((q,i)=>{const k=a.subject+"|"+q.topic,r=t[k]??={s:a.subject,topic:q.topic,right:0,total:0,quizzes:new Set,miss:[]};r.total++;r.quizzes.add(a.id);if(a.answers[i]===q.ans)r.right++;else r.miss.push({q,a,g:a.answers[i]})});return Object.values(t)}
const weakest=as=>byTopic(as).filter(r=>r.total>=MIN&&r.right/r.total<WEAK).sort((a,b)=>a.right/a.total-b.right/b.total);
/* Questions the student already accepted: in a saved quiz, an attempt or a card. Nothing here is new AI text. */
function pool(s){const m=new Map;for(const z of Z.quizzes)if(z.subject===s)z.items.forEach(q=>m.set(q.qid,q));for(const a of Z.attempts)if(a.subject===s)a.items.forEach(q=>m.has(q.qid)||m.set(q.qid,q));for(const e of S.entries)if(e.subject===s&&e.qid&&!m.has(e.qid)){const q=(QZ.BANK[s]||[]).find(q=>q.qid===e.qid);if(q)m.set(q.qid,q)}return m}
const hasCard=(s,qid)=>S.entries.some(e=>e.subject===s&&e.qid===qid);
const loose=s=>records(s).filter(r=>!r.ok&&!hasCard(r.s,r.q.qid));

/* ---------- Links ---------- */
const url=(p,o)=>p+"?"+new URLSearchParams(Object.entries(o).filter(([,v])=>v)).toString();
const build=o=>url("quiz-build.html",o),test=o=>url("quiz-test.html",o),space=(s,item)=>url("subject-space.html",{subject:s,item});
const seeA=a=>test({quiz:a.quizId,attempt:a.id});
const makeQuiz=()=>U.sub?build({subject:U.sub}):"quiz-build.html";

/* ---------- Suggestions. Each one shows the evidence it came from ---------- */
function suggest(s=U.sub){
  const re=new Set(records(s).filter(r=>!r.ok).map(r=>r.s+r.q.qid)),newest=new Map;
  for(const a of attempts(s))if(!newest.has(a.quizId)&&Z.quizzes.some(z=>z.id===a.quizId))newest.set(a.quizId,a);
  const open=[...newest.values()].map(a=>({a,m:missed(a),k:missed(a).filter(q=>re.has(a.subject+q.qid)).length})).filter(x=>x.k).sort((x,y)=>y.k-x.k)[0];
  if(open){const{a,m,k}=open;return{s:a.subject,title:`Retry ${n(m.length,"question")} from ${a.title}`,why:`You missed ${m.length} of ${a.items.length} on ${date(a.at)}${k<m.length?`. ${k} still to get right`:" and haven’t tried since"}.`,label:"Retry",href:test({quiz:a.quizId,retry:"missed",attempt:a.id})}}
  const z=quizzes(s).find(z=>z.kind!=="exam"&&!Z.attempts.some(a=>a.quizId===z.id));
  if(z)return{s:z.subject,title:z.title,why:`Saved ${date(z.createdAt)}, not taken yet.`,label:"Start",href:test({quiz:z.id})};
  for(const x of s?[s]:ids()){const seen=new Set(byTopic(attempts(x)).map(r=>r.topic)),t=attempts(x).length&&sub(x).topics.find(t=>!seen.has(t)&&sub(x).mats.some(m=>m.topics.includes(t)));if(t)return{s:x,title:`A first quiz on ${t}`,why:`You have material on ${t} but no quiz answers yet.`,label:"Make it",href:build({subject:x,topic:slug(t)})}}
  const old=attempts(s).filter(a=>Z.quizzes.some(z=>z.id===a.quizId)).at(-1);
  return old?{s:old.subject,title:old.title,why:`You last took it on ${date(old.at)} and got ${QZ.score(old)} of ${old.items.length}.`,label:"Take again",href:test({quiz:old.quizId})}:null}
const keeps=(s=U.sub)=>records(s).filter(r=>r.wrong>1&&!r.ok).sort((a,b)=>b.wrong-a.wrong);
function warm(s){const rec=record(s),by={};for(const q of pool(s).values())(by[q.topic]??=[]).push(q);const ts=Object.keys(by);if(ts.length<2)return null;
  for(const t of ts)by[t].sort((a,b)=>(rec.get(a.qid)?.ok??.5)-(rec.get(b.qid)?.ok??.5));const out=[];while(out.length<5&&ts.some(t=>by[t].length))for(const t of ts)if(by[t].length&&out.length<5)out.push(by[t].shift());
  return{s,items:out,topics:[...new Set(out.map(q=>q.topic))]}}
const examAt=s=>sub(s).exam?day0(new Date(sub(s).exam)):null;
const warmPick=()=>(U.sub?[U.sub]:ids().sort((a,b)=>(examAt(a)??9e15)-(examAt(b)??9e15))).map(warm).find(Boolean);
/* A mock exam uses questions that were already checked and saved, so nothing is given away while making one.
   It takes turns between topics, and starts with questions that have been in the fewest mock exams. */
const isEx=x=>x.kind==="exam",EXMIN=3;
const examPool=(s,ts)=>[...pool(s).values()].filter(q=>!ts||ts.includes(q.topic));
function pickExam(s,ts,k){const used={},by={};for(const z of Z.quizzes)if(isEx(z)&&z.subject===s)z.items.forEach(q=>used[q.qid]=(used[q.qid]||0)+1);
  for(const q of examPool(s,ts).map(q=>[q,Math.random()]).sort((a,b)=>(used[a[0].qid]||0)-(used[b[0].qid]||0)||a[1]-b[1]).map(x=>x[0]))(by[q.topic]??=[]).push(q);
  const out=[];while(out.length<k&&Object.values(by).some(a=>a.length))for(const t in by)if(by[t].length&&out.length<k)out.push(by[t].shift());return out}
function examRow(){const live=Object.keys(store.json("orbyn-mock-quiz-test-1")||{}),mine=quizzes().filter(isEx),ready=mine.filter(z=>!Z.attempts.some(a=>a.quizId===z.id)&&!live.includes(z.id)).at(-1),last=attempts().find(a=>isEx(a)),can=(U.sub?[U.sub]:ids()).some(s=>examPool(s).length>=EXMIN);
  if(ready)return`<div class="row"><div class="g">${esc(ready.title)}<small>${tagS(ready.subject)}${n(ready.items.length,"question")} · ${ready.settings.timer.seconds/60} min</small></div><div class="end"><a class="ghost" href="${test({quiz:ready.id})}">Open<span class="sr"> ${esc(ready.title)}</span></a></div></div>`;
  return`<div class="row"><div class="g">Mock exam<small>${!can?`Save at least ${EXMIN} questions first.`:last?`Last one ${QZ.score(last)} of ${last.items.length}, ${days(last.at)?date(last.at):"today"}`:"Timed. Answers come at the end."}</small></div><div class="end">${can?`<button class="ghost" data-act="newExam" data-k="newExam">Set up<span class="sr"> a mock exam</span></button>`:`<a class="ghost" href="${makeQuiz()}">Make a quiz</a>`}</div></div>`}

/* Plan: whole weeks until the exam. Weak or untested topics come up twice as often; the last week mixes everything. */
function plan(s){const x=sub(s),end=examAt(s),left=days(end),as=attempts(s),acc=Object.fromEntries(byTopic(as).map(r=>[r.topic,r]));
  const ts=x.topics.filter(t=>x.mats.some(m=>m.topics.includes(t))).map(t=>{const r=acc[t],known=r&&r.total>=MIN;return{t,r,w:!known||r.right/r.total<WEAK?2:1,c:0}}).sort((a,b)=>b.w-a.w||(a.r?a.r.right/a.r.total:.5)-(b.r?b.r.right/b.r.total:.5));
  const weeks=[],k=Math.ceil(left/7),sum=ts.reduce((a,t)=>a+t.w,0);
  for(let i=0;i<k;i++){const a=TODAY+i*7*DAY,b=Math.min(a+6*DAY,end-DAY),last=i===k-1&&k>1;let t=null;if(!last&&ts.length){ts.forEach(x=>x.c+=x.w);t=ts.reduce((m,x)=>x.c>m.c?x:m);t.c-=sum}
    const c=cards(e=>e.subject===s).filter(c=>{const d=Math.max(day0(c.r.sch.due),TODAY);return d>=day0(a)&&d<=day0(b)}).length;
    weeks.push({a,b,t,last,c,due:x.mats.filter(m=>m.due&&day0(new Date(m.due))>=day0(a)&&day0(new Date(m.due))<=day0(b))})}
  return{left,weeks,ts,bare:x.topics.filter(t=>!x.mats.some(m=>m.topics.includes(t)))}}

/* Same intervals as web/src/study/scheduler.ts */
function nextSchedule(p,g,at){const x={...p,last:at};let d;
  if(g==="again"){x.state="learning";x.intervalDays=0;x.repetitions=0;x.lapses++;d=6e4}
  else if(g==="hard"){x.ease=Math.max(1.3,x.ease-.15);if(p.state==="review"){x.intervalDays=Math.min(36500,Math.max(1,Math.ceil(p.intervalDays*1.2)));d=x.intervalDays*DAY}else{x.state="learning";x.intervalDays=0;d=6e5}}
  else{const e=g==="easy";x.state="review";x.repetitions++;x.intervalDays=Math.min(36500,p.state==="review"?Math.max(e?4:1,Math.ceil(p.intervalDays*p.ease*(e?1.3:1))):e?4:1);if(e)x.ease=Math.min(3,x.ease+.15);d=x.intervalDays*DAY}
  x.due=at+d;return x}
const gap=(due,at)=>{const m=Math.max(1,Math.round((due-at)/6e4));return m<60?`${m} min`:m<1440?`${Math.round(m/60)} h`:`${Math.round(m/1440)} d`};

/* ---------- Dialogs ---------- */
const dlg=$("#dlg");let confirmFn=null;
function openDlg(html,init){dlg.innerHTML=`<div class="dl">${html}</div>`;if(!dlg.open)dlg.showModal();init?.()}
const acts=(go,label="",off)=>`<div class="acts"><button class="ghost" data-act="close">Cancel</button><button class="btn" data-act="${go}" ${off?"disabled":""}>${label}</button></div>`;
const val=k=>dlg.querySelector(`[name="${k}"]`)?.value.trim()??"";
const err=t=>{const e=dlg.querySelector(".err");e.textContent=t;return false};
const opts=(xs,cur)=>xs.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(cur??"")?"selected":""}>${esc(l)}</option>`).join("");
const subjOpts=cur=>opts([["","No subject"],...ids().map(s=>[s,sub(s).name])],cur);
function openSource(s,q){const m=sub(s).mats.find(m=>m.id===q.mat);if(!m)return;
  const all=(QZ.BANK[s]||[]).filter(x=>x.mat===q.mat).sort((a,b)=>a.place.localeCompare(b.place,"en",{numeric:true})).map(x=>x.passage),ps=[...new Set(all.includes(q.passage)?all:[q.passage,...all])];
  openDlg(`<div style="display:flex;gap:8px;align-items:center">${ic(m.kind)}<h2 id="dt">${esc(m.name)}</h2></div><p class="t3">${KIND[m.kind]} in ${esc(sub(s).name)} · ${esc(q.place)}</p>
  <div class="doc" tabindex="0" role="region" aria-label="Source text">${ps.map(p=>`<p>${p===q.passage?`<mark>${esc(p)}</mark>`:esc(p)}</p>`).join("")}</div>
  <div class="acts"><a class="ghost" href="${space(s,m.item)}">Open in ${esc(sub(s).name)}</a><button class="btn" data-act="close" autofocus>Done</button></div>`)}

/* ---------- Pieces ---------- */
const menuBtn=`<button class="icb menu" data-act="nav" aria-label="Open sidebar" aria-expanded="false">${ic("menu")}</button>`;
const more=(id,label,items)=>`<div class="mw"><button class="icb" data-act="menu" data-v="${id}" data-k="m${id}" aria-label="More for ${esc(label)}" aria-expanded="${U.menu===id}">${ic("more")}</button>${U.menu===id?`<div class="pop">${items.filter(Boolean).map(([l,a,v])=>a==="href"?`<a href="${esc(v)}">${l}</a>`:`<button data-act="${a}" data-v="${esc(v)}">${l}</button>`).join("")}</div>`:""}</div>`;
const sec=(title,end,body)=>`<section class="sec"><div class="sh2"><h2>${title}</h2>${end?`<div class="end">${end}</div>`:""}</div>${body}</section>`;
const tagS=s=>U.sub?"":`${dot(s)} ${esc(sub(s).name)} · `;
function side(){const all=queue(cards(()=>true)),dead=(i,t)=>`<button class="nav" data-act="dead">${ic(i)}${t}</button>`;
  return`<nav class="side" id="side" aria-label="Orbyn Notes">${dead("note","All notes")}${dead("sun","Journal")}<button class="nav on" aria-current="page" data-act="tab" data-v="today">${ic("cards")}Study<span class="n">${all.length?all.length+" due":""}</span></button>${dead("clip","Clips")}<a class="nav" href="${url("subjects-graph.html",{subject:U.sub})}">${ic("graph")}Graph</a>
  <div class="grp">Subjects</div>${ids().map(s=>{const d=all.filter(c=>c.e.subject===s).length;return`<a class="nav" href="${space(s)}">${dot(s)}${esc(sub(s).name)}<span class="n">${d?d+" due":""}</span></a>`}).join("")}
  <div style="margin-top:auto"><button class="nav" data-act="settings">${ic("gear")}Study settings</button></div></nav><div class="scrim" id="scrim" data-act="nav"></div>`}
function head(){const v=U.view,primary=v==="quizzes"||v==="history";
  const act=v==="cards"?`<button class="${queue(scoped()).length?"ghost":"btn"}" data-act="addCard" data-k="addCard">${ic("plus")}Add card</button>${more("cards","cards",[["Make cards from notes","makeCards",""],["New deck","newDeck",""],["Import cards","importCards",""],["Export cards","exportCards",""]])}`:`${v==="quizzes"?`<button class="ghost" data-act="newExam" data-k="newExam">New mock exam</button>`:""}<a class="${primary?"btn":"ghost"}" href="${makeQuiz()}">${ic("plus")}Make a quiz</a>`;
  return`<header class="ph">${menuBtn}<h1 tabindex="-1">Study</h1><label class="switch">${U.sub?dot(U.sub):ic("cards")}<span class="sr">Subject</span><select id="subj" data-k="subj">${opts([["","All subjects"],...ids().map(s=>[s,sub(s).name])],U.sub)}</select></label>
  <div class="acts">${planned}${act}</div></header>
  <nav class="tabs" aria-label="Study">${[["today","Today"],["cards","Cards"],["quizzes","Quizzes"],["history","History"]].map(([k,l])=>`<button data-act="tab" data-v="${k}" data-k="t${k}" ${(v==="plan"?"today":v)===k?'aria-current="page"':""}>${l}</button>`).join("")}</nav>`}
const timer=t=>t.mode==="total"?`${mmss(t.seconds*1000)} timer`:t.mode==="perQuestion"?`${t.seconds} s a question`:"No timer";
const quizRow=(z,full)=>{const a=attempts(z.subject).find(a=>a.quizId===z.id);
  return`<div class="row"><div class="g">${esc(z.title)}<small>${tagS(z.subject)}${isEx(z)?"Mock exam · ":""}${n(z.items.length,"question")} · ${timer(z.settings.timer)}${full?` · ${esc(list([...new Set(z.items.map(q=>q.topic))]))}`:""}</small>${full?`<small>${a?`Last score <a class="lnk" href="${esc(seeA(a))}">${QZ.score(a)} of ${a.items.length}${isRetry(a)?" in a retry":""}, ${days(a.at)?date(a.at):"today"}</a>`:"Not taken yet"}</small>`:""}</div>
  <div class="end"><a class="ghost" href="${test({quiz:z.id})}">Start<span class="sr"> ${esc(z.title)}</span></a>${full?more("q"+z.id,z.title,[!isEx(z)&&["Edit","href",build({quiz:z.id})],["Rename","renameQ",z.id],["Duplicate","dupQ",z.id],a&&["See its results","quizHist",z.id],["Delete","delQ",z.id]]):""}</div></div>`};

/* ---------- Views ---------- */
const V={
today(){const cs=scoped(),due=queue(cs),qs=quizzes(),one=U.sub&&sub(U.sub),mats=(U.sub?[U.sub]:ids()).reduce((a,s)=>a+sub(s).mats.length,0),done=todayLog().filter(l=>{const c=cardBy(l.id);return c&&inSub(c.e)}),doneN=new Set(done.map(l=>l.id)).size;
  let sg=suggest(),hero;
  if(!cs.length&&!qs.length){hero=mats?`<h2>${one?`Nothing to study in ${esc(one.name)} yet`:"Nothing to study yet"}</h2><p>You have ${n(mats,"material")}${one?"":` in ${n(ids().filter(s=>sub(s).mats.length).length,"subject")}`}. Make a quiz or some cards from ${mats===1?"it":"them"}. You check every question before it is saved.</p><div class="go"><a class="btn lg" href="${makeQuiz()}">Make a quiz</a><button class="ghost lg" data-act="makeCards">Make cards</button><button class="ghost lg" data-act="importCards">Import cards</button></div>`
    :`<h2>No material in ${one?esc(one.name):"your subjects"} yet</h2><p>Add a note, PDF or link first. Then you can make cards and quizzes from it.</p><div class="go"><a class="btn lg" href="${space(U.sub||ids()[0])}">Add material</a><button class="ghost lg" data-act="importCards">Import cards</button></div>`}
  else if(due.length){const by=ids().map(s=>[s,due.filter(c=>c.e.subject===s).length]).filter(x=>x[1]),rest=due.length-by.reduce((a,x)=>a+x[1],0),canQ=due.filter(c=>c.e.qid).length,tops=[...new Set(due.map(c=>c.e.topic).filter(Boolean))];
    hero=`<h2>${n(due.length,"card")} ${doneN?"left today":"due today"}</h2><p>${[doneN?`${doneN} reviewed.`:"",U.sub?tops.length>1?tops.map(t=>`${esc(t)} ${due.filter(c=>c.e.topic===t).length}`).join(" · "):"":[...by.map(([s,k])=>`${esc(sub(s).name)} ${k}`),...(rest?[`No subject ${rest}`]:[])].join(" · ")].filter(Boolean).join(" ")}</p><div class="go"><button class="btn lg" data-act="review" data-k="go">Study ${n(due.length,"card")}</button>${U.sub&&canQ?`<a class="ghost lg" href="${build({subject:U.sub,cards:"due"})}">Quiz me on these</a>`:""}</div>`}
  else{const nx=nextText(cs);hero=`<h2>${cs.length?doneN?"Cards done for today":"No cards due today":"No cards yet"}</h2><p>${[doneN?`${doneN} reviewed.`:"",nx?nx+".":""].filter(Boolean).join(" ")||"Your quizzes are ready when you are."}</p>${sg?`<p style="margin-top:8px"><b>${esc(sg.title)}</b><br><span class="t3">${esc(sg.why)}</span></p>`:""}<div class="go">${sg?`<a class="btn lg" href="${esc(sg.href)}">${sg.label}</a>`:`<a class="btn lg" href="${makeQuiz()}">Make a quiz</a>`}${cs.length?`<button class="ghost lg" data-act="review" data-v="more">Study more cards</button>`:`<button class="ghost lg" data-act="makeCards">Make cards</button>`}</div>`;sg=null}
  const kp=keeps()[0],w=warmPick(),rows=[];
  if(sg)rows.push(`<div class="row"><div class="g">${esc(sg.title)}<small>${tagS(sg.s)}${esc(sg.why)}</small></div><div class="end"><a class="ghost" href="${esc(sg.href)}">${sg.label}</a></div></div>`);
  if(kp)rows.push(`<div class="row"><div class="g">You keep missing this: ${esc(kp.q.q)}<small>${tagS(kp.s)}Missed ${kp.wrong} of ${n(kp.asked,"time")}, last on ${date(kp.a.at)}. Read the passage before trying again.</small></div><div class="end"><button class="ghost" data-act="srcQ" data-v="${kp.s}|${kp.q.qid}">Read it</button></div></div>`);
  if(w)rows.push(`<div class="row"><div class="g">Mixed warm-up<small>${tagS(w.s)}${n(w.items.length,"question")} across ${esc(list(w.topics))}, from questions you already have.</small></div><div class="end"><button class="ghost" data-act="warm" data-v="${w.s}">Start</button></div></div>`);
  const plain=qs.filter(z=>!isEx(z)),fresh=plain.filter(z=>!Z.attempts.some(a=>a.quizId===z.id)),paused=unfinished();
  const show=[...fresh,...plain.filter(z=>!fresh.includes(z)).reverse()].slice(0,3),ex=(U.sub?[U.sub]:ids()).filter(examAt);
  return`<div class="body"><div class="ov"><div class="col">
  <section class="hero" aria-label="Today">${hero}</section>
  ${paused.length?sec("Unfinished","",paused.join("")):""}
  ${rows.length?sec("Suggested","",rows.join("")):""}</div>
  <div class="col">${sec("Exams","",(ex.length?ex.map(s=>`<div class="row"><div class="g">${U.sub?"":esc(sub(s).name)+" · "}${sub(s).exam}<small>In ${n(days(examAt(s)),"day")}</small></div><div class="end"><button class="ghost" data-act="plan" data-v="${s}">Plan<span class="sr"> for ${esc(sub(s).name)}</span></button></div></div>`).join(""):`<p class="empty">No exam date.${U.sub?` <a class="lnk" href="${space(U.sub)}">Set one in ${esc(one.name)}</a>`:""}</p>`)+examRow())}
  ${plain.length?sec("Saved quizzes",qs.length>show.length?`<button class="lnk" data-act="tab" data-v="quizzes">All ${qs.length}</button>`:"",show.map(z=>quizRow(z)).join("")):""}</div></div></div>`},

cards(){const s=U.sub,c=U.c;if(!s&&!c.deck)return V.sets();
  const deck=S.decks.find(d=>d.id===c.deck),base=deck?cards(e=>e.deck===deck.id):scoped(),due=queue(base),lo=s&&!deck?loose(s):[],canDue=due.filter(x=>x.e.qid).length,canAll=base.filter(x=>x.e.qid).length;
  const F={all:["All",()=>true],due:["Due",x=>due.some(d=>d.id===x.id)],new:["New",x=>x.r.sch.state==="new"],quiz:["From quizzes",x=>!!x.e.from]};
  const topics=[...new Set(base.map(x=>x.e.topic).filter(Boolean))],decks=s?S.decks.filter(d=>d.subject===s):[];
  const inW=x=>!c.where||(c.where[0]==="t"?x.e.topic===c.where.slice(1):x.e.deck===c.where.slice(1)),shown=base.filter(x=>F[c.f][1](x)&&inW(x)).sort((a,b)=>a.r.sch.due-b.r.sch.due);
  const row=x=>{const e=x.e,m=e.mat&&sub(e.subject)?.mats.find(m=>m.id===e.mat),a=e.from&&Z.attempts.find(a=>a.id===e.from),d=S.decks.find(d=>d.id===e.deck);
    return`<div class="row"><div class="g">${esc(face(x)[0])}<small>${[TYPE[e.type],e.topic&&esc(e.topic),d&&!deck&&esc(d.title),m?esc(m.name):"Added by hand"].filter(Boolean).join(" · ")}</small>${e.from?`<small>${a?`<a class="st info" href="${esc(seeA(a))}">Missed in ${esc(a.title)}, ${date(a.at)}</a>`:`<span class="st info">From a quiz</span>`}</small>`:""}</div><span class="${x.r.sch.due<=now()?"":"t3"} num" style="white-space:nowrap">${x.r.sch.state==="new"&&x.r.sch.due<=now()?"New":near(x.r.sch.due)}</span>
    <div class="end">${more("c"+x.id,face(x)[0],[["Edit card","editCard",e.id],m&&["Open source","srcCard",e.id],["Delete card","delCard",e.id]])}</div></div>`};
  const step=(h,b,a)=>`<li class="step"><h3>${h}</h3><b>${b}</b>${a}</li>`;
  return`<div class="body">${deck?`<div class="filters"><button class="icb" data-act="deckBack" aria-label="All cards">${ic("left")}</button><h2 style="font-size:16px;font-weight:500">${esc(deck.title)}</h2><span class="t3">${n(base.length,"card")} · ${deck.subject&&sub(deck.subject)?esc(sub(deck.subject).name):"No subject"}</span><button class="ghost" data-act="deckSubject" data-v="${deck.id}">${deck.subject?"Change subject":"Choose subject"}</button>${base.length?`<button class="${due.length?"btn":"ghost"}" data-act="reviewDeck" data-v="${deck.id}">${due.length?`Study ${due.length}`:"Study more"}</button>`:""}</div>`
  :`<ol class="loop" aria-label="How cards and quizzes work together">
   ${step("1. Cards from notes",n(canAll,"card"),`<button class="ghost" data-act="makeCards">Make cards</button>`)}
   ${step("2. Review",due.length?`${due.length} due`:"Nothing due",due.length?`<button class="btn" data-act="review">Study ${due.length}</button>`:base.length?`<button class="ghost" data-act="review" data-v="more">Study more</button>`:"")}
   ${step("3. Quiz",canDue?`${n(canDue,"due card")}`:n(canAll,"card"),canAll?`<a class="ghost" href="${build({subject:s,cards:canDue?"due":"all"})}">Quiz me on these</a>${canDue&&canAll>canDue?`<a class="lnk" href="${build({subject:s,cards:"all"})}">Use all ${canAll}</a>`:""}`:"")+(base.length>canAll?`<span class="cap" style="margin-top:6px">${n(base.length-canAll,"card")} added by hand can’t be in a quiz yet</span>`:"")}
   ${step("4. Misses come back",lo.length?`${n(lo.length,"miss")} without a card`:"All misses have cards",lo.length?`<button class="ghost" data-act="addMisses">Look at ${lo.length===1?"it":"them"}</button>`:"")}</ol>
  <p class="cap" style="margin-top:-16px"><span class="st">Proposal</span> ${S.set.bring?"Miss a quiz question that has a card, and the card is due today.":"A quiz never moves a card you already have."} Right answers move nothing, and only your own grades change the spacing. <button class="lnk" data-act="settings">Change</button></p>`}
  <section><div class="filters" style="padding-bottom:10px"><div class="filters" role="group" aria-label="Filter cards">${Object.entries(F).filter(([k])=>k!=="quiz"||!deck).map(([k,[l,f]])=>`<button class="chip" data-act="cf" data-v="${k}" data-k="cf${k}" aria-pressed="${c.f===k}">${l} ${base.filter(f).length}</button>`).join("")}</div>${!deck&&topics.length+decks.length>1?`<select class="sel" id="where" data-k="where" aria-label="Topic or deck"><option value="">All topics and decks</option>${topics.length?`<optgroup label="Topics">${opts(topics.map(t=>["t"+t,t]),c.where)}</optgroup>`:""}${decks.length?`<optgroup label="Decks">${opts(decks.map(d=>["d"+d.id,d.title]),c.where)}</optgroup>`:""}</select>`:""}</div>
  ${shown.length?shown.map(row).join(""):`<p class="empty">${base.length?"No cards match.":"No cards yet. Make some from your notes, or add one by hand."}</p>`}</section>${forecast(base)}</div>`},

sets(){const line=(name,cs,end,open,pre="")=>{const d=queue(cs);return`<div class="row"><div class="g">${pre}<button class="t" data-act="${open[0]}" data-v="${open[1]}">${esc(name)}</button><small>${n(cs.length,"card")}${cs.length?` · ${d.length?`${d.length} due`:nextText(cs)}`:""}</small></div><div class="end">${end(d)}</div></div>`};
  const free=S.decks.filter(d=>!d.subject||!sub(d.subject)),mine=S.decks.filter(d=>d.subject&&sub(d.subject));
  const deckRow=d=>line(d.title,cards(e=>e.deck===d.id),q=>`${d.subject&&sub(d.subject)?`<span class="t3">${esc(sub(d.subject).name)}</span>`:`<button class="ghost" data-act="deckSubject" data-v="${d.id}">Choose subject</button>`}${more("d"+d.id,d.title,[["Study","reviewDeck",d.id],d.subject&&["Change subject","deckSubject",d.id],["Rename","renameDeck",d.id],["Export","exportCards",d.id]])}`,["openDeck",d.id]);
  const hand=cards(e=>!e.subject&&!e.deck);
  return`<div class="body">${sec("By subject","",ids().map(s=>line(sub(s).name,cards(e=>e.subject===s),q=>q.length?`<button class="ghost" data-act="reviewSub" data-v="${s}">Study ${q.length}</button>`:cards(e=>e.subject===s).length?"":sub(s).mats.length?`<button class="ghost" data-act="makeCards" data-v="${s}">Make cards</button>`:"",["openSub",s],dot(s)+"&nbsp; ")).join(""))}
  ${free.length?sec("Decks without a subject","",`<p class="t3" style="padding-bottom:10px">These come from before subjects. They work as they did. Choose a subject to keep one with its notes and quizzes.</p>${free.map(deckRow).join("")}`):""}
  ${mine.length?sec("Decks in subjects","",mine.map(deckRow).join("")):""}
  ${hand.length?`<p class="cap">${n(hand.length,"card")} with no subject and no deck. Edit a card to give it a home.</p>`:""}${forecast(scoped())}</div>`},

quizzes(){const f=U.q,all=quizzes(),topics=[...new Set(all.flatMap(z=>z.items.map(q=>q.topic)))],t=f.text.toLowerCase(),show=all.filter(z=>(!f.topic||z.items.some(q=>q.topic===f.topic))&&(!t||[z.title,sub(z.subject).name,...z.items.map(q=>q.topic)].join(" ").toLowerCase().includes(t))).reverse();
  return`<div class="body"><section>${all.length?`<div class="filters" style="padding-bottom:10px"><input class="find" id="find" data-k="find" type="search" placeholder="Search saved quizzes" aria-label="Search saved quizzes" value="${esc(f.text)}"><select class="sel" id="qtopic" data-k="qtopic" aria-label="Topic">${opts([["","All topics"],...topics.map(x=>[x,x])],f.topic)}</select><span class="t3" role="status">${n(show.length,"quiz")}</span></div>`:""}
  ${show.length?show.map(z=>quizRow(z,1)).join(""):all.length?`<p class="empty">No quizzes match. <button class="lnk" data-act="qclear">Clear filters</button></p>`:`<p class="empty">No saved quizzes${U.sub?` in ${esc(sub(U.sub).name)}`:""} yet. ${U.sub&&!sub(U.sub).mats.length?`<a class="lnk" href="${space(U.sub)}">Add material first</a>`:`<a class="lnk" href="${makeQuiz()}">Make a quiz</a>`}</p>`}</section></div>`},

history(){const f=U.h,all=attempts(),topics=[...new Set(all.flatMap(a=>a.items.map(q=>q.topic)))],from=f.range==="7"||f.range==="30"?TODAY-(f.range-1)*DAY:f.range==="pick"&&f.from?day0(f.from+"T00:00"):0,to=f.range==="pick"&&f.to?day0(f.to+"T00:00"):9e15;
  const inR=all.filter(a=>day0(a.at)>=from&&day0(a.at)<=to&&(!f.quiz||a.quizId===f.quiz)&&(!f.kind||isEx(a)===(f.kind==="exam"))).map(a=>{if(!f.topic)return a;const ix=a.items.map((q,i)=>i).filter(i=>a.items[i].topic===f.topic);return ix.length?{...a,full:a,items:ix.map(i=>a.items[i]),answers:ix.map(i=>a.answers[i])}:null}).filter(Boolean);
  const qn=f.quiz&&(Z.quizzes.find(z=>z.id===f.quiz)?.title||all.find(a=>a.quizId===f.quiz)?.title),wk=weakest(inR),tops=byTopic(inR),few=tops.filter(r=>r.total<MIN);
  const week=S.log.filter(l=>l.at>=TODAY-((new Date(TODAY).getDay()+6)%7)*DAY).filter(l=>{const c=cardBy(l.id);return c&&inSub(c.e)}),good=week.filter(l=>l.grade==="good"||l.grade==="easy").length;
  if(!all.length)return`<div class="body"><p class="empty">No results${U.sub?` in ${esc(sub(U.sub).name)}`:""} yet. Every quiz and mock exam you finish is kept here.</p></div>`;
  const chartS=ids().map(s=>[s,inR.filter(a=>a.subject===s&&!isRetry(a.full||a)).reverse()]).filter(x=>x[1].length),big=chartS.filter(x=>x[1].length>=ENOUGH),small=chartS.filter(x=>x[1].length<ENOUGH);
  return`<div class="body"><div class="filters"><select class="sel" id="htopic" data-k="htopic" aria-label="Topic">${opts([["","All topics"],...topics.map(x=>[x,x])],f.topic)}</select><select class="sel" id="hkind" data-k="hkind" aria-label="Type">${opts([["","Quizzes and exams"],["quiz","Quizzes"],["exam","Mock exams"]],f.kind)}</select><select class="sel" id="hrange" data-k="hrange" aria-label="Dates">${opts([["all","All dates"],["7","Last 7 days"],["30","Last 30 days"],["pick","Choose dates"]],f.range)}</select>
  ${f.range==="pick"?`<label class="filters t3">From <input class="in" type="date" id="hfrom" data-k="hfrom" value="${f.from}" max="${QZ.TODAY}"></label><label class="filters t3">To <input class="in" type="date" id="hto" data-k="hto" value="${f.to}" max="${QZ.TODAY}"></label>`:""}${qn?`<button class="ghost" data-act="hquiz">${esc(qn)} ${ic("x")}<span class="sr">Remove this filter</span></button>`:""}</div>
  ${!inR.length?`<p class="empty">No results match. <button class="lnk" data-act="hclear">Clear filters</button></p>`:`<div class="ov"><div class="col">
  ${sec("Results",`<span class="t3">${n(inR.length,"attempt")}</span>`,inR.map(a=>{const r=QZ.score(a),un=a.answers.filter(x=>x==null).length,z=a.full||a;return`<div class="row"><div class="g"><a class="t" href="${esc(seeA(a))}">${esc(a.title)}</a><small>${tagS(a.subject)}${date(a.at)}, ${time(a.at)}${isRetry(z)?" · Retry":""}${z.timeUp?" · Time ran out":z.usedMs?` · ${mmss(z.usedMs)} used`:""}${un?` · ${un} not answered`:""}</small></div><span class="num" style="white-space:nowrap">${r} of ${a.items.length} <span class="t3">${pct(r,a.items.length)}%</span></span><div class="end"><a class="ghost" href="${esc(seeA(a))}">Review<span class="sr"> ${esc(a.title)}, ${date(a.at)}</span></a></div></div>`}).join("")+(f.topic?`<p class="cap" style="padding-top:8px">Scores count only the ${esc(f.topic)} questions.</p>`:""))}
  ${big.length||small.length?sec("Score over time","",big.map(([s,as])=>chart(s,as)).join("")+(small.length?`<p class="${big.length?"cap":"empty"}">${small.map(([s,as])=>`${esc(sub(s).name)} has ${n(as.length,"full attempt")}`).join(". ")}. A chart appears after ${ENOUGH}.</p>`:"")):""}</div>
  <div class="col">${sec("Topics to work on",`<span class="cap">Under ${WEAK*100}% right</span>`,wk.length?wk.map(r=>`<div class="row" style="align-items:flex-start"><div class="g">${U.sub?"":dot(r.s)+" "}${esc(r.topic)}<small class="num">${r.right} of ${r.total} right (${pct(r.right,r.total)}%), from ${n(r.quizzes.size,"attempt")}</small><span class="bar"><i style="width:${pct(r.right,r.total)}%"></i></span>
    <details class="more"><summary>See the ${n(r.miss.length,"miss")}</summary><ul>${r.miss.map(m=>`<li style="padding:5px 0"><a class="lnk" href="${esc(seeA(m.a))}">${esc(m.q.q)}</a><small>${m.g==null?"Not answered":`You chose ${esc(m.q.opts[m.g])}`}, ${date(m.a.at)}</small></li>`).join("")}</ul></details></div><div class="end"><a class="ghost" href="${build({subject:r.s,topic:slug(r.topic)})}">Make a quiz<span class="sr"> on ${esc(r.topic)}</span></a></div></div>`).join(""):`<p class="empty">No topic is under ${WEAK*100}% here.</p>`)}
  ${few.length?`<p class="cap" style="margin-top:-18px">Too few answers to judge: ${esc(list(few.map(r=>r.topic)))}.</p>`:""}
  ${sec("Flashcards this week","",`<p class="empty">${week.length?`${n(week.length,"review")}. ${good} graded Good or Easy (${pct(good,week.length)}%).`:"No card reviews yet."}</p>`)}</div></div>`}</div>`},

plan(){const s=U.sub;if(!s||!examAt(s))return V.today();const x=sub(s),p=plan(s),pace=S.pace[s]||2,rate=t=>t.r&&t.r.total>=MIN?`${pct(t.r.right,t.r.total)}% right so far`:"too few answers yet";
  return`<div class="body"><div class="filters"><button class="icb" data-act="tab" data-v="today" aria-label="Back to Today">${ic("left")}</button><h2 style="font-size:16px;font-weight:500">Plan for ${esc(x.name)}</h2><span class="t3">Exam ${x.exam}, in ${n(p.left,"day")}</span></div>
  <p class="t2" style="max-width:640px">Topics you miss more come up more often. The last week mixes everything. The plan follows your results, and nothing is marked late.</p>
  <fieldset><legend>Quizzes a week</legend><div class="opts">${[1,2,3,4].map(k=>`<label class="opt"><input type="radio" name="pace" data-k="pace${k}" value="${k}" ${k===pace?"checked":""}><span>${k}</span></label>`).join("")}</div></fieldset>
  <section style="max-width:760px">${p.weeks.map((w,i)=>`<div class="row wk"><span class="when num">${date(w.a).replace(/ \d{4}/,"")} to ${date(w.b).replace(/ \d{4}/,"")}</span><div class="g">${w.last?"Mixed practice":esc(w.t.t)}<small>${[`${n(pace,"quiz")}`,w.t&&i<p.ts.length&&rate(w.t),w.c&&`${n(w.c,"card")} due`,...w.due.map(m=>`${esc(m.name)} due ${date(new Date(m.due))}`)].filter(Boolean).join(" · ")}</small></div>${i?"":`<div class="end"><a class="btn" href="${build({subject:s,topic:w.last?"":slug(w.t.t)})}">Make a quiz</a></div>`}</div>`).join("")}</section>
  ${p.bare.length?`<p class="cap">${esc(list(p.bare))} ${p.bare.length>1?"have":"has"} no material, so it isn’t in the plan. <a class="lnk" href="${space(s)}">Add some</a></p>`:""}</div>`},

review(){const r=U.r,total=r.ids.length,k=r.hist.length;
  if(r.pos>=total||r.ended){const all=r.pos>=total,cs=r.ids.map(cardBy).filter(Boolean),left=queue(cards(e=>inSub(e))).length,subs=new Set(cs.map(c=>c.e.subject)),s=subs.size===1&&[...subs][0],nx=nextOf(cards(e=>inSub(e))),canQ=s&&queueable(cs),g=G.map(x=>[x,r.hist.filter(h=>h.grade===x).length]).filter(x=>x[1]);
    return`<div class="sb"><div class="done"><h1 tabindex="-1">${all?left?"Session complete":"Done for today":"Session ended"}</h1><p>${all?`${n(k,"card")} reviewed`:`${k} of ${total} reviewed. Your grades are saved.`}</p><p class="t3">${g.map(([x,c])=>`${cap(x)} ${c}`).join(" · ")}</p>
    <p class="t3">${all?nx?`Next review ${days(nx.at)<=0?`in ${gap(nx.at,now())}`:near(nx.at).replace("Tomorrow","tomorrow")}, ${n(nx.k,"card")}`:"":`The ${n(total-r.pos,"card")} you didn’t reach ${total-r.pos===1?"is":"are"} still there.`}</p>
    <div style="margin-top:6px"><button class="${all?"btn":"ghost"}" data-act="doneReview">Done</button>${all?canQ?`<a class="ghost" href="${build({subject:s,cards:"all"})}">Quiz me on my ${esc(sub(s).name)} cards</a>`:"":`<button class="btn" data-act="goOn">Study the last ${total-r.pos}</button>`}${all?`<button class="ghost" data-act="review" data-v="more">Study more</button>`:""}</div></div></div>`}
  const c=cardBy(r.ids[r.pos]);if(!c){r.pos++;return V.review()}
  const[f,b]=face(c),at=now(),e=c.e,d=S.decks.find(d=>d.id===e.deck),a=e.from&&Z.attempts.find(a=>a.id===e.from);
  return`<header class="sh"><span>${esc(r.title)}</span><span class="bar" role="progressbar" aria-label="Review progress" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${r.pos}"><i style="width:${100*r.pos/total}%"></i></span><span class="num">${r.pos+1} of ${total}</span>${planned}<button class="icb" data-act="endReview" aria-label="End session">${ic("x")}</button></header>
  <div class="sb"><article class="flash ${r.shown?"back":""}"><span class="cap">${[e.subject&&sub(e.subject)&&esc(sub(e.subject).name),e.topic?esc(e.topic):d&&esc(d.title)].filter(Boolean).join(" · ")}${a?` · Missed in ${esc(a.title)}`:""}</span><h1 class="fq" tabindex="-1">${esc(f)}</h1>
  ${r.shown?`<div class="fa">${esc(b)}</div>${e.mat?`<button class="lnk" data-act="srcCard" data-v="${esc(e.id)}">Open source</button>`:""}<div class="grades">${G.map((g,i)=>`<button data-act="grade" data-v="${g}">${cap(g)}${S.set.showNext?`<small>${gap(nextSchedule(c.r.sch,g,at).due,at)}</small>`:""}<kbd>${i+1}</kbd></button>`).join("")}</div><p class="cap keys">Press 1, 2, 3 or 4.${S.set.showNext?" The time under each button is until the next review.":""}</p>`
  :`<button class="btn lg" data-act="reveal">Show answer</button><span class="cap keys">Space</span>`}</article></div>`}
};
const queueable=cs=>cs.some(c=>c.e.qid);
/* Tests left open in quiz-test.html, read from its own storage key */
function unfinished(){if(U.world==="first")return[];const o=store.json("orbyn-mock-quiz-test-1")||{};return Object.entries(o.lives||o).map(([id,x])=>{const z=Z.quizzes.find(z=>z.id===id);if(!z||!inSub(z)||!Array.isArray(x?.answers))return"";const k=x.answers.filter(a=>a!=null).length;
  return`<div class="row"><div class="g">${esc(z.title)}<small>${tagS(z.subject)}Paused, ${k} of ${x.answers.length} answered</small></div><div class="end"><a class="ghost" href="${test({quiz:id})}">Continue<span class="sr"> ${esc(z.title)}</span></a></div></div>`}).filter(Boolean)}
function forecast(cs){if(!cs.length)return"";const b=Array(7).fill(0);for(const c of cs){const k=Math.max(0,days(c.r.sch.due));if(k<7)b[k]++}const m=Math.max(...b,1),d=i=>i?new Date(TODAY+i*DAY).toLocaleDateString("en-GB",{weekday:"short"}):"Today";
  return sec("Next 7 days","",`<ul class="fc">${b.map((k,i)=>`<li aria-label="${d(i)}: ${n(k,"card")}"><span class="col1" aria-hidden="true">${k||""}${k?`<i style="height:${Math.max(4,44*k/m)}px"></i>`:""}</span><span aria-hidden="true">${d(i)}</span></li>`).join("")}</ul>`)}
/* One subject per chart, one point per full attempt. The results list beside it is the table view. */
function chart(s,all){const as=all.slice(-10),k=as.length,p=as.map(a=>pct(QZ.score(a),a.items.length)),x=i=>k<2?50:100*i/(k-1),mix=new Set(as.map(a=>a.quizId)).size>1;
  return`<figure style="margin:0"><figcaption class="t2">${dot(s)} ${esc(sub(s).name)}${U.h.topic?`, ${esc(U.h.topic)}`:""}: share right in ${k<all.length?`the last ${k}`:`${k}`} full attempts</figcaption>
  <div class="plot">${[0,50,100].map(v=>`<div class="gl" style="bottom:${v}%"><span>${v}%</span></div>`).join("")}<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${p.map((v,i)=>`${x(i)},${100-v}`).join(" ")}"/></svg>
  ${as.map((a,i)=>`<a class="pt ${i?i===k-1?"r":"":"l"}" style="left:${x(i)}%;top:${100-p[i]}%" href="${esc(seeA(a))}" aria-label="${esc(a.title)}, ${date(a.at)}: ${p[i]}%">${i===k-1?`<span class="v">${p[i]}%</span>`:""}<span class="tip">${esc(a.title)} <b>${p[i]}%</b><small>${QZ.score(a)} of ${a.items.length}, ${date(a.at)}</small></span></a>`).join("")}
  ${as.map((a,i)=>k<=5||!i||i===k-1?`<span class="cap" aria-hidden="true" style="position:absolute;top:100%;margin-top:10px;left:${x(i)}%;transform:translateX(${i?i===k-1?"-80%":"-50%":"-20%"});white-space:nowrap">${date(a.at)}</span>`:"").join("")}</div>
  ${mix?`<p class="cap" style="padding:8px 0 4px">These are different quizzes, so a lower score can mean harder questions.</p>`:""}</figure>`}

/* ---------- Drawing and moving around ---------- */
function render(focus){const k=document.activeElement?.dataset?.k,at=document.activeElement?.selectionStart,sc=$(".sheet")?.scrollTop||0,f=U.view==="review",open=$("#side")?.classList.contains("open");
  $("#app").className="app"+(f?" focus":"");$("#app").innerHTML=(f?"":side())+`<main class="sheet">${f?V.review():`<div class="page">${head()}${V[U.view]()}</div>`}</main>`;
  document.title=`${U.sub?sub(U.sub).name+" · ":""}Study · Orbyn Notes (Planned mock)`;$("#world").value=U.world;
  if(focus)$("h1").focus({preventScroll:true});else{$(".sheet").scrollTop=sc;const el=k&&document.querySelector(`[data-k="${CSS.escape(k)}"]`);if(el){el.focus({preventScroll:true});if(el.id==="find")try{el.setSelectionRange(at,at)}catch{}}}
  save()}
const VIEWS=["today","cards","quizzes","history","plan"];
const here=()=>{const v=U.view==="review"?U.back:U.view;return"study.html"+(U.sub||v!=="today"?"?"+new URLSearchParams([...(U.sub?[["subject",U.sub]]:[]),...(v!=="today"?[["view",v]]:[])]):"")};
function go(x,push=true){Object.assign(U,x,{menu:null});if(dlg.open)dlg.close();try{history[push?"pushState":"replaceState"](null,"",here())}catch{}render(true);const sh=$(".sheet");if(sh)sh.scrollTop=0}
const freshF=()=>({c:{f:"all",where:"",deck:null},q:{text:"",topic:""},h:{topic:"",kind:"",range:"all",from:"",to:QZ.TODAY,quiz:""}});
function startReview(ids,title){toast("");if(!ids.length)return toast("No cards to study here.");U.back=U.view==="review"?U.back:U.view;U.view="review";U.r={ids,pos:0,shown:false,ended:false,hist:[],title};U.menu=null;render(true)}
const title=()=>U.sub?sub(U.sub).name:"All subjects";

/* ---------- Card editor, import, export ---------- */
let ED=null;
function cardForm(){const e=ED,s=e.subject,ts=s&&sub(s)?sub(s).topics:[],ds=S.decks.filter(d=>(d.subject||"")===(s||""));
  openDlg(`<h2 id="dt">${e.old?"Edit card":"Add card"}</h2><div class="opts" role="group" aria-label="Card type">${Object.entries(TYPE).map(([k,l])=>`<label class="opt"><input type="radio" name="etype" value="${k}" ${e.type===k?"checked":""}><span>${l}</span></label>`).join("")}</div>
  ${e.type==="cloze"?`<label class="f">Text<textarea name="text" rows="3">${esc(e.text)}</textarea></label><div class="foot"><button class="ghost" data-act="blank">Make a blank</button><span class="cap" id="bn">${n(blanks(e.text).length,"blank")}. Select the words first. Each blank is its own card.</span></div>`
  :`<label class="f">Front<textarea name="front" rows="2">${esc(e.front)}</textarea></label><label class="f">Back<textarea name="back" rows="2">${esc(e.back)}</textarea></label>${e.type==="reversed"?`<p class="cap">Reviewed in both directions, as two cards with their own dates.</p>`:""}`}
  <div class="duo"><label class="f">Subject<select name="esub">${subjOpts(s)}</select></label><label class="f">Topic<select name="topic" ${ts.length?"":"disabled"}>${opts([["","No topic"],...ts.map(t=>[t,t])],e.topic)}</select></label><label class="f">Deck<select name="deck">${opts([["","No deck"],...ds.map(d=>[d.id,d.title])],e.deck)}</select></label><label class="f">Tags<input name="tags" value="${esc(e.tags.join(", "))}" placeholder="Separate with commas"></label></div>
  <p class="err" role="alert"></p>${acts("saveCard",e.old?"Save card":"Add card")}`)}
function readForm(){for(const k of["text","front","back"])if(dlg.querySelector(`[name=${k}]`))ED[k]=dlg.querySelector(`[name=${k}]`).value;ED.topic=val("topic")||null;ED.deck=val("deck")||null;ED.tags=[...new Set(val("tags").split(",").map(t=>t.trim()).filter(Boolean))]}
/* Same file rules as web/src/study/csv.ts: Front, Back and optional Tags headers; all rows or none */
function parseCsv(src){const rows=[];let row=[],f="",q=false;src=src.replace(/^\uFEFF/,"");const end=()=>{row.push(f);f="";if(row.some(v=>v.trim()))rows.push(row);row=[]};
  for(let i=0;i<src.length;i++){const c=src[i];if(q){if(c==='"'){if(src[i+1]==='"'){f+='"';i++}else q=false}else f+=c}else if(c==='"'&&!f)q=true;else if(c===","){row.push(f);f=""}else if(c==="\n"||c==="\r"){if(c==="\r"&&src[i+1]==="\n")i++;end()}else f+=c}
  if(q)throw Error("A quoted field is not closed.");if(f||row.length)end();const h=rows.shift()?.map(x=>x.trim().toLowerCase());
  if(!h||h[0]!=="front"||h[1]!=="back"||h.length>3||(h[2]&&h[2]!=="tags"))throw Error("Start the file with Front,Back or Front,Back,Tags.");if(!rows.length)throw Error("This file has no cards to import.");
  return rows.map((r,i)=>{if(r.length!==h.length||!r[0].trim()||!r[1].trim())throw Error(`Row ${i+2} needs a front and a back.`);let tags=[];if(r[2]?.trim()){try{tags=JSON.parse(r[2])}catch{}if(!Array.isArray(tags)||!tags.length)throw Error(`Row ${i+2}: Tags must be a list, such as ["biology"].`)}return{front:r[0],back:r[1],tags:tags.map(String)}})}
let IMP=null;const SAMPLE_CSV='Front,Back,Tags\r\n"What is the powerhouse of the cell?","Mitochondrion","[""cells""]"\r\n"What does DNA stand for?","Deoxyribonucleic acid","[""genetics""]"\r\n"Unit of heredity","Gene","[""genetics""]"\r\n';
function showImport(name,text){const e=dlg.querySelector(".err");IMP=null;try{IMP={rows:parseCsv(text)};e.textContent=""}catch(x){e.textContent=x.message+" Nothing was imported."}
  dlg.querySelector("#prev").innerHTML=IMP?`<p><b style="font-weight:500">${esc(name)}</b> · ${n(IMP.rows.length,"card")}</p><p class="t3">First card: ${esc(IMP.rows[0].front)} → ${esc(IMP.rows[0].back)}</p>`:"";const b=dlg.querySelector('[data-act="saveImport"]');b.disabled=!IMP;b.textContent=IMP?`Import ${n(IMP.rows.length,"card")}`:"Import cards"}
let MK=null;
const drafts=()=>(QZ.BANK[MK.s]||[]).filter(q=>MK.mats.includes(q.mat)&&!hasCard(MK.s,q.qid)&&q.level<3);
function makeForm(){const x=sub(MK.s);openDlg(`<h2 id="dt">Make cards from notes</h2><label class="f">Subject<select name="msub">${opts(ids().filter(s=>sub(s).mats.length).map(s=>[s,sub(s).name]),MK.s)}</select></label>
  <fieldset><legend>What should be read?</legend>${x.mats.map(m=>`<label class="pick"><input type="checkbox" name="mmat" value="${m.id}" ${MK.mats.includes(m.id)?"checked":""}>${ic(m.kind)}<span class="g">${esc(m.name)}<small>${KIND[m.kind]} · ${esc(m.topics.join(", "))}</small></span></label>`).join("")}</fieldset>
  <fieldset><legend>Where?</legend><label class="choice" style="margin-top:0"><input type="radio" name="where" value="device" ${MK.where==="device"?"checked":""}><span>On this device<small>The text stays here.</small></span></label><label class="choice"><input type="radio" name="where" value="agent" ${MK.where==="agent"?"checked":""}><span>Your own agent<small>The text is sent to your agent’s provider, who can read it. Orbyn can’t.</small></span></label></fieldset>
  <p class="cap">Nothing else is read. You check every draft before it is added.</p><p class="err" role="alert"></p>${acts("draftCards","Allow and make drafts",!MK.where||!MK.mats.length)}`)}

/* ---------- Actions ---------- */
const A={
  dead:()=>toast("Not part of this mock."),close:()=>dlg.close(),undo(){const f=undoFn;undoFn=null;toast("");f?.()},
  nav(){const o=$("#side").classList.toggle("open");$("#scrim").classList.toggle("open",o);$(".icb.menu").setAttribute("aria-expanded",o);(o?$("#side button"):$(".icb.menu")).focus()},
  menu(v){U.menu=U.menu===v?null:v;render();if(U.menu)$(".pop>*").focus({preventScroll:true})},
  tab(v){go({view:v,c:{...U.c,deck:null}})},
  openSub:v=>go({sub:v,view:"cards",...freshF()}),openDeck:v=>go({view:"cards",c:{f:"all",where:"",deck:v}}),deckBack:()=>go({c:{f:"all",where:"",deck:null}}),
  plan:v=>go({sub:v,view:"plan"}),cf(v){U.c.f=v;render()},qclear(){U.q={text:"",topic:""};render(true)},hclear(){U.h=freshF().h;render(true)},hquiz(){U.h.quiz="";render(true)},
  quizHist:v=>go({view:"history",h:{...freshF().h,quiz:v}}),
  /* review */
  review(v){const cs=scoped();startReview((v==="more"?cs.sort((a,b)=>a.r.sch.due-b.r.sch.due):queue(cs)).map(c=>c.id),title())},
  reviewSub(v){startReview(queue(cards(e=>e.subject===v)).map(c=>c.id),sub(v).name)},
  reviewDeck(v){const cs=cards(e=>e.deck===v),q=queue(cs);startReview((q.length?q:cs.sort((a,b)=>a.r.sch.due-b.r.sch.due)).map(c=>c.id),S.decks.find(d=>d.id===v).title)},
  reveal(){U.r.shown=true;render(true)},
  grade(v){const r=U.r,c=cardBy(r.ids[r.pos]),at=now(),before=c.r.sch;c.r.sch=nextSchedule(before,v,at);S.log.push({id:c.id,at,grade:v,before});r.hist.push({grade:v,pos:r.pos});r.pos++;r.shown=false;render(true);toast(`<span>${cap(v)}. Next review in ${gap(c.r.sch.due,at)}</span><button class="ghost" data-act="undoGrade">Undo</button><kbd>${/Mac/.test(navigator.platform)?"⌘Z":"Ctrl+Z"}</kbd>`,5000)},
  undoGrade(){const r=U.r;toast("");if(U.view!=="review"||!r.hist.length)return;const l=S.log.pop(),c=cardBy(l.id);if(c)c.r.sch=l.before;r.pos=r.hist.pop().pos;r.shown=true;r.ended=false;render(true);say("Grade undone")},
  endReview(){toast("");if(!U.r.hist.length)return A.doneReview();U.r.ended=true;render(true)},goOn(){U.r.ended=false;U.r.shown=false;render(true)},
  doneReview(){toast("");U.view=U.back||"today";render(true)},
  srcCard(v){const e=S.entries.find(e=>e.id===v);U.menu=null;if(U.view!=="review")render();openSource(e.subject,e)},
  srcQ(v){const[s,q]=v.split("|");openSource(s,pool(s).get(q))},
  /* misses to cards */
  addMisses(){const lo=loose(U.sub);openDlg(`<h2 id="dt">Turn misses into cards</h2><p class="t3">Your latest answer to these was wrong, and they have no card yet.</p><div>${lo.map(r=>`<label class="pick"><input type="checkbox" name="miss" value="${r.q.qid}" checked><span class="g">${esc(r.q.q)}<small>${esc(r.miss.title)}, ${date(r.miss.at)} · ${r.g==null?"Not answered":`You chose ${esc(r.q.opts[r.g])}`}</small><small>Answer: ${esc(r.q.opts[r.q.ans])}</small></span></label>`).join("")}</div>${acts("saveMisses","Add cards")}`)},
  saveMisses(){const on=[...dlg.querySelectorAll("[name=miss]:checked")].map(x=>x.value),rows=loose(U.sub).filter(r=>on.includes(r.q.qid)).map(r=>({subject:r.s,qid:r.q.qid,from:r.miss.id}));dlg.close();if(!rows.length)return;
    Z.addedCards.push(...rows);sync();U.c.f="quiz";U.c.where="";render();undoToast(`${n(rows.length,"card")} added. Due today.`,()=>{Z.addedCards=Z.addedCards.filter(x=>!rows.includes(x));U.c.f="all";sync();render()})},
  /* cards */
  addCard(){const s=U.sub||null,d=S.decks.find(d=>d.id===U.c.deck);ED={type:"basic",front:"",back:"",text:"",subject:d?d.subject:s,topic:null,deck:d?.id||null,tags:[]};cardForm()},
  editCard(v){const e=S.entries.find(e=>e.id===v);U.menu=null;render();ED={text:"",...copy(e),old:v};cardForm()},
  blank(){const t=dlg.querySelector("[name=text]"),a=t.selectionStart,b=t.selectionEnd,w=t.value.slice(a,b).trim();if(!w||/[{}]/.test(w))return err("Select the words to hide first.");const used=blanks(t.value).map(x=>x[1]);let i=1;while(used.includes("blank"+i))i++;readForm();ED.text=t.value.slice(0,a)+`{{blank${i}::${w}}}`+t.value.slice(b);cardForm()},
  saveCard(){readForm();const e=ED;if(e.type==="cloze"){const b=blanks(e.text);if(!b.length)return err("Make at least one blank.");if(new Set(b.map(x=>x[1])).size<b.length)return err("Each blank needs its own name.")}else if(!e.front.trim()||!e.back.trim())return err("Enter a front and a back for this card.");
    const was=e.old&&S.entries.find(x=>x.id===e.old),keep=was?.rev||[];const{old,...x}=e;x.id=was?was.id:"n"+S.next++;x.rev=keysOf(x).map(k=>keep.find(r=>r.key===k)||{key:k,sch:sched("new",now(),0)});x.subject=x.subject||null;if(!was){x.qid=x.mat=x.from=null}
    if(was){if(was.subject!==x.subject){x.mat=null;x.qid=null}S.entries[S.entries.indexOf(was)]=x}else S.entries.push(x);dlg.close();render();toast(was?"Card saved.":`${n(x.rev.length,"card")} added${x.subject?` to ${esc(sub(x.subject).name)}`:""}.`)},
  delCard(v){const i=S.entries.findIndex(e=>e.id===v),e=S.entries[i],rows=Z.addedCards.filter(a=>a.subject===e.subject&&a.qid===e.qid),seen=copy(S.seen);S.entries.splice(i,1);Z.addedCards=Z.addedCards.filter(a=>!rows.includes(a));sync();U.menu=null;render();
    undoToast(`${n(e.rev.length,"card")} deleted.`,()=>{S.entries.splice(i,0,e);Z.addedCards.push(...rows);S.seen=seen;render()})},
  makeCards(v){U.menu=null;render();const s=v||U.sub||ids().find(s=>sub(s).mats.length);if(!s||!sub(s).mats.length)return toast("Add material to this subject first.");MK={s,mats:sub(s).mats.map(m=>m.id),where:null};makeForm()},
  draftCards(){const d=drafts().slice(0,5);if(!d.length)return err("No new sample cards in these materials. Choose others.");openDlg(`<h2 id="dt">Making drafts</h2><p class="t3" role="status"><span class="spin" style="display:inline-block;vertical-align:-2px;margin-right:8px"></span>Reading ${n(MK.mats.length,"material")} in ${esc(sub(MK.s).name)}</p><div class="acts"><button class="ghost" data-act="close">Cancel</button></div>`);const tok=dlg.firstChild;
    setTimeout(()=>{if(!dlg.open||dlg.firstChild!==tok)return;openDlg(`<h2 id="dt">Check ${n(d.length,"draft")}</h2><p class="t3">Tick the ones that are right. The rest are thrown away.</p><div>${d.map(q=>`<label class="pick"><input type="checkbox" name="draft" value="${q.qid}"><span class="g">${esc(q.q)}<small>Answer: ${esc(q.opts[q.ans])}</small><small>${esc(sub(MK.s).mats.find(m=>m.id===q.mat).name)}, ${esc(q.place)}: “${esc(q.passage)}”</small></span></label>`).join("")}</div>${acts("saveDrafts","Add cards",true)}`)},900)},
  saveDrafts(){const on=[...dlg.querySelectorAll("[name=draft]:checked")].map(x=>x.value),s=MK.s,add=on.map(id=>fromQ(s,QZ.find(s,id),sched("new",now(),0)));S.entries.push(...add);dlg.close();render();undoToast(`${n(add.length,"card")} added to ${esc(sub(s).name)}. Due today.`,()=>{S.entries=S.entries.filter(e=>!add.includes(e));render()})},
  /* decks */
  newDeck(){U.menu=null;render();openDlg(`<h2 id="dt">New deck</h2><label class="f">Name<input name="dname" maxlength="500" autofocus></label><label class="f">Subject<select name="dsub">${subjOpts(U.sub)}</select></label><p class="err" role="alert"></p>${acts("saveDeck","Create deck")}`)},
  saveDeck(){const t=val("dname");if(!t)return err("Enter a name.");const d={id:"d"+Date.now(),title:t,subject:val("dsub")||null};S.decks.push(d);go({view:"cards",c:{f:"all",where:"",deck:d.id}})},
  renameDeck(v){U.menu=null;render();const d=S.decks.find(d=>d.id===v);openDlg(`<h2 id="dt">Rename deck</h2><label class="f">Name<input name="dname" maxlength="500" value="${esc(d.title)}"></label><p class="err" role="alert"></p>${acts("saveName","Rename")}`);dlg.querySelector("input").select();confirmFn=t=>d.title=t},
  deckSubject(v){U.menu=null;render();const d=S.decks.find(d=>d.id===v),es=S.entries.filter(e=>e.deck===v),k=cards(e=>e.deck===v).length,tags=[...new Set(es.flatMap(e=>e.tags))];
    const hint=!d.subject&&ids().map(s=>[s,sub(s).topics.find(t=>tags.some(g=>slug(g)===slug(t)))]).find(x=>x[1]);
    openDlg(`<h2 id="dt">Choose a subject</h2><p>“${esc(d.title)}” and its ${n(k,"card")} move together. Review dates and history stay the same.</p><fieldset><legend class="sr">Subject</legend>${[...ids().map(s=>[s,sub(s).name]),["","No subject"]].map(([s,l])=>`<label class="choice" style="margin-top:6px"><input type="radio" name="dto" value="${s}" ${(d.subject||"")===s?"checked":""}><span>${esc(l)}${hint&&hint[0]===s?`<small>Its cards are tagged “${esc(hint[1].toLowerCase())}”, a ${esc(l)} topic</small>`:!s?"<small>Works as before. Can’t be used in a quiz.</small>":""}</span></label>`).join("")}</fieldset><p class="cap">You can change this later. A quiz only ever uses one subject.</p><div class="acts"><button class="ghost" data-act="close">Cancel</button><button class="btn" data-act="saveDeckSubject" data-v="${v}">Move deck</button></div>`)},
  saveDeckSubject(v){const d=S.decks.find(d=>d.id===v),to=dlg.querySelector("[name=dto]:checked").value||null,es=S.entries.filter(e=>e.deck===v),was=[d.subject,es.map(e=>[e.subject,e.topic])];dlg.close();if(d.subject===to)return;
    d.subject=to;es.forEach(e=>{e.subject=to;e.topic=to&&sub(to).topics.find(t=>e.tags.some(g=>slug(g)===slug(t)))||null});render();undoToast(`${esc(d.title)} ${to?`is in ${esc(sub(to).name)}`:"has no subject"}.`,()=>{d.subject=was[0];es.forEach((e,i)=>[e.subject,e.topic]=was[1][i]);render()})},
  importCards(){U.menu=null;render();openDlg(`<h2 id="dt">Import cards</h2><label class="f">CSV file<input type="file" name="file" accept=".csv,text/csv"></label><div><button class="lnk" data-act="sampleCsv">Use a sample file</button></div><div id="prev"></div><label class="f">Subject<select name="isub">${subjOpts(U.sub)}</select></label><label class="f">New deck name<input name="iname" value="Imported cards" maxlength="500"></label><p class="cap">The first row must be Front,Back or Front,Back,Tags. Anki decks (.apkg) are planned.</p><p class="err" role="alert"></p>${acts("saveImport","Import cards",true)}`)},
  sampleCsv:()=>showImport("sample.csv",SAMPLE_CSV),
  saveImport(){const t=val("iname"),s=val("isub")||null;if(!t)return err("Enter a deck name.");const d={id:"d"+Date.now(),title:t,subject:s};S.decks.push(d);for(const r of IMP.rows)S.entries.push({id:"n"+S.next++,qid:null,subject:s,deck:d.id,topic:s&&sub(s).topics.find(x=>r.tags.some(g=>slug(g)===slug(x)))||null,type:"basic",text:"",mat:null,from:null,...r,rev:[{key:"forward",sch:sched("new",now(),0)}]});const k=IMP.rows.length;go({view:"cards",c:{f:"all",where:"",deck:d.id}});toast(`${n(k,"card")} imported.`)},
  exportCards(v){U.menu=null;render();const xs=[...ids().filter(s=>cards(e=>e.subject===s).length).map(s=>["s"+s,sub(s).name]),...S.decks.map(d=>["d"+d.id,"Deck: "+d.title])];if(!xs.length)return toast("No cards to export.");openDlg(`<h2 id="dt">Export cards</h2><label class="f">Cards<select name="what">${opts(xs,v?"d"+v:U.c.deck?"d"+U.c.deck:"s"+U.sub)}</select></label><p>CSV with front, back and tags. Review dates are not included.</p><p class="t3">The file is not encrypted. Keep it somewhere safe.</p>${acts("saveExport","Export CSV")}`)},
  saveExport(){const w=val("what"),k=w.slice(1),cs=cards(e=>w[0]==="s"?e.subject===k:e.deck===k),name=w[0]==="s"?sub(k).name:S.decks.find(d=>d.id===k).title,cell=x=>`"${String(x).replaceAll('"','""')}"`;
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([["Front,Back,Tags",...cs.map(c=>[...face(c),JSON.stringify(c.e.tags)].map(cell).join(","))].join("\r\n")+"\r\n"],{type:"text/csv"}));a.download=slug(name)+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);dlg.close();toast(`${n(cs.length,"card")} exported.`)},
  /* quizzes */
  renameQ(v){U.menu=null;render();const z=Z.quizzes.find(z=>z.id===v);openDlg(`<h2 id="dt">Rename quiz</h2><label class="f">Name<input name="dname" maxlength="120" value="${esc(z.title)}"></label><p class="cap">Past results keep the name they had.</p><p class="err" role="alert"></p>${acts("saveName","Rename")}`);dlg.querySelector("input").select();confirmFn=t=>z.title=t},
  saveName(){const t=val("dname");if(!t)return err("Enter a name.");confirmFn(t);dlg.close();render()},
  dupQ(v){const z=copy(Z.quizzes.find(z=>z.id===v));z.id=newId("q");z.title+=" copy";z.createdAt=stamp();Z.quizzes.push(z);U.menu=null;render();undoToast(`${esc(z.title)} saved.`,()=>{Z.quizzes=Z.quizzes.filter(x=>x!==z);render()})},
  delQ(v){const i=Z.quizzes.findIndex(z=>z.id===v),z=Z.quizzes[i];Z.quizzes.splice(i,1);U.menu=null;render();undoToast(`${esc(z.title)} deleted. Its results stay in History.`,()=>{Z.quizzes.splice(i,0,z);render()})},
  newExam(s){if(U.world!=="sample")return toast("Switch Mock tools back to the sample to make an exam.");const can=ids().filter(s=>examPool(s).length>=EXMIN);s=U.sub||s||can[0];XM={s,ts:null,n:null,min:null};U.menu=null;render();examForm()},
  saveExam(){const ts=XM.ts,min=+val("xmin"),av=examPool(XM.s,ts).length;if(!Number.isInteger(min)||min<1||min>180)return err("Type a time from 1 to 180 minutes.");
    const items=copy(pickExam(XM.s,ts,Math.min(XM.n,av))),nos=[...Z.quizzes,...Z.attempts].filter(x=>x.subject===XM.s).map(x=>+/^Mock exam (\d+)$/.exec(x.title)?.[1]||0),z={id:newId("q"),kind:"exam",subject:XM.s,title:"Mock exam "+(Math.max(0,...nos)+1),source:{topics:[...new Set(items.map(q=>q.topic))],mats:[...new Set(items.map(q=>q.mat))],from:null,to:null},items,settings:{timer:{mode:"total",seconds:min*60},shuffleQuestions:true,shuffleAnswers:true,feedback:"end"},createdAt:stamp()};
    Z.quizzes.push(z);save();location.href=test({quiz:z.id})},
  warm(s){if(U.world!=="sample")return toast("Switch Mock tools back to the sample to start this.");const w=warm(s),t="Mixed warm-up",items=copy(w.items),source={topics:w.topics,mats:[...new Set(items.map(q=>q.mat))],from:null,to:null};let z=Z.quizzes.find(z=>z.subject===s&&z.title===t);if(z)Object.assign(z,{items,source});else Z.quizzes.push(z={id:newId("q"),subject:s,title:t,source,items,settings:{timer:{mode:"off",seconds:0},shuffleQuestions:true,shuffleAnswers:true,feedback:"each"},createdAt:stamp()});save();location.href=test({quiz:z.id})},
  /* settings and mock tools */
  settings(){const p=S.set;U.menu=null;render();const tick=(k,l,h)=>`<label class="line"><span>${l}<small>${h}</small></span><input type="checkbox" name="${k}" ${p[k]?"checked":""}></label>`;
    openDlg(`<h2 id="dt">Study settings</h2><div><label class="line"><span>New cards a day</span><input type="number" min="0" max="10000" name="newPerDay" value="${p.newPerDay}"></label><label class="line"><span>Reviews a day</span><input type="number" min="0" max="20000" name="reviewsPerDay" value="${p.reviewsPerDay}"></label>
    <label class="line"><span>Day starts at<small>Before this time, reviews count toward the day before.</small></span><select name="dayStart">${opts([...Array(24)].map((_,i)=>[i,String(i).padStart(2,"0")+":00"]),p.dayStart)}</select></label>${tick("showNext","Show next review on answer buttons","The time under Again, Hard, Good and Easy.")}${tick("bring","Bring missed cards to today","When you miss a quiz question that has a card. Proposal.")}</div><p class="err" role="alert"></p>${acts("saveSettings","Save changes")}`)},
  saveSettings(){for(const[k,m]of[["newPerDay",10000],["reviewsPerDay",20000]])if(!/^\d+$/.test(val(k))||+val(k)>m)return err(`Use digits only, from 0 to ${m.toLocaleString("en-US")}.`);for(const k of["newPerDay","reviewsPerDay","dayStart"])S.set[k]=+val(k);for(const k of["showNext","bring"])S.set[k]=dlg.querySelector(`[name=${k}]`).checked;dlg.close();render();toast("Settings saved.")},
  reset(){QZ.reset();store.set(KEY,seed());$("#tools").open=false;toast("Sample data reset.");enter("sample");go({view:"today",...freshF()},false)}
};

/* ---------- New mock exam ---------- */
let XM=null;
function examForm(){const all=examPool(XM.s),tops=[...new Set(all.map(q=>q.topic))];XM.ts??=tops;const av=examPool(XM.s,XM.ts).length,ns=[...new Set([5,10,15,20].filter(k=>k<av).concat(av))];
  if(!ns.includes(XM.n))XM.n=ns.find(k=>k>=10)||av;const mins=XM.min??Math.max(5,Math.ceil(XM.n*1.5)),ok=av>=EXMIN;
  openDlg(`<h2 id="dt">New mock exam</h2><p class="t3">One clock, no hints, and answers only after you submit.</p><label class="f">Subject<select name="xsub">${opts(ids().map(s=>[s,sub(s).name]),XM.s)}</select></label>
  ${all.length?`<fieldset><legend>Topics</legend>${tops.map(t=>`<label class="pick"><input type="checkbox" name="xtop" value="${esc(t)}" ${XM.ts.includes(t)?"checked":""}><span class="g">${esc(t)}</span><span class="t3 num">${n(all.filter(q=>q.topic===t).length,"question")}</span></label>`).join("")}</fieldset>`:""}
  ${ok?`<fieldset><legend>Questions</legend><div class="opts">${ns.map(k=>`<label class="opt"><input type="radio" name="xn" value="${k}" ${k===XM.n?"checked":""}><span>${k===av?`All ${k}`:k}</span></label>`).join("")}</div></fieldset>
  <label class="f">Minutes<input name="xmin" type="number" min="1" max="180" inputmode="numeric" value="${mins}"></label><p class="cap">Uses questions you have already saved, so AI reads nothing new. Questions from earlier mock exams come last.</p>`
  :`<p>${all.length?`Choose topics with at least ${EXMIN} questions in all.`:`${esc(sub(XM.s).name)} has no saved questions yet.`} <a class="lnk" href="${build({subject:XM.s})}">Make a quiz first</a></p>`}<p class="err" role="alert"></p>${acts("saveExam","Create exam",!ok)}`)}

/* ---------- Events ---------- */
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(b&&!b.disabled)A[b.dataset.act]?.(b.dataset.v);else if(U.menu&&!e.target.closest(".pop")){U.menu=null;render()}if(!e.target.closest("#tools"))$("#tools").open=false});
document.addEventListener("change",e=>{const t=e.target,v=t.value;
  if(t.id==="theme")return setTheme(v,true);
  if(t.id==="world"){$("#tools").open=false;toast("");if(v==="empty")U.sub="chemistry";else if(v==="first")U.sub="";enter(v);return go({view:"today",...freshF()})}
  if(t.id==="subj")return go({sub:v,view:U.view==="plan"&&!(v&&examAt(v))?"today":U.view,...freshF()});
  if(t.id==="where"){U.c.where=v;render()}else if(t.id==="qtopic"){U.q.topic=v;render()}
  else if(["htopic","hkind","hrange","hfrom","hto"].includes(t.id)){U.h[t.id.slice(1)]=v;render()}
  else if(t.name==="xsub"){XM={s:v,ts:null,n:null,min:null};examForm();dlg.querySelector("[name=xsub]").focus()}
  else if(t.name==="xtop"){XM.ts=[...dlg.querySelectorAll("[name=xtop]:checked")].map(x=>x.value);XM.n=null;examForm();[...dlg.querySelectorAll("[name=xtop]")].find(x=>x.value===v)?.focus()}
  else if(t.name==="xn"){XM.n=+v;examForm();dlg.querySelector("[name=xn]:checked").focus()}
  else if(t.name==="xmin")XM.min=v===""?null:+v
  else if(t.name==="pace"){S.pace[U.sub]=+v;render()}
  else if(t.name==="etype"){readForm();ED.type=v;cardForm();dlg.querySelector(`[value=${v}]`).focus()}
  else if(t.name==="esub"){readForm();ED.subject=v||null;ED.topic=ED.deck=null;cardForm();dlg.querySelector("[name=esub]").focus()}
  else if(t.name==="msub"){MK={...MK,s:v,mats:sub(v).mats.map(m=>m.id)};makeForm()}
  else if(t.name==="mmat"||t.name==="where"){MK.mats=[...dlg.querySelectorAll("[name=mmat]:checked")].map(x=>x.value);MK.where=dlg.querySelector("[name=where]:checked")?.value||null;dlg.querySelector('[data-act="draftCards"]').disabled=!MK.where||!MK.mats.length}
  else if(t.name==="draft"||t.name==="miss"){const k=dlg.querySelectorAll(`[name=${t.name}]:checked`).length,b=dlg.querySelector(".acts .btn");b.disabled=!k;b.textContent=k?`Add ${n(k,"card")}`:"Add cards"}
  else if(t.name==="file"&&t.files[0]){const f=t.files[0];f.size>1e7?err("Choose a CSV file up to 10 MB."):f.text().then(x=>showImport(f.name,x))}
});
document.addEventListener("input",e=>{const t=e.target;if(t.id==="find"){U.q.text=t.value;render()}else if(t.name==="text"){const b=$("#bn");if(b)b.textContent=`${n(blanks(t.value).length,"blank")}. Select the words first. Each blank is its own card.`}});
document.addEventListener("keydown",e=>{
  if(U.view==="review"&&!dlg.open&&(e.metaKey||e.ctrlKey)&&!e.shiftKey&&e.key.toLowerCase()==="z"){e.preventDefault();return A.undoGrade()}
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(dlg.open){if(e.key==="Enter"&&e.target.matches("input:not([type=checkbox]):not([type=radio]):not([type=file])")){e.preventDefault();dlg.querySelector(".acts .btn:not(:disabled)")?.click()}return}
  if(e.key==="Escape"){if(U.menu){const k=U.menu;U.menu=null;render();return document.querySelector(`[data-k="${CSS.escape("m"+k)}"]`)?.focus()}if($("#side")?.classList.contains("open"))return A.nav()}
  if(U.view!=="review"||e.target.closest?.(".strip"))return;const r=U.r;if(r.ended||r.pos>=r.ids.length)return;
  const i=["1","2","3","4"].indexOf(e.key),onBtn=e.target.closest?.("button,a,select");
  if(e.key==="Escape")A.endReview();else if(!r.shown&&(e.key===" "||e.key==="Enter")&&!onBtn){e.preventDefault();A.reveal()}else if(r.shown&&i>=0)A.grade(G[i])});
dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
addEventListener("popstate",()=>{readUrl();if(dlg.open)dlg.close();toast("");render(true)});
addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
function setTheme(t,keep){document.documentElement.dataset.theme=t;$("#theme").value=t;if(keep)for(const w of["sessionStorage","localStorage"])try{window[w].setItem("orbyn-mock-theme",t)}catch{}}
function readUrl(){const q=new URLSearchParams(location.search),s=q.get("subject"),v=q.get("view");U.sub=s&&Object.hasOwn(SUBJECTS,s)?s:"";U.view=VIEWS.includes(v)?v:"today";if(U.view==="plan"&&!(U.sub&&examAt(U.sub)))U.view="today";U.menu=null}

/* ---------- Start ---------- */
{const t=store.get("orbyn-mock-theme");setTheme(["light","dark","dim"].includes(t)?t:matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light");
 const q=new URLSearchParams(location.search),w=["first","done","empty"].includes(q.get("state"))?q.get("state"):"sample",old=store.json(KEY+"-ui"),nav=performance.getEntriesByType("navigation")[0]?.type;
 U={sub:"",view:"today",...freshF(),menu:null,world:w};enter(w);
 if(old&&["reload","back_forward"].includes(nav)&&w==="sample"){const{c,q,h}=old;Object.assign(U,{c,q,h})}
 readUrl();if(w==="empty"&&!U.sub)U.sub="chemistry";
 if(old?.view==="review"&&old.world==="sample"&&["reload","back_forward"].includes(nav)&&old.sub===U.sub){U.view="review";U.r=old.r;U.back=old.back}
 render(true);if(q.get("exam")==="new")A.newExam()}
