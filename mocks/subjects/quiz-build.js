"use strict";
const notice=()=>U.note?`<div class="banner" id="note">${ic("info")}<span>${esc(U.note)}</span><div class="end"><button class="ghost" data-act="noteOff">OK</button></div></div>`:"";

const V={
source(){const s=U.src,m=M();
  return`<main class="sheet"><div class="page" style="min-height:calc(100% - 65px)">${head("New quiz","",`<label class="switch"><span class="dot" style="background:${COLOR[m.color]}"></span><span class="sr">Subject</span><select id="subj" data-k="subj">${Object.entries(SUBJECTS).map(([k,x])=>`<option value="${k}" ${k===U.subject?"selected":""}>${x.name}</option>`).join("")}</select></label>`)}
  <div class="pad">${notice()}<div class="srcgrid"><div class="picker"><fieldset><legend>What should it cover?</legend><div class="tabs">${radio("how",Object.entries(HOW).map(([k,[i,l]])=>[k,l,i]),s.how)}</div></fieldset>${picker(s)}</div><aside class="panel" id="panel" aria-label="Your quiz">${panel(s)}</aside></div></div></div>
  <div class="dock" id="sdock">${srcDock(s)}</div></main>`},

gen(){const g=U.g,cards=U.src.how==="cards",total=g.steps.length;
  const err=`<div class="banner err" role="alert">${ic("alert")}<span><b>${g.where==="agent"?"Your agent didn’t answer.":"The model on this device stopped."}</b> Nothing was added. Your choices are still here.</span><div class="end"><button class="ghost" data-act="cancelGen">Change source</button><button class="btn" data-act="retry" data-k="retry">Try again</button></div></div>`;
  const bar=`<span role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${g.step}" class="bar" style="margin:0"><i style="width:${100*g.step/total}%"></i></span>`;
  if(cards){const done=g.step>=total;return`<main class="sheet"><div class="page" style="min-height:calc(100% - 65px)">${head(done?"Your cards are now questions":"Turning cards into questions",M().name)}<div class="pad">${g.fail?err:`<p>The front becomes the question. The back becomes the right answer. AI adds three wrong ones.</p>${done?"":bar}`}
   <div class="pairs">${g.items.map((q,i)=>`<div id="p${i}" class="${i===g.step-1&&!g.fail?"fresh":""}">${pair(q,i<g.step?"done":i===g.step&&!g.fail?"now":"plan")}</div>`).join("")}</div></div></div>
   <div class="dock"><span class="t3" role="status">${done?"The card and the question stay linked. Your cards are unchanged.":`${g.step} of ${total} done. Nothing is saved.`}</span>${done?`<button class="btn lg" data-act="toDrafts" data-k="go">See ${n(total,"question")}</button>`:g.fail?"":`<button class="ghost lg" style="margin-left:auto" data-act="cancelGen" data-k="cancel">Cancel</button>`}</div></main>`}
  return`<main class="sheet"><div class="page">${head("Making questions",M().name)}<div class="pad"><div class="fin">${g.fail?err:`<p>${g.where==="agent"?"Your agent is reading the materials you allowed.":"Reading on this device. Nothing leaves it."} Nothing is saved until you finish.</p>${bar}
  <ul class="steps">${g.steps.map((t,i)=>`<li class="${i<g.step?"d":i===g.step?"n":""}">${i<g.step?ic("ok"):i===g.step?'<i class="spin"></i>':'<i class="todo"></i>'}${esc(t)}</li>`).join("")}</ul><div><button class="ghost" data-act="cancelGen" data-k="cancel">Cancel</button></div>`}</div></div></div></main>`},

drafts(){const a=live(),k=a.length,p=U.prop,ops=p?p.ops.filter(x=>!x.off).length:0,dis=p||U.ed?"disabled":"",u=U.undo.at(-1);
  const adds=p?p.ops.filter(x=>!x.uid):[];
  return`<main class="sheet split"><div class="dcol" id="dcol">${head(U.edit?"Edit quiz":"Your questions",`${n(a.length,"question")}${a.length?` · ${mixText(a)}`:""}`)}
  <div class="pad">${notice()}
  <div class="tbar"><details class="pop" id="shuf" ${dis?'aria-disabled="true"':""}><summary class="ghost" data-k="shuf" ${dis?'tabindex="-1"':""}>${ic("shuffle")}Shuffle</summary><div>
    <button class="ghost" data-act="shufQ">Shuffle question order</button><button class="ghost" data-act="shufA">Shuffle answer order</button><hr>
    <label><input type="checkbox" name="setQ" ${U.set.shuffleQuestions?"checked":""}>New question order on every attempt</label><label><input type="checkbox" name="setA" ${U.set.shuffleAnswers?"checked":""}>New answer order on every attempt</label></div></details>
   <button class="ghost" data-act="levels" data-k="levels" ${dis||(a.length?"":"disabled")}>${ic("level")}Set levels</button>
   <button class="ghost openchat" data-act="chat" data-k="chat">${ic("chat")}<span><span class="wd">Change with chat</span><span class="nw">Chat</span></span></button>
   <div class="end"><button class="ghost" data-act="undo" data-k="undo" ${u&&!dis?"":"disabled"} aria-label="Undo${u?": "+esc(u.label):""}">${ic("undo")}<span class="wd">Undo</span></button></div></div>
  ${p?`<div class="banner pbar" role="region" aria-label="Proposed changes"><span><b>${n(p.ops.length,"proposed change")}.</b> Nothing has changed yet.</span><div class="end"><button class="ghost" data-act="discard">Discard</button></div></div>`
   :U.marks.q||U.marks.a?`<div class="banner">${ic("shuffle")}<span>${U.marks.q?"Questions are in a new order.":"Answers are in a new order. The right answers moved with them."}</span></div>`
   :U.where&&k&&!U.ed?`<div class="banner">${ic("info")}<span>AI can be wrong. Edit, swap or remove anything that looks off.</span></div>`:""}
  ${a.length||adds.length?`<ol style="display:flex;flex-direction:column;gap:12px" id="dl">${a.map(card).join("")}${adds.map(addCard).join("")}</ol>`:`<div class="empty">No questions left. <button class="lnk" data-act="undo">Undo</button> or go back to the source.</div>`}</div>
  <div class="dock"><span class="t3" role="status">${p?"Your questions stay as they are until you apply.":"Nothing is saved until you finish."}</span>${p?`<button class="btn lg" data-act="apply" data-k="apply" ${ops?"":"disabled"}>Apply ${n(ops,"change")}</button>`:`<button class="btn lg" data-act="toFinish" data-k="fin" ${k&&!dis?"":"disabled"}>Continue${k?` with ${n(k,"question")}`:""}</button>`}</div></div>${chatPanel()}</main>`},

finish(){const f=U.f,k=U.items,T=f.mode,bad=timerErr();
  const vals=T==="total"?[["180","3 min"],["300","5 min"],["600","10 min"]]:[["30","30 s"],["45","45 s"],["60","60 s"]];
  return`<main class="sheet"><div class="page" style="min-height:calc(100% - 65px)">${head(U.edit?"Save your quiz":"Name and set up",`${n(k.length,"question")} · ${mixText(k)} · ${M().name}`)}<div class="pad"><div class="fin">
  <div><label class="lab" for="title">Quiz name</label><input class="txt w" id="title" data-k="title" maxlength="80" value="${esc(f.title)}" aria-describedby="terr"><p class="err-t" id="terr" role="alert"></p></div>
  <fieldset><legend>Timer</legend><div class="opts">${radio("tmode",[["off","Off"],["total","Whole quiz"],["perQuestion","Per question"]],T)}</div>
   ${T==="off"?"":`<div class="opts" style="padding-top:10px">${radio("tval",[...vals,["custom","Custom"]],f[T].v)}</div>${f[T].v==="custom"?`<div class="cust"><input class="txt" type="number" inputmode="decimal" id="tcust" data-k="tcust" min="${T==="total"?.5:5}" max="${T==="total"?180:600}" step="${T==="total"?.5:5}" value="${esc(f[T].c)}" aria-label="${T==="total"?"Minutes for the whole quiz":"Seconds for each question"}"><span class="t3">${T==="total"?"minutes":"seconds"}</span></div>`:""}<p id="tnote" role="status" class="${bad?"err-t":"cap"}" style="padding-top:8px">${bad||timerNote()}</p>`}</fieldset>
  <fieldset><legend>Show the right answer</legend><div class="opts">${radio("fb",[["each","After each question"],["end","At the end"]],U.set.feedback)}</div></fieldset>
  <fieldset><legend>On every attempt</legend><label class="pick"><input type="checkbox" name="setQ" data-k="setQ" ${U.set.shuffleQuestions?"checked":""}><span class="g">Shuffle questions</span></label><label class="pick"><input type="checkbox" name="setA" data-k="setA" ${U.set.shuffleAnswers?"checked":""}><span class="g">Shuffle answers</span></label></fieldset>
  ${U.edit?`<fieldset><legend>Save as</legend><div class="opts">${radio("as",[["same","Update this quiz"],["copy","New copy"]],f.as)}</div><p class="cap" style="padding-top:8px">${f.as==="same"?"Past results keep the questions you answered then.":"The original quiz stays as it is."}</p></fieldset>`:""}
  </div></div></div><div class="dock"><span class="t3"></span><button class="ghost lg" style="margin-left:auto" data-act="saveLater" data-k="later">Save for later</button><button class="btn lg" style="margin-left:0" data-act="start" data-k="start">Save and start now</button></div></main>`}
};
function timerSecs(){const f=U.f;if(f.mode==="off")return 0;const x=f[f.mode];return x.v==="custom"?Math.round((f.mode==="total"?60:1)*parseFloat(x.c)):+x.v}
function timerErr(){const f=U.f,s=timerSecs();if(f.mode==="off")return"";if(f.mode==="total")return s>=30&&s<=10800?"":"Enter 0.5 to 180 minutes.";return s>=5&&s<=600?"":"Enter 5 to 600 seconds."}
const dur=s=>s<60?`${s} seconds`:`${Math.floor(s/60)} min${s%60?` ${s%60} s`:""}`;
function timerNote(){const k=U.items.length,s=timerSecs();return U.f.mode==="total"?`About ${dur(Math.round(s/k))} for each question.`:`At most ${dur(s*k)} in total.`}

function card(x,i){const p=U.prop?.ops.find(o=>o.uid===x.uid),dis=U.prop||U.ed?"disabled":"",N=live().length,wq=U.marks.q?.[x.uid],wa=U.marks.a?.[x.uid];
  const hd=`<div class="hd1"><span class="no num">${i+1}</span>${wq&&wq!==i+1?`<span class="was">was ${wq}</span>`:""}`;
  if(U.ed?.uid===x.uid)return`<li class="sug" data-uid="${x.uid}">${hd}<span class="cap">Editing</span></div>${editForm(U.ed)}${passage(x)}</li>`;
  if(p)return`<li class="sug" data-uid="${x.uid}">${hd}<label class="use" style="margin-left:auto"><input type="checkbox" name="use" data-k="use${x.uid}" value="${U.prop.ops.indexOf(p)}" ${p.off?"":"checked"}>Use this change</label></div>
   <div class="chg ${p.off?"off":""} ${p.to?"":"gone"}"><div class="old"><small class="h">Now · ${LV[x.level]} · ${esc(x.topic)}</small><div>${esc(x.q)}</div><div class="t3">Answer: ${esc(x.opts[x.ans])}</div></div>
   <div class="new">${p.to?`${newHead(p.to,x)}<div class="q" style="margin-bottom:8px">${esc(p.to.q)}</div>${optList(p.to)}<div style="padding-top:6px">${srcBtn(p.to,"op"+U.prop.ops.indexOf(p))}</div>`:`<b style="font-weight:500">Remove this question</b>`}</div>${p.to&&(x.card||hasCard(x))&&!hasCard(p.to)?`<p class="cap" style="padding:0">The new question has no flashcard. Your card stays as it is.</p>`:""}</div></li>`;
  return`<li class="sug" data-uid="${x.uid}">${hd}
   <label class="sr" for="l${x.uid}">Level of question ${i+1}</label><select class="lvl" id="l${x.uid}" data-k="l${x.uid}" name="lvl" data-uid="${x.uid}" ${dis}>${[1,2,3].map(l=>`<option value="${l}" ${l===x.level?"selected":""}>${LV[l]}</option>`).join("")}</select><span class="cap tp">${esc(x.topic)}</span>
   ${hasCard(x)?`<button class="lnk" data-act="cardOf" data-v="${x.uid}" data-k="cd${x.uid}">${ic("cards")}${x.card?"From your flashcard":"You have this flashcard"}</button>`:""}
   <span class="mv"><button class="icb grip" data-drag="${x.uid}" tabindex="-1" aria-hidden="true" ${dis}>${ic("grip")}</button><button class="icb" data-act="up" data-v="${x.uid}" data-k="up${x.uid}" aria-label="Move question ${i+1} up" ${dis||(i?"":"disabled")}>${ic("up")}</button><button class="icb" data-act="down" data-v="${x.uid}" data-k="dn${x.uid}" aria-label="Move question ${i+1} down" ${dis||(i<N-1?"":"disabled")}>${ic("down")}</button></span></div>
   <div class="q">${esc(x.q)}</div>${optList(x,{was:wa})}
   <details class="why" data-uid="${x.uid}" ${U.open.includes(x.uid)?"open":""}><summary>Why, and the source text</summary><div><p>${esc(x.why)}</p>${passage(x)}</div></details>
   <div class="top">${srcBtn(x,x.uid)}<div class="acts"><button class="ghost" data-act="rm" data-v="${x.uid}" data-k="rm${x.uid}" ${dis}>Remove</button><button class="ghost" data-act="swap" data-v="${x.uid}" data-k="sw${x.uid}" ${dis}>Swap</button><button class="ghost" data-act="edit" data-v="${x.uid}" data-k="ed${x.uid}" ${dis}>Edit</button></div></div></li>`}
const newHead=(q,x)=>`<small class="h"><span style="color:var(--blue);font-weight:500">Proposed</span> ${x&&x.level!==q.level?`${LV[x.level]} → <b style="font-weight:500;color:var(--t1)">${LV[q.level]}</b>`:LV[q.level]} · ${x&&x.topic!==q.topic?`${esc(x.topic)} → `:""}${esc(q.topic)}</small>`;
const addCard=o=>{const j=U.prop.ops.indexOf(o);return`<li class="sug"><div class="hd1"><span class="no">New</span><label class="use" style="margin-left:auto"><input type="checkbox" name="use" data-k="usen${j}" value="${j}" ${o.off?"":"checked"}>Use this change</label></div><div class="chg ${o.off?"off":""}"><div class="new">${newHead(o.to)}<div class="q" style="margin-bottom:8px">${esc(o.to.q)}</div>${optList(o.to)}<div style="padding-top:6px">${srcBtn(o.to,"op"+j)}</div></div></div></li>`};
function editForm(e){const f=(k,l)=>`<label class="f">${l}<textarea rows="2" data-ed="${k}" data-k="e${k}">${esc(e.x[k])}</textarea></label>`;
  return`<div class="ed">${f("q","Question")}<fieldset><legend class="sr">Answers</legend><span class="cap">Mark the right answer</span>${e.x.opts.map((o,j)=>`<div class="o" style="margin-top:6px"><input type="radio" name="edAns" value="${j}" ${e.x.ans===j?"checked":""} aria-label="${L(j)} is right"><input type="text" data-ed="opt${j}" value="${esc(o)}" aria-label="Answer ${L(j)}"></div>`).join("")}</fieldset>${f("why","Explanation")}
  <p role="alert" id="edErr" class="err-t"></p><div class="foot"><div class="r"><button class="ghost" data-act="edCancel">Cancel</button><button class="btn" data-act="edSave">Save</button></div></div></div>`}

const SUGG=["Make these harder","Less recall, more why","Mix 2 easy, 2 hard"];
function sugg(){const t=U.scope.mats.map(mat).find(m=>m.kind==="link")||mat(U.scope.mats[0]);return[...SUGG,...(U.subject==="biology"?["More about the Krebs cycle"]:t?[`More about ${live()[0]?.topic||M().topics[0]}`]:[])]}
function chatPanel(){const c=U.chat;
  const m=(x,i)=>x.me?`<div class="msg me">${esc(x.text)}</div>`:`<div class="msg"><p>${x.html}</p>${x.list?`<ul>${x.list.map(t=>`<li>${esc(t)}</li>`).join("")}</ul>`:""}${status(x)}${x.chips&&i===c.log.length-1&&!c.busy?`<div class="chips">${x.chips.map(([t,a,v])=>`<button class="ghost" data-act="${a||"say"}" data-v="${esc(v??t)}">${esc(t)}</button>`).join("")}</div>`:""}</div>`;
  const status=x=>{if(!x.pid)return"";const top=U.undo.at(-1);
    if(U.prop?.id===x.pid)return`<div class="chips"><button class="ghost" data-act="see">See changes</button><button class="ghost" data-act="discard">Discard</button><button class="ghost" style="color:var(--t1)" data-act="apply">Apply</button></div>`;
    return`<div class="chips"><span class="st ${x.state==="Applied"?"ok":""}">${x.state||"Not applied"}</span>${x.state==="Applied"&&top?.pid===x.pid?`<button class="lnk" data-act="undo">Undo</button>`:""}</div>`};
  return`<section class="chat ${U.chatOpen?"open":""}" id="chat" aria-labelledby="ct" ${narrow()?'role="dialog" aria-modal="true"':""}><header><div><h2 id="ct">Change with chat</h2><p class="cap">${U.where==="agent"?"Goes to your agent’s provider. Reads only this quiz’s source.":U.where?"Runs on this device. Reads only this quiz’s source.":"It asks before reading your notes."}</p></div><button class="icb" data-act="chat" aria-label="Close chat">${ic("x")}</button></header>
  <div class="log" id="log" role="log" aria-label="Chat" tabindex="0">${c.log.length?c.log.map(m).join(""):`<div class="msg"><p>Tell me what to change. I’ll show it on the questions first, and you decide.</p></div>`}${c.busy?`<div class="msg t3" style="flex-direction:row;align-items:center"><i class="spin"></i>Looking through your source…</div>`:""}</div>
  <div class="cbox">${c.log.length&&(c.log.at(-1).chips||U.prop)?"":`<div class="chips">${sugg().map(t=>`<button class="ghost" data-act="say" data-v="${esc(t)}" ${c.busy||U.ed?"disabled":""}>${esc(t)}</button>`).join("")}</div>`}
  <div class="cin"><textarea id="cin" data-k="cin" rows="1" placeholder="Ask for a change" aria-label="Ask for a change" ${U.ed?"disabled":""}>${esc(c.text)}</textarea>${c.busy?`<button class="ghost" data-act="stopChat" data-k="send">Stop</button>`:`<button class="ghost" data-act="send" data-k="send" ${U.ed?"disabled":""}>Send</button>`}</div></div></section>`}

/* ---------- Render ---------- */
function render(focus){
  const app=$("#app"),k=document.activeElement?.dataset?.k,sel=document.activeElement?.selectionStart,sc=($("#dcol")||$(".sheet"))?.scrollTop||0,view=app.dataset.v;
  app.dataset.v=U.view;app.innerHTML=side()+V[U.view]();
  document.title=`${U.edit?"Edit quiz":"New quiz"} · ${M().name} · Orbyn Notes (Planned mock)`;
  const el=$("#dcol")||$(".sheet");if(view===U.view&&!focus)el.scrollTop=sc;
  const log=$("#log");if(log)log.scrollTop=log.scrollHeight;
  const sheet=U.view==="drafts"&&U.chatOpen&&narrow();if(sheet){$("#dcol").inert=$("#side").inert=true;$(".strip").inert=true;$("#scrim").classList.add("open")}else $(".strip").inert=false;
  if(focus)$("h1")?.focus({preventScroll:true});
  else if(k){const t=document.querySelector(`[data-k="${CSS.escape(k)}"]`);if(t&&!t.disabled){t.focus({preventScroll:true});if(sel!=null&&t.setSelectionRange&&t.type!=="number")try{t.setSelectionRange(sel,sel)}catch{}}}
  save()}
const save=()=>store.set(U);
const show=(view,extra)=>{toast("");Object.assign(U,{view},extra);render(true)};
/* Refresh parts of the source step without rebuilding a control that is being used */
function patch(ids){const t=document.createElement("div");t.innerHTML=V[U.view]();for(const i of ids){const a=$("#"+i),b=t.querySelector("#"+i);if(a&&b){a.innerHTML=b.innerHTML;a.className=b.className}}save()}
const focusK=k=>document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({preventScroll:true});
/* Slide each draft from where it was to where it is now */
function flip(change){const was=new Map($$("#dl>[data-uid]").map(e=>[e.dataset.uid,e.getBoundingClientRect().top]));change();render();
  if(matchMedia("(prefers-reduced-motion:reduce)").matches)return;
  for(const e of $$("#dl>[data-uid]")){const a=was.get(e.dataset.uid);if(a==null)continue;const d=a-e.getBoundingClientRect().top;if(Math.abs(d)>1)e.animate([{transform:`translateY(${d}px)`},{transform:"none"}],{duration:380,easing:"cubic-bezier(.2,.8,.2,1)"})}}

/* ---------- Making drafts (simulated) ---------- */
function startGen(where){clearTimeout(genT);const s=U.src,items=choose(s).map(copy),cards=s.how==="cards",sc=scopeOf(s);
  const steps=cards?items.map(q=>q.qid):[...sc.mats.map(i=>`Read ${mat(i).name}`),`Write ${n(items.length,"question")}`,"Match each one to its source"];
  U.pend={scope:sc,items,cards};show("gen",{g:{where,step:0,fail:false,items,steps}});say("Making questions");
  const failAt=$("#failNext").checked?1:-1;
  const tick=()=>{if(U.view!=="gen")return;if(U.g.step===failAt){$("#failNext").checked=false;U.g.fail=true;render();say("That did not work. Nothing was added.");return}
    U.g.step++;if(U.g.step<steps.length||cards){render();if(cards)$("#p"+(U.g.step-1))?.scrollIntoView({block:"nearest",behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"});if(U.g.step<steps.length)genT=setTimeout(tick,cards?1000:U.g.step<sc.mats.length?550:1000);else{say(`${n(items.length,"question")} ready`);focusK("go")}}
    else toDrafts()};
  genT=setTimeout(tick,900)}
function toDrafts(){const p=U.pend;Object.assign(U,{scope:p.scope,where:U.g.where,items:p.items.map(q=>draft(q,p.cards)),undo:[],marks:{q:null,a:null},prop:null,ed:null,open:[],chat:{log:[],text:"",busy:false},chatOpen:false,pend:null,f:null,note:null});show("drafts");say(`${n(U.items.length,"question")} ready`)}

/* ---------- Finding other questions. Only what the source supports ---------- */
const used=()=>new Set(live().map(x=>x.qid));
function finder(sc=U.scope){const taken=used();return{left:()=>pool(sc).filter(q=>!taken.has(q.qid)),
  take(x,ok,rank=()=>0){const c=pool(sc).filter(q=>!taken.has(q.qid)&&ok(q)).sort((a,b)=>rank(a)-rank(b)||(b.topic===x?.topic)-(a.topic===x?.topic)||(b.mat===x?.mat)-(a.mat===x?.mat))[0];if(c)taken.add(c.qid);return c}}}
const isWhy=q=>q.level===3||/^(why|what drives|how do )/i.test(q.q);
const STOP=new Set("the a an of and in on for to with about my this that some any please questions question cycle topic stuff things it is are more".split(" "));
const stem=w=>w.length>3?w.replace(/(ies|es|s)$/,""):w;
function matcher(term){const w=term.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x=>x&&!STOP.has(x)).map(stem);if(!w.length)return null;
  return q=>{const t=[q.q,q.opts[q.ans],q.passage,q.topic,SUBJECTS[U.subject].mats.find(m=>m.id===q.mat).name].join(" ").toLowerCase();return w.every(x=>t.includes(x))}}

/* ---------- Proposals. Nothing here touches the drafts until Apply ---------- */
function propose(ops,html,o={}){const id="p"+(U.uid++);closeProp("Replaced, not applied");U.prop={id,ops,label:o.label||"changes"};if(o.chat!==false)reply(html,{pid:id,list:o.list});say(`${n(ops.length,"proposed change")}. Nothing has changed yet.`);return id}
function closeProp(state){if(!U.prop)return;const m=U.chat.log.find(x=>x.pid===U.prop.id);if(m)m.state=state;U.prop=null}
function reply(html,o={}){U.chat.log.push({html,...o})}
const nums=a=>a.map(x=>numOf(x.uid)).sort((x,y)=>x-y),Qs=a=>`question${a.length===1?"":"s"} ${list(nums(a))}`;

/* Change level of each target. want: "up", "down" or 1|2|3 */
function planLevel(targets,want){const f=finder(),ops=[],same=[],none=[];
  for(const x of targets){if(want==="up"&&x.level===3||want==="down"&&x.level===1||want===x.level){same.push(x);continue}
    const ok=q=>q.topic===x.topic&&(want==="up"?q.level>x.level:want==="down"?q.level<x.level:q.level===want);
    const to=f.take(x,ok,q=>want==="up"?3-q.level:want==="down"?Math.abs(x.level-1-q.level):0);to?ops.push({uid:x.uid,to}):none.push(x)}
  return{ops,same,none}}
function doLevel(targets,want,chat=true){const w=want==="up"?"harder":want==="down"?"easier":LV[want].toLowerCase(),{ops,same,none}=planLevel(targets,want),notes=[];
  if(same.length)notes.push(`${cap(Qs(same))} ${same.length>1?"stay":"stays"}: already ${want==="up"?"hard":want==="down"?"easy":w}.`);
  if(none.length)notes.push(`${cap(Qs(none))} ${none.length>1?"stay":"stays"}: your source has no other ${w} question on ${list([...new Set(none.map(x=>esc(x.topic)))])}.`);
  if(!ops.length){const t=`I didn’t change anything.`;chat?reply(t,{list:notes,chips:[["Show the level mix","levels",""],["What can you do?"]]}):toast(esc(notes.join(" ")));return}
  propose(ops,`I found ${n(ops.length,`${w} question`)} to replace ${Qs(ops.map(o=>live().find(x=>x.uid===o.uid)))}.`,{list:notes,label:`${w} questions`,chat})}
const cap=s=>s[0].toUpperCase()+s.slice(1);
function doMix(e,m,h,chat=true){const want=[e,m,h],f=finder(),a=live(),keep=new Set,got=[0,0,0];
  for(const x of a)if(got[x.level-1]<want[x.level-1]){keep.add(x.uid);got[x.level-1]++}
  const rest=a.filter(x=>!keep.has(x.uid)),ops=[];
  for(let l=3;l>=1;l--)while(got[l-1]<want[l-1]){const x=rest[0],to=f.take(x,q=>q.level===l);if(!to)break;got[l-1]++;ops.push(x?{uid:rest.shift().uid,to}:{uid:null,to})}
  for(const x of rest)ops.push({uid:x.uid,to:null});
  const miss=[2,1,0].filter(i=>got[i]<want[i]).map(i=>`Your source has only ${got[i]} ${LV[i+1].toLowerCase()} question${got[i]===1?"":"s"}, not ${want[i]}.`);
  const total=got.reduce((x,y)=>x+y,0);
  if(!total||!ops.length){const t=total&&!miss.length?`You already have ${mixText(a)}. I didn’t change anything.`:"I didn’t change anything.";chat?reply(t,{list:miss,chips:[["Make these harder"],["What can you do?"]]}):toast(esc([t,...miss].join(" ")));return}
  const res=got.map((c,i)=>c?`${c} ${LV[i+1].toLowerCase()}`:"").filter(Boolean).join(", ");
  propose(ops,`This would give you ${n(total,"question")}: ${res}.`,{list:[...miss,...(rest.length?[`${n(rest.length,"question")} would be removed.`]:[])],label:"level mix",chat})}
function doAbout(term,targets,o){const has=matcher(term),T=esc(o.show||term);if(!has)return unsure();
  const a=live(),non=a.filter(x=>!has(x)),lv=q=>o.up?q.level>1:o.down?q.level===1:true,f=finder(),avail=f.left().filter(q=>has(q)&&lv(q));
  if(!avail.length){const outside=B().filter(q=>has(q)&&lv(q)&&!inScope(U.scope,q)),here=a.filter(has);
    if(outside.length){const ms=[...new Set(outside.map(q=>q.mat))].slice(0,2);return reply(`Nothing changed. Your source has no ${here.length?"more ":""}${o.up?"harder ":o.down?"easier ":""}questions about ${T}. ${esc(list(ms.map(i=>mat(i).name)))} in ${M().name} ${ms.length>1?"do":"does"}, but you haven’t let me read ${ms.length>1?"them":"it"}.`,{chips:[["Add to this quiz’s source","addMat",JSON.stringify({ms,t:o.raw})],["Leave it","say","Leave it as it is"]]})}
    if(here.length)return reply(`Nothing changed. ${cap(Qs(here))} ${here.length>1?"are":"is"} already about ${T}, and your source has no ${o.up?"harder ones":o.down?"easier ones":"others"}.`,{chips:[["Less recall, more why"],["What can you do?"]]});
    return reply(`Nothing changed. None of your ${M().name} materials here mention ${T}, so I can’t write about it from your notes.`,{chips:[["What can you do?"]]})}
  let slots=targets||(o.only?non:[...non].reverse().slice(0,Math.max(1,Math.ceil(non.length/2))));const ops=[],stay=[];
  for(const x of slots){const to=f.take(x,q=>has(q)&&lv(q),q=>o.up?3-q.level:Math.abs(q.level-x.level));to?ops.push({uid:x.uid,to}):o.only&&!targets?ops.push({uid:x.uid,to:null}):stay.push(x)}
  if(!slots.length)for(let i=0;i<2;i++){const to=f.take(null,q=>has(q)&&lv(q));if(to)ops.push({uid:null,to})}
  const rm=ops.filter(x=>!x.to).length,k=ops.length-rm;
  propose(ops,`I found ${n(k,`${o.up?"harder":o.down?"easier":"more"} question`)} about ${T}${slots.length?"":" to add"}.`,{list:[...(rm?[`Your source has no more after that, so ${n(rm,"question")} would be removed.`]:[]),...(stay.length?[targets?`${cap(Qs(stay))} ${stay.length>1?"stay":"stays"}: that is all your source has.`:"That is all your source has on this."]:[])],label:"questions about "+(o.show||term)})}
function doLess(term,show){const has=matcher(term),T=esc(show||term);if(!has)return unsure();const hit=live().filter(has);
  if(!hit.length)return reply(`None of these questions are about ${T}, so there is nothing to change.`,{chips:[["Make these harder"],["What can you do?"]]});
  const f=finder(),ops=hit.map(x=>({uid:x.uid,to:f.take(x,q=>!has(q),q=>Math.abs(q.level-x.level))||null})),rm=ops.filter(o=>!o.to).length;
  propose(ops,`${cap(Qs(hit))} ${hit.length>1?"are":"is"} about ${T}. I would change ${hit.length>1?"them":"it"}.`,{list:rm?[`Your source has too few others, so ${n(rm,"question")} would be removed.`]:[],label:"fewer about "+(show||term)})}
function doWhy(targets){const f=finder(),t=targets.filter(x=>!isWhy(x)).sort((x,y)=>x.level-y.level),already=targets.length-t.length,ops=[],none=[];
  for(const x of t){const to=f.take(x,q=>isWhy(q)&&q.level>=x.level,q=>q.level===2?0:1);to?ops.push({uid:x.uid,to}):none.push(x)}
  if(!ops.length)return reply("I didn’t change anything.",{list:[none.length?"Your source has no more “why” questions.":"These already ask why or how."],chips:[["Make these harder"],["What can you do?"]]});
  propose(ops,`I found ${n(ops.length,"question")} that ask${ops.length===1?"s":""} why or how, to replace recall ones.`,{list:[...(already?[`${n(already,"question")} already ask${already===1?"s":""} why or how.`]:[]),...(none.length?[`${cap(Qs(none))} ${none.length>1?"stay":"stays"}: your source has no more of these.`]:[])],label:"more why questions"})}
function doAdd(k,o={}){const f=finder(),ops=[];for(let i=0;i<k;i++){const to=f.take(null,q=>o.up?q.level===3:o.down?q.level===1:true,q=>Math.abs(q.level-2));if(!to)break;ops.push({uid:null,to})}
  if(!ops.length)return reply(`Nothing changed. Your source has no other ${o.up?"hard ":o.down?"easy ":""}questions.`,{chips:[["What can you do?"]]});
  propose(ops,`I found ${n(ops.length,`more ${o.up?"hard ":o.down?"easy ":""}question`)} to add.`,{list:ops.length<k?[`You asked for ${k}. That is all your source has.`]:[],label:"more questions"})}
function doSwap(targets){const f=finder(),ops=[],none=[];for(const x of targets){const to=f.take(x,q=>q.topic===x.topic,q=>Math.abs(q.level-x.level));to?ops.push({uid:x.uid,to}):none.push(x)}
  if(!ops.length)return reply(`Nothing changed. Your source has no other question on ${esc(list([...new Set(targets.map(x=>x.topic))]))}.`,{chips:[["What can you do?"]]});
  propose(ops,`I found ${ops.length===1?"another question":`${ops.length} others`} to replace ${Qs(ops.map(o=>live().find(x=>x.uid===o.uid)))}.`,{list:none.length?[`${cap(Qs(none))} ${none.length>1?"stay":"stays"}: nothing else fits.`]:[],label:"swap"})}
const unsure=()=>reply("I’m not sure what to change, so I left everything as it was. I can change the level, the topic, or how many questions there are.",{chips:[["Make these harder"],["Less recall, more why"],["What can you do?"]]});
const HELP=["Harder or easier, for all or for some: “make question 3 harder”","A mix: “2 easy, 2 hard”","More or less about something in your source","More questions that ask why","Add, swap or remove questions","Tell you why an answer is right"];

/* ---------- Reading a request. Rules, not a model ---------- */
const WORDS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,first:1,second:2,third:3,fourth:4,fifth:5,couple:2};
function readNums(t){const N=live().length,out=[],bad=[];const put=v=>{v>=1&&v<=N?out.push(v):bad.push(v)};
  for(const m of t.matchAll(/(?:\b(?:questions?|qs?|numbers?|no\.?)|#)\s*(\d+(?:\s*(?:,|and|&|to|-|–|\s)\s*(?:and\s*)?(?:q|#|question )?\s*\d+)*)/g)){const r=m[1].match(/^(\d+)\s*(?:to|-|–)\s*(\d+)$/);if(r)for(let i=+r[1];i<=Math.min(+r[2],+r[1]+30);i++)put(i);else(m[1].match(/\d+/g)||[]).forEach(v=>put(+v))}
  let m;if(m=t.match(/\bfirst (\d+)\b(?! ?(?:easy|medium|hard))/))for(let i=1;i<=+m[1];i++)put(i);if(m=t.match(/\blast (\d+)\b/))for(let i=0;i<+m[1];i++)put(N-i);
  if(m=t.match(/\b(1st|2nd|3rd|[4-9]th|10th|#ord\d+) (?:question|1)\b/))put(parseInt(m[1].replace("#ord","")));if(/\blast (?:question|1)\b/.test(t))out.push(N);
  return{on:[...new Set(out)],bad:[...new Set(bad)]}}
function handle(raw){const a=live();
  let t=raw.toLowerCase().replace(/[’`]/g,"'").replace(/\b(first|second|third|fourth|fifth) (question|one)\b/g,(_,w)=>`question ${WORDS[w]}`).replace(/\blast (question|one)\b/g,`question ${a.length}`).replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|couple)\b/g,w=>WORDS[w]).replace(/\ba 2 of\b/g,"2").trim();
  if(/^(undo|revert|go back|put (it|them) back)\b/.test(t)){if(U.prop){closeProp("Discarded");return reply("I discarded the proposal. Your questions are as they were.")}const u=U.undo.at(-1);if(!u)return reply("There is nothing to undo.");undo();return reply(`Undone: ${esc(u.label)}.`)}
  if(/^(apply|yes|ok(ay)?|do it|looks good|go ahead)\b/.test(t)){if(U.prop)return apply();return reply("There is no change waiting. Tell me what to change.",{chips:SUGG.map(s=>[s])})}
  if(/^(no\b|discard|cancel|leave it|never ?mind)/.test(t)&&t.split(" ").length<6){if(U.prop){closeProp("Discarded");return reply("Discarded. Nothing changed.")}return reply("Nothing changed.")}
  if(/what can you|^help\b|what do you do/.test(t))return reply("I can change these questions using only your source:",{list:HELP});
  if(!a.length)return reply("There are no questions to change. Undo, or go back to the source.");
  for(const [k,s] of Object.entries(SUBJECTS))if(k!==U.subject&&[s.name,...s.topics].some(w=>new RegExp(`\\b${w.toLowerCase()}\\b`).test(t)))return reply(`Nothing changed. This is a ${M().name} quiz, and a quiz stays in one subject. Start a new quiz for ${s.name}.`);
  /* Say so when there is a second request in the same message */
  const parts=t.split(/(?:[.;]\s+|,?\s+(?:and|then|and then)\s+)(?=(?:also |then )?(?:add|remove|delete|swap|shuffle|make|mix|undo|translate|set)\b)/);let tail="";if(parts.length>1&&!/\b(keep|leave|except)\b/.test(t)){tail=parts.slice(1).join(" and ");t=parts[0]}
  const done=()=>{if(tail){const m=U.chat.log.at(-1);m.list=[...(m.list||[]),`I only did the first part. Ask again for “${tail}”.`]}};
  one(t,raw,a);done()}
function one(t,raw,a){
  if(/\b(translate|spanish|french|german|vietnamese|chinese|language)\b/.test(t))return reply("Nothing changed. I can’t translate questions here. You can edit the words yourself with Edit.");
  if(/true ?(or|\/)? ?false|open.?ended|essay|short answer|fill in|written answer|\b(5|6) (options|answers|choices)|\b(image|picture|diagram|photo)s?\b/.test(t))return reply("Nothing changed. Every question here is multiple choice with four answers. I can’t make other kinds.",{chips:[["Less recall, more why"],["What can you do?"]]});
  if(/past paper|exam board|\b(internet|web|google|online|gcse|a-level|textbook)\b/.test(t))return reply("Nothing changed. I only use the source you chose, so I can’t bring in questions from anywhere else.",{chips:[["Make these harder"],["What can you do?"]]});
  if(/\b(timer|time limit|timed|countdown)\b/.test(t))return reply("You set the timer in the last step. Nothing changed.");
  if(/shuffle|random|reorder|different order|order of/.test(t))return reply("Which order should I shuffle?",{chips:[["Question order","shufQ"],["Answer order","shufA"]]});
  /* Exceptions first, then the questions that were named */
  let ex=[];const em=t.match(/(?:,?\s*\b(?:and |but )?(?:except(?: for)?|apart from|but not|not|keep|leave|without changing))\s+((?:the )?(?:questions?|qs?|numbers?|#)\s*\d[\d\s,&#q-]*(?:(?:and|to)\s*(?:question )?\d+)*)(?: (?:as is|as it is|the same|alone))?/);if(em){ex=readNums(em[1]).on;t=t.replace(em[0]," ").replace(/\b(and|but)\s*$/,"").trim()}
  if(/\b(don't|do not|never)\b/.test(t))return reply("OK. I left everything as it was.",{chips:[["What can you do?"]]});
  const mix={};for(const m of t.matchAll(/(\d+)\s*(?:x\s*)?(?:(?:are|is|be|should be)\s*)?(easy|easier|medium|hard|harder)\b/g))mix[m[2].replace(/er$/,"").replace("easi","easy")]=(mix[m[2].replace(/er$/,"").replace("easi","easy")]||0)+ +m[1];
  const mk=Object.keys(mix).length;
  const adding=/\b(add|another|extra|give me)\b|\b\d+ more\b|\bmore questions\b/.test(t);
  if(mk>1||(mk===1&&/\bmix\b/.test(t))){const w=[mix.easy||0,mix.medium||0,mix.hard||0],s=w[0]+w[1]+w[2];if(!s)return unsure();if(s>30)return reply("Nothing changed. That is more questions than one quiz can hold. Try 30 or fewer.");return doMix(...w)}
  if(mk===1&&!adding&&/^(?:make it |only |just )?\d+ (?:easy|medium|hard)(?: questions| ones)?[.!]?$/.test(t)){const w=[mix.easy||0,mix.medium||0,mix.hard||0];if(!w.some(x=>x))return unsure();return doMix(...w)}
  const {on,bad}=readNums(t);
  if(bad.length&&!on.length)return reply(`Nothing changed. There is no question ${list(bad.slice(0,3))}. This quiz has ${n(a.length,"question")}.`);
  let targets=on.length?on.map(i=>a[i-1]):null;
  const lvUp=/\bharder\b|\b(more|extra) (complex|difficult|challenging|advanced|complicated)|\btoo (easy|simple|basic)\b|\btougher\b|\btrickier\b|\bless (easy|simple|basic)\b/.test(t),lvDown=!lvUp&&/\beasier\b|\bsimpler\b|\btoo (hard|difficult|complex|tough)\b|\bless (hard|difficult|complex|challenging|complicated)\b|\bmore (basic|simple)\b/.test(t);
  if(!targets&&(lvUp||lvDown)){const m=t.match(/\b(easy|medium|hard) (ones|questions)\b/);if(m&&!/too /.test(m[0])){const l={easy:1,medium:2,hard:3}[m[1]];targets=a.filter(x=>x.level===l);if(!targets.length)return reply(`There are no ${m[1]} questions here, so nothing changed.`)}}
  if(mk===1&&!adding&&!targets){const l=mix.easy?1:mix.medium?2:3,k=mix.easy||mix.medium||mix.hard||0,c=a.filter(x=>x.level!==l&&!ex.includes(numOf(x.uid))),got=planLevel(c,l).ops.slice(0,k).map(o=>a.find(x=>x.uid===o.uid));if(k)return doLevel(got.length?got:c.length?c:a,l)}
  if(ex.length)targets=(targets||a).filter(x=>!ex.includes(numOf(x.uid)));
  const all=targets||a;U.chat.last??=null;
  if(targets&&targets.length&&/\bwhy\b|\bexplain\b|what('s| is) the answer|\bcorrect\b|\bright\b/.test(t)&&!/\bmore why\b|less recall|harder|easier/.test(t)){const x=targets[0];return reply(`Question ${numOf(x.uid)}: the answer is ${esc(x.opts[x.ans])}. ${esc(x.why)} This is from ${esc(mat(x.mat).name)}, ${esc(x.place)}. Nothing changed.`,{chips:[["Open the source","src",x.uid],[`Swap question ${numOf(x.uid)}`]]})}
  if(targets?.length&&/\b(wrong|incorrect|mistakes?|confusing|unclear|bad)\b/.test(t)){const x=targets[0],k=numOf(x.uid);return reply(`Thanks. Question ${k} comes from ${esc(mat(x.mat).name)}, ${esc(x.place)}. Compare them, then edit, swap or remove it. Nothing changed.`,{chips:[["Open the source","src",x.uid],[`Swap question ${k}`],[`Remove question ${k}`]]})}
  const ab=t.match(/\b(?:about|on|from|covering|regarding)\s+(?:the\s+)?(?!question|q\d|\d)(.+?)[.?!]*$/)||t.match(/^(?:some |give me |add )?more\s+(?!questions?\b|recall|why|complex|difficult|challenging|basic|simple|advanced|complicated|\d)(.+?)[.?!]*$/);
  const term=ab?ab[1].replace(/\b(please|questions?|instead|too)\b/g,"").trim():"";
  /* Say the topic back in the words the student used */
  const at=term?raw.toLowerCase().indexOf(term):-1,show=at<0?term:(/\bthe $/i.test(raw.slice(0,at))?"the ":"")+raw.slice(at,at+term.length);
  if(/\b(less|fewer|no|not so many|not as many|remove|delete|drop)\b/.test(t)&&term&&!/\bless recall\b/.test(t))return doLess(term,show);
  if(/\b(remove|delete|drop|get rid of)\b/.test(t)){if(!targets)return reply("Which question should go? Tell me its number.",{chips:a.slice(0,4).map((x,i)=>[`Remove question ${i+1}`])});if(targets.length>=a.length)return reply("Nothing changed. That would leave no questions.");return propose(targets.map(x=>({uid:x.uid,to:null})),`This would remove ${Qs(targets)}.`,{label:"remove "+Qs(targets)})}
  if(/\bless recall\b|\bmore why\b|\bwhy (questions|ones)\b|\bmore (reasoning|understanding|explaining|thinking)\b|\bless (memory|memori[sz]ing|facts)\b|\bask(s|ing)? why\b/.test(t)){U.chat.last="why";return doWhy(all)}
  if(term&&!/^(why|how|what)$/.test(term))return doAbout(term,targets,{up:lvUp||/\bhard\b/.test(t),down:lvDown||/\beasy\b/.test(t),only:/\b(only|just|all)\b/.test(t),raw,show});
  if(adding&&!lvUp&&!lvDown&&!targets){const k=+(t.match(/\b(\d+)\b/)||[0,/another/.test(t)?1:2])[1];if(!k||k>20)return reply("Nothing changed. Ask for 1 to 20 more questions.");return doAdd(k,{up:/\bhard\b/.test(t),down:/\beasy\b/.test(t)})}
  if(lvUp||lvDown){U.chat.last=lvUp?"up":"down";if(!all.length)return reply("That leaves no questions to change.");return doLevel(all,U.chat.last)}
  const set=t.match(/\b(easy|medium|hard|difficult|challenging)\b/);if(set){const l={easy:1,medium:2}[set[1]]||3;U.chat.last=l;return doLevel(all,l)}
  if(/\b(swap|replace|change|different|another|new)\b/.test(t)&&targets){U.chat.last="swap";return doSwap(targets)}
  const cnt=t.match(/\b(\d+) questions\b/);if(cnt){const k=+cnt[1];if(!k||k>30)return reply("Nothing changed. Choose 1 to 30 questions.");if(k===a.length)return reply(`You already have ${n(k,"question")}.`);if(k>a.length)return doAdd(k-a.length);const cut=[...a].reverse().slice(0,a.length-k);return propose(cut.map(x=>({uid:x.uid,to:null})),`This would leave ${n(k,"question")}.`,{label:"fewer questions"})}
  if(/\b(fewer|shorter)\b/.test(t))return reply("How many questions do you want?",{chips:[3,5].filter(k=>k<a.length).map(k=>[`Make it ${k} questions`])});
  if(!targets){const m=t.match(/^(?:only|just)(?: the)? (\d+)$/);if(m&&a[m[1]-1])targets=[a[m[1]-1]]}
  if(targets?.length){const l=U.chat.last;if(l==="why")return doWhy(targets);if(l==="swap")return doSwap(targets);if(l)return doLevel(targets,l);
    const k=list(nums(targets));return reply(`What should change in ${Qs(targets)}? Nothing has changed yet.`,{chips:[[`Make question ${k} harder`],[`Make question ${k} easier`],[`Swap question ${k}`]]})}
  unsure()}
function sayChat(text){text=text.trim();if(!text||U.chat.busy||U.ed)return;
  gate(()=>{U.chat.log.push({me:true,text});U.chat.text="";U.chat.busy=true;render();const fail=$("#failNext").checked;
    chatT=setTimeout(()=>{U.chat.busy=false;if(fail){$("#failNext").checked=false;reply("I didn’t get an answer. Nothing changed.",{chips:[["Try again","say",text]]})}else handle(text);render();if(U.prop&&!narrow())seeFirst();focusK("cin");const m=U.chat.log.at(-1);if(m.html&&!m.pid)say(m.html.replace(/<[^>]+>/g,""))},900)})}
function apply(){const p=U.prop,ops=p.ops.filter(o=>!o.off);if(!ops.length)return;const m=U.chat.log.find(x=>x.pid===p.id);snap(p.label,p.id);
  for(const o of ops){const i=U.items.findIndex(x=>x.uid===o.uid);if(!o.uid)U.items.push(draft(o.to));else if(o.to)U.items[i]=draft(o.to);else U.items.splice(i,1)}
  if(m)m.state="Applied";U.prop=null;say(`${n(ops.length,"change")} applied`);toast(`${n(ops.length,"change")} applied. <button class="ghost" data-act="undo">Undo</button>`)}
function undo(){const u=U.undo.pop();if(!u)return;U.items=u.items;U.marks=u.marks;const m=u.pid&&U.chat.log.find(x=>x.pid===u.pid);if(m)m.state="Undone";toast(`Undone: ${esc(u.label)}.`,3500);say("Undone: "+u.label)}

/* ---------- Actions ---------- */
const byId=v=>U.items.find(x=>x.uid===v);
const findQ=v=>v.startsWith("op")?U.prop.ops[+v.slice(2)].to:v.startsWith("d")?byId(v):QZ.find(U.subject,v);
function leave(fn){if(U.items.length&&["drafts","finish"].includes(U.view))return ask("Leave this quiz?",`<p class="t3">${U.edit?"Your changes are not saved. The saved quiz stays as it was.":"These questions are not saved. They will be thrown away."}</p>`,"Stay here","Leave",fn);if(U.view==="gen")clearTimeout(genT);fn()}
function move(uid,to){const a=live(),i=a.findIndex(x=>x.uid===uid);if(to<0||to>=a.length||to===i)return;flip(()=>{snap("move question "+(i+1));const[x]=a.splice(i,1);a.splice(to,0,x);U.items=a});say(`Moved to ${to+1} of ${a.length}`)}
function finishSave(){const f=U.f,title=f.title.trim();if(!title){$("#terr").textContent="Give the quiz a name.";$("#title").focus();return null}if(timerErr()){focusK("tcust");return null}
  const D=QZ.load(),items=U.items.map(clean),old=U.edit&&f.as==="same"&&D.quizzes.find(q=>q.id===U.edit);
  const z={id:old?old.id:QZ.id("q"),subject:U.subject,title,source:{topics:[...new Set(items.map(q=>q.topic))],mats:[...new Set(items.map(q=>q.mat))],from:U.scope.from,to:U.scope.to},items,settings:{timer:{mode:f.mode,seconds:timerSecs()},shuffleQuestions:U.set.shuffleQuestions,shuffleAnswers:U.set.shuffleAnswers,feedback:U.set.feedback},createdAt:old?old.createdAt:TODAY+"T"+new Date().toTimeString().slice(0,8)};
  if(old)D.quizzes[D.quizzes.indexOf(old)]=z;else D.quizzes.push(z);QZ.save();saved=true;store.del();return z}
let saved=false;
const A={
  dead:()=>toast("Not part of this mock."),close:()=>dlg.close(),confirm(){const f=confirmFn;dlg.close();f?.()},
  menu(){const o=$("#side").classList.toggle("open");$("#scrim").classList.toggle("open",o);$(".menu").setAttribute("aria-expanded",o);(o?$("#side .nav"):$(".menu")).focus()},
  noteOff(){U.note=null;render()},
  reset(){clearTimeout(genT);clearTimeout(chatT);QZ.reset();store.del();$("#tools").open=false;begin(true);toast("Sample data reset.")},
  step(v){if(v==="0"&&U.prop)closeProp("Not applied");show(["source","drafts","finish"][v])},
  how(v){U.src.how=v;render()},
  cnt(v){const s=U.src;s.n=Math.max(1,Math.min(20,wanted(s)+ +v));s.touched=true;render()},
  swapDates(){const s=U.src;[s.from,s.to]=[s.to,s.from];render()},
  latest(){const l=M().mats.map(x=>x.date).sort().at(-1);U.src.from=add(l,-6);U.src.to=l;render()},
  make(){const s=U.src,k=supports(s);if(!k)return;const go=()=>{if(k<wanted(s)){s.n=k;s.touched=true;render()}const sc=scopeOf(s),c=s.how==="cards";consent({mats:sc.mats,cards:c?sc.cards:null,only:sc.topics&&sc.topics.length<M().topics.length?`Only for questions on ${list(sc.topics)}. Nothing else in ${M().name}, and no other subject.`:"",go:c?`Allow and turn into questions`:`Allow and make ${n(wanted(s),"question")}`,fn:startGen})};
    U.items.length?ask("Replace your questions?",`<p class="t3">You have ${n(live().length,"question")} that ${live().length===1?"is":"are"} not saved. Making new questions replaces them.</p>`,"Keep them","Replace",()=>setTimeout(go)):go()},
  allow(){const w=dlg.querySelector("[name=where]:checked").value,f=allowFn;dlg.close();f(w)},
  retry:()=>startGen(U.g.where),
  cancelGen(){clearTimeout(genT);const ag=U.g.where==="agent"&&!U.g.fail,failed=U.g.fail;U.pend=null;show("source");if(!failed)toast(ag?"Cancelled. Nothing was added. Text already sent stays with your agent’s provider.":"Cancelled. Nothing was added.")},
  toDrafts,src:v=>openSource(findQ(v)),
  cardOf(v){const x=byId(v),c=QZ.find(U.subject,x.qid);openDlg(`<h2 id="dt">This question and its flashcard</h2><p class="t3">They are linked. Changing the question here does not change the card.</p>${pair({...x,front:c.q,back:c.opts[c.ans]},"done",false)}
   <div class="acts"><button class="ghost" data-act="src" data-v="${v}">Open source</button><a class="ghost" href="study.html?subject=${U.subject}&view=cards">Open flashcards</a><button class="btn" data-act="close" autofocus>Done</button></div>`,true)},
  rm(v){const i=numOf(v);snap("remove question "+i);U.items=U.items.filter(x=>x.uid!==v);render();toast(`Question ${i} removed. <button class="ghost" data-act="undo">Undo</button>`);(live()[Math.min(i,live().length)-1]?()=>focusK("rm"+live()[Math.min(i,live().length)-1].uid):()=>focusK("undo"))()},
  swap(v){gate(()=>{const x=byId(v),i=numOf(v),to=finder().take(x,q=>q.topic===x.topic,q=>Math.abs(q.level-x.level));if(!to)return toast(`Your source has no other question on ${esc(x.topic)}.`);
    snap("swap question "+i);U.items[U.items.indexOf(x)]=draft(to);const uid=live()[i-1].uid;render();focusK("sw"+uid);toast(`Question ${i} swapped${to.level!==x.level?`. The new one is ${LV[to.level].toLowerCase()}`:""}. <button class="ghost" data-act="undo">Undo</button>`)})},
  up(v){move(v,numOf(v)-2);const b=document.querySelector(`[data-k="up${v}"]`);focusK((b.disabled?"dn":"up")+v)},down(v){move(v,numOf(v));const b=document.querySelector(`[data-k="dn${v}"]`);focusK((b.disabled?"up":"dn")+v)},
  edit(v){U.ed={uid:v,x:copy(byId(v))};render();focusK("eq")},edCancel(){const v=U.ed.uid;U.ed=null;render();focusK("ed"+v)},
  edSave(){const {uid,x}=U.ed,e=[x.q,x.why,...x.opts].some(s=>!s.trim())?"Fill in every field.":new Set(x.opts.map(o=>o.trim().toLowerCase())).size<4?"Two answers are the same. Change one.":"";if(e){$("#edErr").textContent=e;return}
    snap("edit question "+numOf(uid));U.items[U.items.findIndex(y=>y.uid===uid)]=x;U.ed=null;render();focusK("ed"+uid)},
  shufQ(){if(U.prop||U.ed)return;if(live().length<2)return toast("There is only one question.");flip(()=>{const a=live(),q=Object.fromEntries(a.map((x,i)=>[x.uid,i+1]));snap("shuffle questions");U.items=reshuffle(a);U.marks={q,a:null}});$("#dcol").scrollTop=0;say("Question order shuffled")},
  shufA(){if(U.prop||U.ed)return;snap("shuffle answers");const m={};for(const x of live()){const p=reshuffle([0,1,2,3]);x.opts=p.map(i=>x.opts[i]);x.ans=p.indexOf(x.ans);m[x.uid]=p}U.marks={q:null,a:m};render();$("#dcol").scrollTop=0;
    if(!matchMedia("(prefers-reduced-motion:reduce)").matches)$$("#dl .ob li").forEach(e=>e.animate([{opacity:.2,transform:"translateY(8px)"},{opacity:1,transform:"none"}],{duration:260,easing:"cubic-bezier(.2,.8,.2,1)"}));say("Answer order shuffled")},
  levels(){U.mix=counts(live());levelDlg()},
  mixc(v){const[i,d]=v.split(",").map(Number);U.mix[i]=Math.max(0,U.mix[i]+d);levelDlg();dlg.querySelector(`[data-v="${v}"]:not(:disabled)`)?.focus()},
  mixAll(v){dlg.close();gate(()=>{doLevel(live(),v,false);render();seeFirst()})},
  mixGo(){const m=U.mix;dlg.close();gate(()=>{doMix(...m,false);render();seeFirst()})},
  undo(){undo();render()},discard(){closeProp("Discarded");render();toast("Discarded. Nothing changed.",3500)},
  apply(){apply();render();if(narrow()&&U.chatOpen){U.chatOpen=false;render()}},
  see(){U.chatOpen=false;render();seeFirst()},
  chat(){U.chatOpen=!U.chatOpen;render();focusK(U.chatOpen?"cin":"chat")},
  say:v=>sayChat(v),send:()=>sayChat($("#cin").value),
  stopChat(){clearTimeout(chatT);U.chat.busy=false;reply("Stopped. Nothing changed.");render()},
  addMat(v){const{ms,t}=JSON.parse(v);consent({mats:ms,go:"Allow",only:`This is added to what you already allowed for this quiz.`,fn:w=>{U.where=w;U.scope.extra=[...new Set([...U.scope.extra,...ms])];sayChat(t)}})},
  toFinish(){U.f??=newF();show("finish")},
  saveLater(){const z=finishSave();if(z)location.href=`study.html?subject=${z.subject}`},
  start(){const z=finishSave();if(z)location.href=`quiz-test.html?quiz=${z.id}`}
};
/* Bring the first changed question under the sticky bar */
const seeFirst=()=>{const d=$("#dcol"),l=$("#dcol .chg")?.closest("li");if(l)d.scrollTop+=l.getBoundingClientRect().top-d.getBoundingClientRect().top-80};
const top0=()=>{const d=$("#dcol");if(d)d.scrollTop=0};
const newF=(t={mode:"off",seconds:0},title)=>{const f={mode:t.mode,title:title??autoTitle(),as:"same",total:{v:"300",c:"8"},perQuestion:{v:"45",c:"90"}};if(t.mode!=="off"){const x=f[t.mode],v=String(t.seconds),p=t.mode==="total"?["180","300","600"]:["30","45","60"];if(p.includes(v))x.v=v;else{x.v="custom";x.c=String(t.mode==="total"?t.seconds/60:t.seconds)}}return f};
function levelDlg(){const p=pool(U.scope),max=counts(p),m=U.mix,tot=m.reduce((a,b)=>a+b,0),now=counts(live());
  openDlg(`<h2 id="dt">Set levels</h2><p class="t3">Choose how many of each. You see the changes before they are applied.</p>
  <div>${[0,1,2].map(i=>{const hi=Math.max(max[i],now[i]);return`<div class="mixr"><div class="g">${LV[i+1]}<small>${["Remember a fact","Understand how it works","Use it in a new case"][i]} · up to ${hi}</small></div><div class="count"><button data-act="mixc" data-v="${i},-1" aria-label="Fewer ${LV[i+1].toLowerCase()}" ${m[i]?"":"disabled"}>${ic("minus")}</button><b class="num">${m[i]}</b><button data-act="mixc" data-v="${i},1" aria-label="More ${LV[i+1].toLowerCase()}" ${m[i]<hi?"":"disabled"}>${ic("plus")}</button></div></div>`}).join("")}</div>
  <div class="opts"><button class="ghost" data-act="mixAll" data-v="up">Make all harder</button><button class="ghost" data-act="mixAll" data-v="down">Make all easier</button></div>
  <div class="acts"><button class="ghost" data-act="close">Cancel</button><button class="btn" data-act="mixGo" ${tot&&String(m)!==String(now)?"":"disabled"}>Show ${n(tot,"question")}</button></div>`)}

/* ---------- Events ---------- */
document.addEventListener("click",e=>{
  const l=e.target.closest("a[data-leave]");if(l&&!e.metaKey&&!e.ctrlKey&&U.view!=="source"){e.preventDefault();return leave(()=>{store.del();saved=true;location.href=l.href})}
  const b=e.target.closest("[data-act]"),sh=$("#shuf");if(b&&!b.disabled)A[b.dataset.act](b.dataset.v);
  if(!e.target.closest("#tools"))$("#tools").open=false;if(sh?.isConnected&&!e.target.closest("#shuf"))sh.open=false});
document.addEventListener("change",e=>{const t=e.target,s=U.src;
  if(t.id==="theme"){setTheme(t.value);for(const k of ["sessionStorage","localStorage"])try{window[k].setItem("orbyn-mock-theme",t.value)}catch{}return}
  if(t.id==="subj"){const v=t.value;return leave(()=>{try{history.replaceState(null,"","?subject="+v)}catch{}U.subject=v;U.src={...freshSrc(v),how:U.src.how};U.items=[];U.note=null;render()})}
  const flipIn=(k,src)=>{const x=new Set(s[k]);t.checked?x.add(t.value):x.delete(t.value);s[k]=src.filter(v=>x.has(v));render()};
  if(t.name==="where")$("#allow").disabled=false;
  else if(t.name==="how"||t.name==="level"){s[t.name]=t.value;render()}
  else if(t.name==="topics")flipIn("topics",M().topics);
  else if(t.name==="mats")flipIn("mats",M().mats.map(m=>m.id));
  else if(t.name==="range"){t.checked?s.skip=s.skip.filter(x=>x!==t.value):s.skip.push(t.value);patch(["panel","sdock"])}
  else if(t.name==="preset"){s.from=t.value;s.to=TODAY;render()}
  else if(t.id==="dfrom"||t.id==="dto"){if(isDate(t.value)&&t.value<=TODAY){s[t.id==="dfrom"?"from":"to"]=t.value;patch(["tlw","rlist","presets","panel","sdock"])}}
  else if(t.name==="due"){s.due=t.value==="1";s.cards=null;render()}
  else if(t.name==="cards"){const x=new Set(cardSel(s));t.checked?x.add(t.value):x.delete(t.value);s.cards=[...x];render()}
  else if(t.name==="lvl"){const x=byId(t.dataset.uid),l=+t.value;t.value=x.level;gate(()=>{doLevel([x],l,false);render();seeFirst()})}
  else if(t.name==="use"){const o=U.prop.ops[+t.value];o.off=!t.checked;render()}
  else if(t.name==="edAns")U.ed.x.ans=+t.value;
  else if(t.name==="setQ"){U.set.shuffleQuestions=t.checked;save()}else if(t.name==="setA"){U.set.shuffleAnswers=t.checked;save()}
  else if(t.name==="tmode"){U.f.mode=t.value;render()}else if(t.name==="tval"){U.f[U.f.mode].v=t.value;render();if(t.value==="custom"){focusK("tcust");$("#tcust").select()}}
  else if(t.name==="fb"){U.set.feedback=t.value;save()}else if(t.name==="as"){U.f.as=t.value;render()}
});
document.addEventListener("input",e=>{const t=e.target,k=t.dataset?.ed;
  if(k){if(k.startsWith("opt"))U.ed.x.opts[+k[3]]=t.value;else U.ed.x[k]=t.value;save()}
  else if(t.id==="cin"){U.chat.text=t.value;t.style.height="auto";t.style.height=t.scrollHeight+"px";save()}
  else if(t.id==="title"){U.f.title=t.value;if(t.value.trim())$("#terr").textContent="";save()}
  else if(t.id==="tcust"){U.f[U.f.mode].c=t.value;patch(["tnote"])}});
document.addEventListener("toggle",e=>{const d=e.target;if(!d.matches?.("details.why"))return;U.open=U.open.filter(x=>x!==d.dataset.uid);if(d.open)U.open.push(d.dataset.uid);save()},true);
document.addEventListener("keydown",e=>{const t=e.target;
  if(t.id==="cin"&&e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();return A.send()}
  if(e.key==="Escape"&&!dlg.open){if($("#shuf")?.open){$("#shuf").open=false;return focusK("shuf")}if(U.chatOpen&&narrow())return A.chat();if($("#side")?.classList.contains("open"))return A.menu()}
  if(U.chatOpen&&narrow()&&e.key==="Tab"&&!dlg.open){const f=[...$("#chat").querySelectorAll("button:not(:disabled),textarea,[tabindex='0']")];if(e.shiftKey&&t===f[0]){e.preventDefault();f.at(-1).focus()}else if(!e.shiftKey&&t===f.at(-1)){e.preventDefault();f[0].focus()}}
  const h=t.dataset?.h;if(h){const d={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-7,PageUp:7}[e.key];let v=d?add(U.src[h],d):e.key==="Home"?U.tl.lo:e.key==="End"?TODAY:null;if(!v)return;e.preventDefault();setEnd(h,v);focusK("h"+h)}});
function setEnd(h,v){const s=U.src;v=v<U.tl.lo?U.tl.lo:v>TODAY?TODAY:v;s[h]=h==="from"?(v>s.to?s.to:v):(v<s.from?s.from:v);paintDates()}
function paintDates(){const s=U.src;$("#dfrom").value=s.from;$("#dto").value=s.to;patch(["tlw","rlist","presets","panel","sdock"])}
/* Drag on the timeline: near an end moves that end, anywhere else starts a new range */
document.addEventListener("pointerdown",e=>{const g=e.target.closest("[data-drag]");if(g&&!g.disabled)return dragDraft(e,g);
  const tl=e.target.closest("#tlt");if(!tl||e.button)return;e.preventDefault();const box=tl.getBoundingClientRect(),{lo,N}=U.tl,s=U.src,at=x=>add(lo,Math.max(0,Math.min(N-1,Math.floor((x-box.left)/box.width*N))));
  const h=e.target.dataset.h,a=at(e.clientX),keep=[s.from,s.to],x0=e.clientX;let moved=false;s.from>s.to&&([s.from,s.to]=[s.to,s.from]);
  const fix=h==="from"?s.to:h==="to"?s.from:a;
  const mv=ev=>{if(!moved&&Math.abs(ev.clientX-x0)<4&&ev.type!=="pointerup")return;moved=true;if(h&&Math.abs(ev.clientX-x0)<4)return;const v=at(ev.clientX);[s.from,s.to]=v<fix?[v,fix]:[fix,v];paintDates()};
  const off=()=>{removeEventListener("pointermove",mv);removeEventListener("pointerup",up);removeEventListener("pointercancel",cx)},up=ev=>{mv(ev);off();focusK("h"+(h||"to"))},cx=()=>{[s.from,s.to]=keep;off();paintDates()};
  addEventListener("pointermove",mv);addEventListener("pointerup",up);addEventListener("pointercancel",cx)});
function dragDraft(e,g){e.preventDefault();const uid=g.dataset.drag,el=g.closest("li"),box=$("#dcol"),from=numOf(uid)-1;let to=from,y=e.clientY,raf;el.classList.add("drag");
  const calc=()=>{const o=$$("#dl>[data-uid]").filter(x=>x!==el);to=o.filter(x=>{const r=x.getBoundingClientRect();return y>r.top+r.height/2}).length;o.forEach((x,i)=>{x.classList.toggle("before",i===to&&to!==from);x.classList.toggle("after",to===o.length&&i===o.length-1&&to!==from)})};
  const loop=()=>{const r=box.getBoundingClientRect();if(y<r.top+60)box.scrollTop-=9;else if(y>r.bottom-110)box.scrollTop+=9;calc();raf=requestAnimationFrame(loop)};
  const mv=ev=>{y=ev.clientY},end=ok=>{cancelAnimationFrame(raf);removeEventListener("pointermove",mv);removeEventListener("pointerup",up);removeEventListener("pointercancel",cx);if(ok)calc();$$("#dl>li").forEach(x=>x.classList.remove("before","after","drag"));if(ok)move(uid,to)},up=ev=>{y=ev.clientY;end(true)},cx=()=>end(false);
  addEventListener("pointermove",mv);addEventListener("pointerup",up);addEventListener("pointercancel",cx);loop()}
/* Only a click outside the box closes it, not one on its padding */
dlg.addEventListener("click",e=>{const r=dlg.getBoundingClientRect();if(e.target===dlg&&e.detail&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dlg.close()});
matchMedia("(max-width:1100px)").addEventListener("change",()=>{if(U.view==="drafts")render()});
addEventListener("pagehide",()=>{if(!saved)save()});
addEventListener("pageshow",e=>{if(e.persisted&&saved){saved=false;begin(true)}});
function setTheme(t){document.documentElement.dataset.theme=t;$("#theme").value=t}

/* ---------- Start: links from the contract ---------- */
function begin(fresh){const q=new URLSearchParams(location.search),D=QZ.load(),g=k=>q.get(k),z=g("quiz")&&D.quizzes.find(x=>x.id===g("quiz"));
  const s=z?z.subject:Object.hasOwn(SUBJECTS,g("subject")||"")?g("subject"):"biology",old=!fresh&&store.get(),nav=performance.getEntriesByType("navigation")[0]?.type;
  /* A reload, or coming back from a source, returns to the same place */
  if(old&&old.url===location.search&&["reload","back_forward"].includes(nav)){U=old;if(U.view==="gen"&&!U.g.fail&&!(U.src.how==="cards"&&U.g.step>=U.g.steps.length)){U.view="source";U.pend=null;U.note="Making questions was interrupted. Nothing was added."}if(U.chat)U.chat.busy=false;return render(true)}
  U={url:location.search,subject:s,view:"source",src:freshSrc(s),items:[],undo:[],marks:{q:null,a:null},prop:null,ed:null,open:[],uid:1,chat:{log:[],text:"",busy:false},chatOpen:false,scope:null,where:null,edit:null,f:null,note:null,set:{shuffleQuestions:true,shuffleAnswers:true,feedback:"each"}};
  const S=U.src,notes=[];
  if(z){U.edit=z.id;U.view="drafts";U.scope={mats:[...new Set([...z.source.mats,...z.items.map(x=>x.mat)])],topics:null,from:z.source.from,to:z.source.to,extra:[],cards:null};U.items=z.items.map(x=>draft(x));const{timer,...rest}=z.settings;U.set={...rest};U.f=newF(timer,z.title);return render(true)}
  if(g("quiz"))notes.push("That quiz isn’t here any more. You can make a new one.");
  if(g("subject")&&s!==g("subject"))notes.push(`That subject isn’t in this mock. Showing ${M().name}.`);
  if(g("topic")){const t=M().topics.find(x=>slug(x)===slug(g("topic")));if(t)S.topics=[t];else notes.push(`That topic isn’t in ${M().name}. Showing every topic.`)}
  if(g("item")){const m=M().mats.find(x=>x.item===g("item"));if(m){S.how="mats";S.mats=[m.id]}else notes.push(`That note isn’t in ${M().name}’s sample questions.`)}
  if(g("from")||g("to")){const a=g("from"),b=g("to");if((a&&!isDate(a))||(b&&!isDate(b)))notes.push("Those dates don’t work. Showing the last 7 days.");else{let f=a||M().mats.map(m=>m.date).sort()[0],t=b||TODAY;if(t>TODAY)t=TODAY;if(f>TODAY)f=TODAY;if(f>t)[f,t]=[t,f];S.from=f;S.to=t}S.how="dates"}
  if(g("cards")){S.how="cards";S.due=g("cards")!=="all"&&dueIds(s).length>0;if(g("cards")==="due"&&!dueIds(s).length&&cardIds(s).length)notes.push("No cards are due. Showing all cards.")}
  U.note=notes.join(" ")||null;render(true)}
{let t;for(const k of ["sessionStorage","localStorage"])try{t??=window[k].getItem("orbyn-mock-theme")}catch{}
 setTheme(["light","dark","dim"].includes(t)?t:matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light");begin()}
