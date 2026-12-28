"use strict";
const {SUBJECTS,BANK,TODAY}=QZ,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],copy=QZ.copy;
const KIND={note:"Note",pdf:"PDF",link:"Link",homework:"Homework"},LV={1:"Easy",2:"Medium",3:"Hard"},HOW={topics:["list","Topics"],mats:["note","Notes"],dates:["cal","By date"],cards:["cards","Flashcards"]};
const COLOR={green:"var(--s-green)",blue:"var(--s-blue)",amber:"var(--s-amber)"},KEY="orbyn-mock-quiz-build-1";
const store={get(){try{return JSON.parse(sessionStorage.getItem(KEY))}catch{return null}},set(v){try{sessionStorage.setItem(KEY,JSON.stringify(v))}catch{}},del(){try{sessionStorage.removeItem(KEY)}catch{}}};
let U,genT=null,chatT=null,toastT=null,confirmFn=null,allowFn=null;

/* ---------- Helpers ---------- */
const esc=t=>String(t).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ic=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const n=(c,w)=>`${c} ${w}${c===1?"":"s"}`,L=i=>"ABCD"[i],list=a=>a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a.at(-1);
const slug=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,"-");
const M=()=>SUBJECTS[U.subject],B=()=>BANK[U.subject],mat=id=>M().mats.find(m=>m.id===id),bare=m=>m.name.replace(/\.pdf$/i,"");
const isDate=s=>/^\d{4}-\d\d-\d\d$/.test(s||"")&&!isNaN(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const add=(d,k)=>new Date(Date.parse(d+"T00:00:00Z")+k*864e5).toISOString().slice(0,10),gap=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const day=d=>new Date(d+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC",...(d.slice(0,4)===TODAY.slice(0,4)?{}:{year:"numeric"})});
const span=(a,b)=>a===b?day(a):a.slice(0,7)===b.slice(0,7)?`${+a.slice(8)} to ${day(b)}`:`${day(a)} to ${day(b)}`;
const say=t=>{$("#live").textContent="";setTimeout(()=>$("#live").textContent=t,30)};
function toast(html,ms=7000){clearTimeout(toastT);$("#toast").innerHTML=html;if(html)toastT=setTimeout(()=>$("#toast").innerHTML="",ms)}
/* study.html owns review dates. Before it has been opened in this tab, use the sample cards. Cards added since then count as due. */
const studyCards=s=>{try{return JSON.parse(sessionStorage.getItem("orbyn-mock-study-1")).entries.filter(e=>e.subject===s&&QZ.find(s,e.qid))}catch{return null}};
const addedIds=s=>QZ.load().addedCards.filter(c=>c.subject===s).map(c=>c.qid);
const cardIds=s=>[...new Set([...(studyCards(s)?.map(e=>e.qid)??QZ.CARDS[s]),...addedIds(s)])];
const dueIds=s=>{const st=studyCards(s),t=new Date,now=Date.parse(`${TODAY}T${t.toTimeString().slice(0,8)}`)+1e3;
  return cardIds(s).filter(i=>{const e=st?.find(e=>e.qid===i);return st?!e||e.rev.some(r=>r.sch.due<=now):QZ.DUE[s].includes(i)||!QZ.CARDS[s].includes(i)})};
const hasCard=q=>cardIds(U.subject).includes(q.qid);
const shuffled=a=>{const x=[...a];for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]]}return x};
/* A shuffle the student can see: never hands back the order it was given */
const reshuffle=a=>{if(a.length<2)return[...a];let x;do x=shuffled(a);while(x.every((v,i)=>v===a[i]));return x};
const narrow=()=>matchMedia("(max-width:1100px)").matches;

/* ---------- Source ---------- */
const freshSrc=s=>{const m=SUBJECTS[s];return{how:"topics",topics:m.topics.filter(t=>BANK[s].some(q=>q.topic===t)),mats:[],from:add(TODAY,-6),to:TODAY,skip:[],due:true,cards:null,n:5,level:"mix",touched:false}};
const inRange=s=>s.from>s.to?[]:M().mats.filter(m=>m.date>=s.from&&m.date<=s.to).sort((a,b)=>b.date.localeCompare(a.date));
const cardPool=s=>(s.due?dueIds:cardIds)(U.subject);
const cardSel=s=>cardPool(s).filter(i=>!s.cards||s.cards.includes(i));
/* What the student has chosen, as {mats, topics|null, from, to, cards|null} */
function scopeOf(s){
  if(s.how==="topics")return{mats:M().mats.filter(m=>B().some(q=>q.mat===m.id&&s.topics.includes(q.topic))).map(m=>m.id),topics:[...s.topics],from:null,to:null,extra:[],cards:null};
  if(s.how==="mats")return{mats:[...s.mats],topics:null,from:null,to:null,extra:[],cards:null};
  if(s.how==="dates")return{mats:inRange(s).map(m=>m.id).filter(i=>!s.skip.includes(i)),topics:null,from:s.from,to:s.to,extra:[],cards:null};
  const c=cardSel(s);return{mats:[...new Set(c.map(i=>QZ.find(U.subject,i).mat))],topics:null,from:null,to:null,extra:[],cards:c}}
const inScope=(sc,q)=>sc.extra.includes(q.mat)||(sc.mats.includes(q.mat)&&(!sc.topics||sc.topics.includes(q.topic)));
const pool=sc=>B().filter(q=>inScope(sc,q));
const LEVELS={easy:[1],mix:[1,2],hard:[3]};
const supports=s=>s.how==="cards"?cardSel(s).length:pool(scopeOf(s)).filter(q=>LEVELS[s.level].includes(q.level)).length;
const wanted=s=>s.how==="cards"?supports(s):s.touched?s.n:Math.min(s.n,supports(s)||s.n);
function choose(s){if(s.how==="cards")return cardSel(s).map(i=>QZ.find(U.subject,i));
  const all=pool(scopeOf(s)).filter(q=>LEVELS[s.level].includes(q.level)),by=[...new Set(all.map(q=>q.topic))].map(t=>{const x=all.filter(q=>q.topic===t),a=x.filter(q=>q.level===1),b=x.filter(q=>q.level!==1),o=[];while(a.length||b.length){if(a.length)o.push(a.shift());if(b.length)o.push(b.shift())}return o}),out=[],want=wanted(s);
  while(out.length<want&&by.some(x=>x.length))for(const x of by)if(x.length&&out.length<want)out.push(x.shift());return out}
function autoTitle(){const s=U.src,sc=U.scope;if(!s)return M().name+" quiz";
  if(s.how==="cards")return M().name+" flashcard quiz";if(s.how==="dates")return`${M().name}, ${span(s.from,s.to)}`;
  if(s.how==="mats"&&sc.mats.length===1)return bare(mat(sc.mats[0]))+" quiz";if(s.how==="topics"&&s.topics.length<3)return s.topics.join(" and ")+" quiz";return M().name+" quiz"}

/* ---------- Drafts: every change is a snapshot, so it can be undone ---------- */
const draft=(q,card=false)=>({...copy(q),uid:"d"+(U.uid++),card});
const live=()=>U.items;
const numOf=uid=>live().findIndex(x=>x.uid===uid)+1;
function snap(label,pid=null){U.undo.push({label,pid,items:copy(U.items),marks:copy(U.marks)});if(U.undo.length>40)U.undo.shift();U.marks={q:null,a:null}}
const counts=a=>[1,2,3].map(l=>a.filter(x=>x.level===l).length);
const mixText=a=>counts(a).map((c,i)=>c?`${c} ${LV[i+1].toLowerCase()}`:"").filter(Boolean).join(", ");
const clean=({qid,mat,place,topic,level,q,opts,ans,why,passage})=>({qid,mat,place,topic,level,q:q.trim(),opts:opts.map(o=>o.trim()),ans,why:why.trim(),passage});

/* ---------- Dialogs ---------- */
const dlg=$("#dlg");
function openDlg(html,wide){dlg.style.width=wide?"min(760px,calc(100vw - 32px))":"";dlg.innerHTML=`<div class="dl">${html}</div>`;if(!dlg.open)dlg.showModal()}
function ask(title,body,stay,go,fn){confirmFn=fn;openDlg(`<h2 id="dt">${title}</h2>${body}<div class="acts"><button class="ghost" data-act="close" autofocus>${stay}</button><button class="btn" data-act="confirm">${go}</button></div>`)}
const matLink=m=>`subject-space.html?subject=${U.subject}&item=${m.item}`;
function openSource(q){const m=mat(q.mat),all=[...new Set(B().filter(x=>x.mat===q.mat).sort((a,b)=>a.place.localeCompare(b.place,"en",{numeric:true})).map(x=>x.passage))];
  openDlg(`<div style="display:flex;gap:8px;align-items:center">${ic(m.kind)}<h2 id="dt">${esc(m.name)}</h2></div><p class="t3">${KIND[m.kind]} in ${M().name} · ${day(m.date)} · ${esc(q.place)}</p>
  <div class="doc" tabindex="0" aria-label="Source text">${(all.includes(q.passage)?all:[q.passage,...all]).map(p=>`<p>${p===q.passage?`<mark>${esc(p)}</mark>`:esc(p)}</p>`).join("")}</div>
  <div class="acts"><a class="ghost" href="${matLink(m)}">Open in ${M().name}</a><button class="btn" data-act="close" autofocus>Done</button></div>`)}
/* The one place that asks before AI reads. opts: {mats, cards, only, go, fn} */
function consent(o){allowFn=o.fn;const ms=o.mats.map(mat),li=m=>`<li>${esc(m.name)} <span class="t3">${KIND[m.kind]}</span></li>`;
  openDlg(`<div style="display:flex;gap:8px;align-items:center"><h2 id="dt">Let AI read ${o.cards?n(o.cards.length,"flashcard"):n(ms.length,"material")}?</h2><span class="st">Planned</span></div>
  <div class="scope" style="border:0;padding:0">${ic("eye")}<div>${o.cards?`It will read the front and back of ${o.cards.length===1?"this card":`these ${o.cards.length} cards`}, and the notes they came from`:"It will read the text of"}<ul>${ms.map(li).join("")}</ul><small>${o.only||`Nothing else in ${M().name}, and no other subject.`}${ms.some(m=>m.kind==="link")?" For the link, only the saved copy.":""}${ms.some(m=>m.kind==="homework")?" For homework, the worksheet, not your answers.":""}</small></div></div>
  <fieldset class="scope" style="display:block"><legend class="sr">Where should it be read?</legend><span aria-hidden="true">Where should it be read?</span>
  <label class="choice"><input type="radio" name="where" value="device"><span>On this device<small>The text stays here. Slower, and needs a model download first.</small></span></label>
  <label class="choice"><input type="radio" name="where" value="agent"><span>Your own agent<small>The text and your chat messages are sent to your agent’s provider, who can read them. Orbyn can’t see them and doesn’t pay for it.</small></span></label></fieldset>
  <div class="scope">${ic("lock")}<div>It only writes questions<small>It can’t change your notes or cards. You can edit or remove any question.</small></div></div>
  <p class="cap">This covers this quiz only. You will be asked again next time.</p>
  <div class="acts"><button class="ghost" data-act="close">Not now</button><button class="btn" id="allow" data-act="allow" disabled>${o.go}</button></div>`)}
const allowed=()=>[...new Set([...U.scope.mats,...U.scope.extra])];
/* Asking for new questions needs permission. A quiz opened for editing has none yet. */
function gate(fn){if(U.where)return fn();consent({mats:allowed(),go:"Allow",fn:w=>{U.where=w;render();fn()}})}

/* ---------- Pieces ---------- */
function side(){const tot=Object.keys(SUBJECTS).reduce((a,s)=>a+dueIds(s).length,0),dead=(i,t)=>`<button class="nav" data-act="dead">${ic(i)}${t}</button>`;
  return`<nav class="side" id="side" aria-label="Orbyn Notes">${dead("note","All notes")}${dead("sun","Journal")}<a class="nav on" data-leave href="study.html?subject=${U.subject}">${ic("cards")}Study<span class="n">${tot} due</span></a>${dead("clip","Clips")}<a class="nav" data-leave href="subjects-graph.html?subject=${U.subject}">${ic("graph")}Graph</a>
  <div class="grp">Subjects</div>${Object.entries(SUBJECTS).map(([k,s])=>{const d=dueIds(k).length;return`<a class="nav" data-leave href="subject-space.html?subject=${k}"><span class="dot" style="background:${COLOR[s.color]}"></span>${s.name}<span class="n">${d?d+" due":""}</span></a>`}).join("")}
  <div style="margin-top:auto">${dead("gear","Settings")}</div></nav><div class="scrim" id="scrim" data-act="menu"></div>`}
function head(title,sub,extra=""){const at={source:0,gen:0,drafts:1,finish:2}[U.view],st=["Source","Questions","Finish"];
  const can=i=>i<at&&U.view!=="gen"&&!(i===0&&U.edit);
  return`<header class="ph"><button class="icb menu" data-act="menu" aria-label="Open sidebar" aria-expanded="false">${ic("menu")}</button><a class="icb" data-leave href="study.html?subject=${U.subject}" aria-label="Back to Study">${ic("left")}</a><h1 tabindex="-1">${title}</h1>${extra}<span class="sub">${sub}</span><div class="acts"><span class="st">Planned</span></div></header>
  <ol class="steps3" aria-label="Steps">${st.map((t,i)=>U.edit&&!i?"":`<li>${can(i)?`<button data-act="step" data-v="${i}">${t}</button>`:`<span ${i===at?'aria-current="step"':""}>${t}</span>`}</li>`).join("")}</ol>`}
const radio=(name,opts,cur)=>opts.map(([v,l,i])=>`<label class="opt"><input type="radio" name="${name}" data-k="${name}${v}" value="${v}" ${String(v)===String(cur)?"checked":""}><span>${i?ic(i):""}${l}</span></label>`).join("");
const srcBtn=(q,a)=>`<button class="lnk" data-act="src" data-v="${a}">${ic(mat(q.mat).kind)}${esc(mat(q.mat).name)} · ${esc(q.place)}</button>`;
const passage=q=>`<div class="src"><small>${ic(mat(q.mat).kind)}${esc(mat(q.mat).name)} · ${esc(q.place)}</small>${esc(q.passage)}</div>`;
/* The hand-over. phase: "plan" (nothing written yet), "now", "done" */
function pair(q,phase,links=true){const due=dueIds(U.subject).includes(q.qid),w=phase==="done"?q.opts.filter((o,i)=>i!==q.ans):[0,0,0];
  const front=q.front||q.q,back=q.back||q.opts[q.ans];
  return`<div class="cq ${phase==="done"?"":phase}"><article class="fc"><small>Flashcard${due?" · due":""}</small><div class="q">${esc(front)}</div><div class="back link-a">${esc(back)}</div>${links?`<div>${srcBtn(q,q.qid)}</div>`:""}</article>
  <span class="arrow">${phase==="now"?'<i class="spin"></i>':ic("right")}</span>
  <article class="qc"><small>Multiple choice question</small><div class="q">${esc(q.q)}</div><ul class="ob"><li class="r"><span class="g">${esc(q.opts[q.ans])}</span><small>From the back of your card</small></li>${w.map(o=>phase==="done"?`<li><span class="g">${esc(o)}</span><small>Added wrong answer</small></li>`:`<li class="wait"><span class="g">${phase==="now"?"Writing a wrong answer…":"Wrong answer, added by AI"}</span></li>`).join("")}</ul></article></div>`}
const optList=(x,o={})=>`<ol class="ob">${x.opts.map((t,j)=>`<li class="${j===x.ans?"r":""}"><span class="t3">${L(j)}</span><span class="g">${esc(t)}</span>${o.was?`<span class="was">was ${L(o.was[j])}</span>`:""}${j===x.ans?`<small>${ic("ok").replace('class="ic"','class="ic" style="width:12px;height:12px;vertical-align:-2px"')} Answer</small>`:""}</li>`).join("")}</ol>`;

/* ---------- Views ---------- */
function timeline(s){const first=M().mats.map(m=>m.date).sort()[0];let lo=add(first,-2);if(s.from<lo)lo=s.from;if(gap(lo,TODAY)>59)lo=add(TODAY,-59);
  const N=gap(lo,TODAY)+1,pos=d=>Math.max(0,Math.min(N-1,gap(lo,d))),a=pos(s.from),b=pos(s.to),step=N>40?14:N>25?7:5;U.tl={lo,N};
  const h=(k,i,d)=>`<div class="hd" role="slider" tabindex="0" data-h="${k}" data-k="h${k}" aria-label="${k==="from"?"Start":"End"} date" aria-valuemin="0" aria-valuemax="${N-1}" aria-valuenow="${i}" aria-valuetext="${day(d)}" style="left:${100*(k==="from"?i:i+1)/N}%"></div>`;
  const ticks=[];for(let i=N-1;i>=0;i-=step)if(i>=1||N<6)ticks.push(i);
  return`<div class="tl" id="tlt" style="--n:${N}"><div class="band" style="left:${100*a/N}%;width:${100*Math.max(0,b-a+1)/N}%"></div><div class="days" aria-hidden="true">${Array.from({length:N},(_,i)=>{const d=add(lo,i),ms=M().mats.filter(m=>m.date===d);return`<span class="${d>=s.from&&d<=s.to?"in":""}">${ms.map(m=>`<i title="${esc(m.name)}"></i>`).join("")}</span>`}).join("")}</div>${h("from",a,s.from)}${h("to",b,s.to)}</div>
  <div class="tks" aria-hidden="true">${ticks.map(i=>`<span style="left:${100*(i+.5)/N}%${i===N-1?";transform:translateX(-85%)":""}">${i===N-1?"Today":day(add(lo,i))}</span>`).join("")}</div>`}
const can=qs=>{const c=qs.length;return c?`${n(c,"question")}`:"No questions yet"};
const pickRow=(name,v,on,icon,t,small,right)=>`<label class="pick"><input type="checkbox" name="${name}" data-k="${name}${v}" value="${v}" ${on?"checked":""}>${icon}<span class="g">${esc(t)}<small>${small}</small></span><span class="n">${right}</span></label>`;
const matRow=(name,m,on)=>pickRow(name,m.id,on,ic(m.kind),m.name,`${KIND[m.kind]} · ${day(m.date)} · ${m.topics.join(", ")}`,can(B().filter(q=>q.mat===m.id)));
function picker(s){const m=M();
  if(s.how==="topics")return`<fieldset><legend>Topics in ${m.name}</legend>${m.topics.map(t=>{const q=B().filter(x=>x.topic===t),k=new Set(q.map(x=>x.mat)).size;return pickRow("topics",t,s.topics.includes(t),"",t,k?n(k,"material"):"Nothing covers this yet",can(q))}).join("")}</fieldset>`;
  if(s.how==="mats")return`<fieldset><legend>Notes and materials in ${m.name}</legend>${m.mats.map(x=>matRow("mats",x,s.mats.includes(x.id))).join("")}</fieldset>`;
  if(s.how==="dates"){const r=inRange(s),lastD=m.mats.map(x=>x.date).sort().at(-1),P=[["Last 7 days",add(TODAY,-6)],["Last 14 days",add(TODAY,-13)],["Last 30 days",add(TODAY,-29)]];
    return`<div style="display:flex;flex-direction:column;gap:14px"><div class="opts" id="presets">${P.map(([l,f],i)=>`<label class="opt"><input type="radio" name="preset" data-k="preset${i}" value="${f}" ${s.from===f&&s.to===TODAY?"checked":""}><span>${l}</span></label>`).join("")}</div>
    <div><div id="tlw">${timeline(s)}</div><p class="cap">Drag across the days, or move either end. Each dot is a note or material.</p></div>
    <div class="dates"><label>From<input type="date" id="dfrom" data-k="dfrom" max="${TODAY}" value="${s.from}"></label><label>To<input type="date" id="dto" data-k="dto" max="${TODAY}" value="${s.to}"></label></div>
    <div id="rlist">${s.from>s.to?`<div class="banner warn" role="alert">${ic("alert")}<span>The start date is after the end date.</span><div class="end"><button class="ghost" data-act="swapDates">Swap them</button></div></div>`:r.length?`<fieldset><legend>${n(r.length,"material")} from ${span(s.from,s.to)}</legend>${r.map(x=>matRow("range",x,!s.skip.includes(x.id))).join("")}</fieldset>`:`<div class="banner">${ic("info")}<span><b>Nothing in ${m.name} from ${span(s.from,s.to)}.</b> The latest material is from ${day(lastD)}.</span><div class="end"><button class="ghost" data-act="latest">Show ${span(add(lastD,-6),lastD)}</button></div></div>`}</div></div>`}
  const all=cardIds(U.subject),due=dueIds(U.subject),ids=cardPool(s),sel=cardSel(s);
  if(!all.length)return`<div class="banner">${ic("info")}<span><b>No flashcards in ${m.name} yet.</b> You can still make a quiz from its topics or notes.</span><div class="end"><button class="ghost" data-act="how" data-v="topics">Use topics</button></div></div>`;
  return`<div class="opts">${radio("due",[["1",`Due now (${due.length})`],["0",`All cards (${all.length})`]],s.due?1:0)}</div>
  ${sel.length?`<section style="display:flex;flex-direction:column;gap:10px"><div><h2 class="lab" style="padding:0">How a card becomes a question</h2><p class="t3">The front becomes the question. The back becomes the right answer.</p></div>${pair(QZ.find(U.subject,sel[0]),"plan",false)}</section>`:""}
  ${ids.length?`<fieldset><legend>Cards to use</legend>${ids.map(i=>{const q=QZ.find(U.subject,i);return pickRow("cards",i,sel.includes(i),"",q.q,`<span class="link-a">${esc(q.opts[q.ans])}</span> · ${esc(bare(mat(q.mat)))}`,due.includes(i)?"Due":"")}).join("")}</fieldset>`:`<div class="banner">${ic("ok")}<span><b>No cards are due.</b> Use all cards instead.</span></div>`}`}
function panel(s){const sc=scopeOf(s),p=pool(sc),cards=s.how==="cards",k=supports(s),c=counts(p),t=p.length;
  const what=cards?n(cardSel(s).length,"flashcard"):s.how==="topics"?(s.topics.join(", ")||"No topics"):s.how==="dates"?`${s.from>s.to?"Check the dates":span(s.from,s.to)} · ${n(sc.mats.length,"material")}`:sc.mats.map(i=>bare(mat(i))).join(", ")||"No materials";
  return`<div><h2>Selected</h2><p class="t3">${esc(what)}</p></div>
  <div>${cards?`<div class="big num">${n(k,"question")}</div><p class="t3">One from each card.</p>`:`<div class="big num">${t?`Up to ${k}`:"0"}</div><p class="t3">${t?`question${k===1?"":"s"} at this level`:"questions possible"}</p>${t?`<div class="lv" aria-hidden="true">${c.map((x,i)=>x?`<i class="lv${i+1}" style="flex:${x}"></i>`:"").join("")}</div><div class="key">${c.map((x,i)=>`<span><i class="lv${i+1}"></i>${x} ${LV[i+1].toLowerCase()}</span>`).join("")}</div>`:""}`}</div>
  ${cards?"":`<fieldset><legend>Level</legend><div class="opts">${radio("level",[["easy","Easy"],["mix","Mixed"],["hard","Hard"]],s.level)}</div><p class="cap" style="padding-top:6px">${s.level==="mix"?"Easy and medium. ":""}You can change this later.</p></fieldset>
  <div><span class="lab" id="cl">How many</span><div class="count" role="group" aria-labelledby="cl"><button data-act="cnt" data-v="-1" data-k="cntm" aria-label="Fewer" ${wanted(s)<2?"disabled":""}>${ic("minus")}</button><b class="num" role="status">${wanted(s)}</b><button data-act="cnt" data-v="1" data-k="cntp" aria-label="More" ${wanted(s)>=20?"disabled":""}>${ic("plus")}</button></div></div>`}`}
function srcDock(s){const k=supports(s),w=wanted(s),cards=s.how==="cards",short=k<w,dr=U.items.length;
  const none=cards?(cardIds(U.subject).length?"Choose at least one card.":"No flashcards to use yet."):s.how==="dates"&&s.from<=s.to&&!inRange(s).length?"No materials in these dates.":!scopeOf(s).mats.length?(s.how==="topics"&&s.topics.length?`Nothing covers ${list(s.topics)} yet. Add a note first.`:s.how==="topics"?"Choose at least one topic.":s.how==="dates"&&s.from>s.to?"Check the dates.":"Choose at least one material."):`No ${s.level==="mix"?"":s.level+" "}questions fit this. Try another level.`;
  return`<span class="t3" role="status">${!k?none:short?`<span style="color:var(--amber)">Not enough here for ${w}. It supports ${k}.</span>`:cards?"AI adds the wrong answers. You can change them.":"Nothing is read until you allow it."}</span>${dr?`<button class="ghost lg" style="margin-left:auto" data-act="step" data-v="1">Back to questions</button>`:""}<button class="btn lg" ${dr?'style="margin-left:0"':""} data-act="make" data-k="make" ${k?"":"disabled"}>${!k?"Make questions":short?`Make ${k} instead`:cards?`Turn ${n(k,"card")} into questions`:`Make ${n(w,"question")}`}</button>`}
