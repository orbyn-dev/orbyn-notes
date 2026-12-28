'use strict';
const TODAY='2026-12-28';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const fmt=d=>{const[y,m,a]=d.split('-');return `${+a} ${MON[m-1]} ${y}`};
const days=d=>Math.round((Date.parse(d)-Date.parse(TODAY))/864e5);
const rel=d=>{const n=days(d);return n<0?`${plural(-n,'day')} overdue`:n===0?'Today':n===1?'Tomorrow':`In ${n} days`};
const slug=s=>s.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'item';
const COLORS={green:'var(--green)',blue:'var(--blue)',amber:'var(--amber)',purple:'var(--purple)'};
const TYPES={note:['Note','Notes','note'],pdf:['PDF','PDFs','doc'],link:['Link','Links','link'],homework:['Homework','Homework','todo']};
const ref=(id,t,i='note')=>`<a class="ref" contenteditable="false" data-ref="${id}" tabindex="0" role="link">${ic(i)}${esc(t)}</a>`;
const pref=n=>`<a class="ref" contenteditable="false" data-page="${n}" tabindex="0" role="link">${ic('doc')}Page ${n}</a>`;
const todo=(t,d)=>`<div class="todo"><span class="check" role="checkbox" aria-checked="${!!d}" aria-label="Done" tabindex="0" contenteditable="false">${ic('check2')}</span><span>${t}</span></div>`;
const TPL={
 blank:['Blank','An empty page',''],
 lecture:['Lecture','Key points, details, questions','<h2>Key points</h2><ul><li><br></li></ul><h2>Details</h2><p><br></p><h2>Questions to ask</h2><ul><li><br></li></ul><h2>Summary</h2><p><br></p>'],
 cornell:['Cornell','Cues beside notes, then a summary','<div class="cornell"><div><h2>Cues</h2><p><br></p></div><div><h2>Notes</h2><p><br></p></div><div class="sum"><h2>Summary</h2><p><br></p></div></div><p><br></p>'],
 reading:['Reading','Main idea, evidence, new words','<h2>Main idea</h2><p><br></p><h2>Evidence</h2><ul><li><br></li></ul><h2>New words</h2><ul><li><br></li></ul><h2>My questions</h2><ul><li><br></li></ul>'],
 formula:['Formula sheet','Formula, meaning, when to use it','<h2>Formulas</h2><table><thead><tr><th>Formula</th><th>What it means</th><th>When to use it</th></tr></thead><tbody><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><h2>Worked example</h2><p><br></p>']};

/* ---- sample data ---- */
const I=(id,type,title,topic,o={})=>({id,type,title,topic,tags:[],cards:0,due:0,edited:'20 Dec',html:'',...o});
let S={
biology:{id:'biology',name:'Biology',color:'green',exam:'2027-02-12',last:'cell-respiration',tags:['key term','exam','lab'],
 topics:[['cells','Cells'],['respiration','Respiration'],['genetics','Genetics']],
 items:[
 I('cell-structure','note','Cell structure','cells',{tags:['key term'],cards:3,due:2,edited:'14 Dec',html:`<p>A cell is a small, busy room. Each part has one main job.</p><h2>Parts to know</h2><ul><li>Nucleus: holds the DNA and sets which proteins get made</li><li>Ribosomes: build proteins</li><li>Mitochondria: release energy the cell can use. See ${ref('cell-respiration','Cell respiration')}</li><li>Membrane: decides what gets in and out</li></ul><h2>Plant cells only</h2><p>Cell wall, chloroplasts and one large vacuole.</p>`}),
 I('cell-respiration','note','Cell respiration','respiration',{tags:['key term','exam'],cards:1,due:1,edited:'Yesterday',html:`<p>Cells break glucose down in stages and store the energy as ATP. Most of it happens inside the mitochondria.</p><h2>The three stages</h2><h3>Glycolysis</h3><p>Happens in the cytoplasm. One glucose becomes two pyruvate, with a small gain of ATP. No oxygen needed.</p><h3>Krebs cycle</h3><p>Happens in the matrix. Carbon leaves as CO₂ and the carriers load up with electrons. The diagrams in ${ref('krebs-link','Krebs cycle explained','link')} help.</p><h3>Electron transport chain</h3><p>Happens on the inner membrane. Makes most of the ATP. Oxygen takes the electrons at the end and forms water.</p><h2>Without oxygen</h2><p>Only glycolysis keeps going. Muscles make lactate; yeast makes ethanol and CO₂.</p><h2>Still to do</h2>${todo('Redraw the mitochondrion from '+ref('cell-structure','Cell structure'),true)}${todo('Learn where each stage happens')}`}),
 I('chapter-5','pdf','Chapter 5 - Respiration.pdf','respiration',{tags:['exam'],cards:1,due:1,edited:'19 Dec',size:'3.1 MB',pages:'ch5',html:`<h2>Reading notes</h2><p>${pref(1)} Energy is released in small steps, not all at once.</p><p>${pref(2)} Compare the three places with ${ref('cell-respiration','Cell respiration')}.</p>`}),
 I('krebs-link','link','Krebs cycle explained','respiration',{cards:1,due:0,edited:'17 Dec',url:'https://learnbio.example/krebs-cycle'}),
 I('respiration-worksheet','homework','Respiration worksheet','respiration',{cards:1,due:1,edited:'18 Dec',dueDate:'2027-01-08',done:false,attached:['chapter-5','cell-respiration'],html:'<p>Questions 1 to 8. Show the word equation in question 3.</p>'})]},
maths:{id:'maths',name:'Maths',color:'blue',exam:'2027-02-19',last:'differentiation',tags:['exam','method'],
 topics:[['algebra','Algebra'],['calculus','Calculus']],
 items:[
 I('quadratics','note','Quadratic equations','algebra',{tags:['method'],cards:1,due:1,edited:'12 Dec',html:`<p>A quadratic has an x² term and up to two real answers.</p><h2>Ways to solve one</h2><ol><li>Factorise, if the numbers are kind</li><li>Complete the square</li><li>Use the formula in ${ref('formula-sheet','Algebra formula sheet.pdf','doc')}</li></ol><h2>Example</h2><p>x² + 6x + 2 = (x + 3)² − 7</p>`}),
 I('formula-sheet','pdf','Algebra formula sheet.pdf','algebra',{edited:'11 Dec',size:'820 KB',pages:'generic'}),
 I('problem-set','homework','Quadratics problem set','algebra',{edited:'16 Dec',dueDate:'2027-01-11',done:false,attached:['quadratics'],html:'<p>Set B, odd numbers only.</p>'}),
 I('differentiation','note','Differentiation rules','calculus',{tags:['method','exam'],cards:1,due:1,edited:'22 Dec',html:`<p>Differentiating tells you how steep a curve is at a point.</p><h2>Power rule</h2><p>Bring the power down, then take one off it. x⁵ becomes 5x⁴.</p><h2>Function inside a function</h2><p>Differentiate the outside, then multiply by the derivative of the inside. See ${ref('chain-rule','Chain rule, step by step','link')}.</p>`}),
 I('chain-rule','link','Chain rule, step by step','calculus',{edited:'21 Dec',url:'https://mathsteps.example/chain-rule'})]},
history:{id:'history',name:'History',color:'amber',exam:'',last:'timeline',tags:['source','exam'],
 topics:[['cold-war','Cold War']],
 items:[
 I('timeline','note','Cold War timeline','cold-war',{tags:['exam'],edited:'10 Dec',html:`<p>Two superpowers, no direct war, many close calls.</p><h2>Key dates</h2><ul><li>1948: Berlin is blockaded, and supplied by air</li><li>1961: the Berlin Wall goes up</li><li>1962: ${ref('cuba','Cuban Missile Crisis')}</li><li>1989: the Wall opens</li></ul>`}),
 I('cuba','note','Cuban Missile Crisis','cold-war',{edited:'9 Dec',html:'<p>Thirteen days in October 1962 when both sides came close to nuclear war.</p><h2>How it ended</h2><p>Soviet missiles left Cuba. The US promised not to invade, and quietly removed missiles from Turkey.</p>'}),
 I('unit-3','pdf','Unit 3 - Cold War.pdf','cold-war',{edited:'8 Dec',size:'4.7 MB',pages:'generic'}),
 I('berlin','link','Berlin Wall archive','cold-war',{tags:['source'],edited:'9 Dec',url:'https://archive.example/berlin-wall'})]}
};
const PAGES={
ch5:[`<h3>5.1 Why cells need energy in small steps</h3><p>Burning glucose in a flame gives out all its energy in one go, mostly as heat. A cell could not use that. Instead it takes glucose apart through a chain of small reactions, and saves part of the energy at each step.</p><p>The energy is saved in a molecule called ATP. Think of ATP as small change: easy to carry, and accepted everywhere in the cell.</p><div class="fig"><b>glucose + oxygen</b> → <b>carbon dioxide + water</b> + <b>ATP</b></div><p>This process is called aerobic respiration, because it uses oxygen.</p>`,
`<h3>5.2 Three stages, three places</h3><p>Respiration is split across the cell. Glycolysis runs in the cytoplasm. The Krebs cycle runs in the matrix, the fluid centre of the mitochondrion. The electron transport chain sits on the folded inner membrane.</p><div class="fig"><b>Cytoplasm: glycolysis</b> → <b>Matrix: Krebs cycle</b> → <b>Inner membrane: electron transport</b></div><p>The folds matter. More membrane means more room for the chain, so busy cells such as muscle have mitochondria with many folds.</p>`,
`<h3>5.3 When oxygen runs out</h3><p>Oxygen collects the used electrons at the end of the chain. With no oxygen the chain backs up and stops, and the Krebs cycle stops with it.</p><p>Glycolysis can carry on for a while. Animal cells turn pyruvate into lactate. Yeast turns it into ethanol and carbon dioxide, which is why bread rises.</p><p><b>Check yourself.</b> Why does a sprinter breathe hard after the race is over?</p>`],
generic:['<h3>Sample page 1</h3><p>This mock does not read real files, so it shows a stand-in page here.</p>','<h3>Sample page 2</h3><p>In the app, your own PDF would show here.</p>']};
const FILES=[['Chapter 6 - Genetics.pdf','5.4 MB'],['Lab safety handout.pdf','640 KB'],['Scan_0231.pdf','2.2 MB',true]];

/* shared with the sibling mocks: look, and subjects made in the graph mock (read only) */
const store={get(k){for(const x of ['sessionStorage','localStorage'])try{const v=window[x].getItem(k);if(v)return v}catch(e){}return null},set(k,v){for(const x of ['sessionStorage','localStorage'])try{window[x].setItem(k,v)}catch(e){}}};
try{for(const x of JSON.parse(store.get('orbyn-mock-subjects'))||[])if(x&&typeof x.id==='string'&&typeof x.name==='string'&&/^[\w-]+$/.test(x.id)&&!Object.hasOwn(S,x.id)&&!(x.items||[]).length)S[x.id]={id:x.id,name:x.name,color:COLORS[x.colour]?x.colour:'purple',exam:/^\d{4}-\d\d-\d\d$/.test(x.exam)?x.exam:'',last:'',tags:[],topics:[],items:[],made:1,inGraph:1}}catch(e){}

/* ---- state ---- */
const q=new URLSearchParams(location.search);
let cur=Object.hasOwn(S,q.get('subject')||'')?q.get('subject'):'biology';
let R={view:'overview'};
let undo=null, range=null, saveT=0, toastT=0, uploadT=0, nid=1;
const sub=()=>S[cur];
const item=id=>sub().items.find(i=>i.id===id);
const name=i=>i.title||'Untitled note';
const topicName=(id,s=sub())=>(s.topics.find(t=>t[0]===id)||[0,'No topic'])[1];
const inTopic=t=>sub().items.filter(i=>(i.topic||'')===(t||''));
const due=a=>a.reduce((n,i)=>n+i.due,0);
const uid=(base,s=sub())=>{let id=base;while(s.items.some(i=>i.id===id))id=base+'-'+(++nid);return id};
const color=s=>COLORS[s.color];
const dot=s=>`<span class="dot" style="--c:${color(s)}"></span>`;
const link=(page,extra='')=>`${page}.html?subject=${encodeURIComponent(cur)}${extra}`;
const practise=(label,extra='',cls='bare',icon='cards')=>`<a class="b ${cls}" data-out href="${link(extra?'quiz-build':'study',extra)}">${icon?ic(icon):''}${label}</a>`;
const wrapHtml=h=>{const d=document.implementation.createHTMLDocument('').createElement('div');d.innerHTML=h;return d};
const refsIn=i=>[...new Set($$('[data-ref]',wrapHtml(i.html)).map(a=>a.dataset.ref))];
const text=i=>{const d=wrapHtml(i.html);$$('h2,h3,p,li,div,td,th',d).forEach(e=>e.append(' '));return d.textContent.replace(/\s+/g,' ').trim()};
const lead=i=>{const p=$('p',wrapHtml(i.html));return (p&&p.textContent.replace(/\s+/g,' ').trim())||text({html:i.html.replace(/<(h2|h3|thead)\b.*?<\/\1>/g,'')})};
const linkedFrom=id=>sub().items.filter(i=>i.id!==id&&(refsIn(i).includes(id)||(i.attached||[]).includes(id)));
const excerpt=i=>i.type==='pdf'?`${i.size} · ${text(i)?'Has notes':'No notes yet'}`:i.type==='link'?new URL(i.url).host+' · Link only':i.type==='homework'?(i.done?'Done':`Due ${fmt(i.dueDate)} · ${rel(i.dueDate)}`):lead(i).slice(0,140)||'Empty note';
const nextHw=()=>sub().items.filter(i=>i.type==='homework'&&!i.done).sort((a,b)=>a.dueDate<b.dueDate?-1:1);
const check=(i)=>`<button class="check" role="checkbox" aria-checked="${!!i.done}" aria-label="${esc(i.title)}: done" data-act="toggle" data-id="${i.id}">${ic('check2')}</button>`;

/* ---- routing ---- */
function url(){const p=new URLSearchParams({subject:cur});if(R.view==='item')p.set('item',R.id);else if(R.view==='materials'&&!R.tag)p.set('view','materials');return '?'+p}
function go(r,mode='push'){
  R=r;closeMenu();
  try{history[mode+'State']({cur,R},'',url())}catch(e){/* some browsers refuse this for local files */}
  draw(true);
}
window.addEventListener('popstate',e=>{if(e.state&&S[e.state.cur]){closeMenu();$$('dialog[open]').forEach(d=>d.close());cur=e.state.cur;R=e.state.R;if(R.view==='item'&&!item(R.id))R={view:'materials'};draw(true)}});
function switchTo(id){cur=id;go({view:'overview'});toast(`Now in ${sub().name}. Everything here belongs to ${sub().name}.`)}

/* ---- shell ---- */
function drawSide(){
  const s=sub();
  $('#side').innerHTML=`
  <div class="acct"><span class="avatar">S</span><span>sam@example.com</span></div>
  <button class="searchbtn" data-act="search">${ic('search')}<span>Search ${esc(s.name)}</span><kbd>⌘K</kbd></button>
  <button class="nav" data-act="existing" data-name="All notes">${ic('note')}<span class="lb">All notes</span></button>
  <button class="nav" data-act="existing" data-name="Journal">${ic('sun')}<span class="lb">Journal</span></button>
  <a class="nav" data-out href="${link('study')}">${ic('cards')}<span class="lb">Study</span></a>
  <button class="nav" data-act="existing" data-name="Clips">${ic('clip')}<span class="lb">Clips</span></button>
  <a class="nav" data-out href="${link('subjects-graph')}">${ic('graph')}<span class="lb">Graph</span></a>
  <div class="grp">Subjects <span class="planned">Planned</span></div>
  ${Object.values(S).map(x=>`<button class="nav" data-act="switch" data-id="${x.id}" ${x.id===cur?'aria-current="page"':''}>${dot(x)}<span class="lb">${esc(x.name)}</span><span class="n">${due(x.items)?due(x.items)+' due':''}</span></button>`).join('')}
  <button class="nav" data-act="new-subject">${ic('plus')}<span class="lb">New subject</span></button>
  ${s.tags.length?`<div class="grp">Tags in ${esc(s.name)}</div>`:''}
  ${s.tags.map(t=>`<button class="nav" data-act="tag" data-tag="${esc(t)}" ${R.tag===t?'aria-current="page"':''}>${ic('hash')}<span class="lb">${esc(t)}</span><span class="n">${s.items.filter(i=>i.tags.includes(t)).length}</span></button>`).join('')}
  <div class="foot"><div class="grp">Look</div><div class="seg" role="group" aria-label="Look">${['light','dark','dim'].map(t=>`<button data-act="theme" data-id="${t}" aria-pressed="${document.documentElement.dataset.theme===t}">${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div></div>`;
}
function head(){
  const s=sub();
  return `<header class="ph"><button class="subj" data-act="subjects" aria-haspopup="menu" aria-label="${esc(s.name)}, switch subject">${dot(s)}<h1 tabindex="-1">${esc(s.name)}</h1>${ic('down')}</button><span class="planned">Planned</span>
  <div class="acts"><a class="b" data-out href="${link('subjects-graph')}">${ic('graph')}Graph</a>${practise('Practise','','')}<button class="primary" data-act="add-menu" aria-haspopup="menu">${ic('plus')}Add</button></div></header>
  <nav class="tabs" aria-label="${esc(s.name)}"><button data-act="overview" ${R.view==='overview'?'aria-current="page"':''}>Overview</button><button data-act="materials" ${R.view==='materials'?'aria-current="page"':''}>Materials</button></nav>`;
}
function draw(focus){
  const st=$('#main').scrollTop;
  document.title=`${R.view==='item'?(item(R.id).title||'Untitled note')+' · ':''}${sub().name} · Orbyn Notes (planned)`;
  range=null;drawSide();closeSide();
  $('#main').innerHTML=R.view==='overview'?overview():R.view==='materials'?materials():itemView(item(R.id));
  $$('.title').forEach(grow);outline();
  if(focus){$('#main').scrollTop=0;const h=$('#main h1,#main [data-focus]');h&&h.focus({preventScroll:true})}else $('#main').scrollTop=st;
}

/* ---- overview ---- */
const emptyBlock=()=>`<section class="empty"><h2>Nothing in ${esc(sub().name)} yet</h2><p class="muted">Add your first material. It stays in ${esc(sub().name)}.</p><div class="opts">${addOpts().map(([t,l,i])=>`<button data-act="add" data-type="${t}">${ic(i)}${l}</button>`).join('')}</div></section>`;
const addOpts=()=>[['note','Write a note','note'],['pdf','Add a PDF','doc'],['link','Save a link','link'],['homework','Add homework','todo']];
function overview(){
  const s=sub(),last=item(s.last)||s.items.find(i=>i.type==='note'),hw=nextHw(),d=due(s.items);
  if(!s.items.length)return head()+emptyBlock();
  return head()+`<div class="pad ov"><div>
  ${last?`<div class="bh"><h2>Continue last note</h2></div><button class="cont" data-act="open" data-id="${last.id}"><h3>${esc(last.title||'Untitled note')}</h3><p>${esc(lead(last).slice(0,180))}</p><span class="muted small">${esc(topicName(last.topic))} · Edited ${/^\d/.test(last.edited)?last.edited:last.edited.toLowerCase()}</span></button>`:''}
  <div class="bh"><h2>Topics</h2><button class="bare" data-act="new-topic">${ic('plus')}New topic</button></div>
  ${s.topics.map(([id,n])=>{const a=inTopic(id);return `<div class="lrow"><div class="g"><button class="txt" data-act="topic" data-id="${id}">${esc(n)}</button><div class="muted small">${a.length?plural(a.length,'item'):'Nothing yet'}${due(a)?` · ${due(a)} due`:''}</div></div>${a.length?practise('Practise','&topic='+id,'bare',''):`<button class="bare" data-act="add-menu" data-topic="${id}" aria-haspopup="menu">Add</button>`}</div>`}).join('')}
  ${inTopic('').length?`<div class="lrow"><div class="g"><button class="txt" data-act="topic" data-id="">No topic</button><div class="muted small">${plural(inTopic('').length,'item')}</div></div></div>`:''}
  </div><div class="up"><div class="bh"><h2>Coming up</h2></div>
  <div class="fact"><div class="g"><div class="muted small">Exam</div><div class="big">${s.exam?fmt(s.exam):'No date yet'}</div>${s.exam?`<div class="muted small">${rel(s.exam)}</div>`:''}</div><button class="bare" data-act="exam">${s.exam?'Change':'Set date'}</button></div>
  <div class="fact"><div class="g"><div class="muted small">Cards due</div><div class="big">${d}</div></div>${d?practise('Practise','','bare',''):''}</div>
  <div class="fact">${hw[0]?check(hw[0]):''}<div class="g"><div class="muted small">Homework due next</div>${hw[0]?`<div class="big"><button data-act="open" data-id="${hw[0].id}">${esc(hw[0].title)}</button></div><div class="small ${days(hw[0].dueDate)<0?'err':'muted'}">${fmt(hw[0].dueDate)} · ${rel(hw[0].dueDate)}</div>`:'<div class="big">None</div>'}</div></div>
  <p class="scope" style="margin-top:16px">${ic('lock')}${esc(s.name)} doesn’t link to your other subjects.</p></div></div>`;
}

/* ---- materials ---- */
const row=i=>`<div class="item ${i.done?'done':''}">${i.type==='homework'?`<span style="padding-left:9px;display:grid">${check(i)}</span>`:''}<button class="open" data-act="open" data-id="${i.id}" ${i.type==='homework'?'style="grid-template-columns:0 minmax(0,1fr) auto;gap:0 9px;padding-left:0"':''}>${i.type==='homework'?'<span></span>':ic(TYPES[i.type][2])}<span class="ti">${esc(i.title||'Untitled note')}</span><span class="ex">${esc(excerpt(i))}</span><span class="mt">${i.tags.map(t=>`<span>#${esc(t)}</span>`).join('')}${i.due?`<span>${i.due} due</span>`:''}</span></button><button class="bare icon" data-act="item-menu" data-id="${i.id}" aria-haspopup="menu" aria-label="More for ${esc(name(i))}">${ic('more')}</button></div>`;
function materials(){
  const s=sub(),f=R.filter||'all';
  if(!s.items.length&&!s.topics.length)return head()+emptyBlock();
  if(R.tag){const a=s.items.filter(i=>i.tags.includes(R.tag));
    return head()+`<div class="pad"><div class="bh"><h2>#${esc(R.tag)} in ${esc(s.name)}</h2><button class="bare" data-act="materials">Show all materials</button></div><p class="scope" style="margin-bottom:10px">${ic('lock')}Only ${esc(s.name)}. Another subject can use the same tag name; the two stay separate.</p>${a.map(row).join('')||'<p class="none">Nothing has this tag yet.</p>'}</div>`}
  const show=s.items.filter(i=>f==='all'||i.type===f);
  const groups=[...s.topics,['','No topic']].map(([id,n])=>[id,n,show.filter(i=>(i.topic||'')===id)]).filter(g=>g[2].length||(f==='all'&&g[0]));
  return head()+`<div class="pad"><div class="filters" role="group" aria-label="Filter materials">${[['all','All'],...Object.entries(TYPES).map(([k,v])=>[k,v[1]])].map(([k,l])=>`<button class="pill" data-act="filter" data-id="${k}" aria-pressed="${f===k}">${l} ${k==='all'?s.items.length:s.items.filter(i=>i.type===k).length}</button>`).join('')}<button class="bare" style="margin-left:auto" data-act="new-topic">${ic('plus')}New topic</button></div>
  ${groups.map(([id,n,a])=>`<section class="topic" id="t-${id||'none'}"><div class="bh"><h2>${esc(n)}<span class="cnt">${a.length||''}</span></h2><div>${a.length&&id?practise('Practise','&topic='+id,'bare',''):''}<button class="bare icon" data-act="add-menu" data-topic="${id}" aria-haspopup="menu" aria-label="Add to ${esc(n)}">${ic('plus')}</button></div></div>${a.map(row).join('')||'<p class="none">Nothing here yet.</p>'}</section>`).join('')||`<div class="empty"><h2>No ${f==='homework'?'homework':TYPES[f][1]} in ${esc(s.name)}</h2><p><button data-act="add" data-type="${f}" style="margin-top:12px">${ic('plus')}${addOpts().find(o=>o[0]===f)[1]}</button></p></div>`}</div>`;
}

/* ---- item views ---- */
const chrome=i=>`<header class="chrome"><nav class="crumb" aria-label="Location"><button class="bare" data-act="materials" data-focus>${ic('left')}<span>${esc(sub().name)}</span></button><span class="mid">/</span><button class="mid" data-act="topic" data-id="${i.topic||''}">${esc(topicName(i.topic))}</button><span class="mid">/</span><span class="cur">${esc(i.title||'Untitled note')}</span></nav><span class="saved" role="status">${ic('check2')}<span>Saved</span></span>${practise('<span>Practise'+`<span class="phonehide">${i.type==='note'?'&nbsp;this note':i.type==='pdf'?'&nbsp;this PDF':''}</span></span>`,'&item='+i.id,'','cards')}<button class="bare icon" data-act="item-menu" data-id="${i.id}" data-in="1" aria-haspopup="menu" aria-label="More for ${esc(name(i))}">${ic('more')}</button></header>`;
const tbtn=(a,l,i)=>`<button class="icon" data-cmd="${a}" aria-label="${l}" title="${l}">${ic(i)}</button>`;
const tools=(extra='')=>`<div class="tool" role="toolbar" aria-label="Formatting">${tbtn('undo','Undo','undo')}<i></i>${tbtn('h2','Heading','heading')}${tbtn('bold','Bold','bold')}${tbtn('italic','Italic','italic')}<i></i>${tbtn('ul','List','list')}${tbtn('ol','Numbered list','listnum')}${tbtn('todo','To-do','todo')}${tbtn('quote','Quote','quote')}<i></i><button data-cmd="link" title="Link to something in ${esc(sub().name)}">${ic('link')}Link</button>${extra}</div>`;
const titleBox=i=>`<textarea class="title" rows="1" aria-label="Title" data-title="${i.id}" placeholder="Untitled note">${esc(i.title)}</textarea>`;
const metaRow=i=>`<div class="meta"><button class="chip" data-act="set-topic" data-id="${i.id}" aria-haspopup="menu" aria-label="Topic: ${esc(topicName(i.topic))}">${ic('folder')}${esc(topicName(i.topic))}</button>${i.tags.map(t=>`<button class="chip" data-act="tag" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}<button class="chip" data-act="add-tag" data-id="${i.id}">${ic('plus')}Tag</button></div>`;
const prose=(i,ph,label)=>`<div class="prose" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${label}" data-body="${i.id}" data-ph="${ph}">${i.html}</div>`;
function sib(i){const a=inTopic(i.topic),n=a.indexOf(i);return[a[n-1],a[n+1]]}
function prevNext(i,small){
  const[p,n]=sib(i);if(!p&&!n)return '';
  if(small)return `<div class="pfoot">${p?`<button data-act="open" data-id="${p.id}">${ic('left')}<span>Previous: ${esc(name(p))}</span></button>`:'<span></span>'}${n?`<button data-act="open" data-id="${n.id}"><span>Next: ${esc(name(n))}</span>${ic('right')}</button>`:''}</div>`;
  return `<nav class="pn" aria-label="In ${esc(topicName(i.topic))}">${p?`<button data-act="open" data-id="${p.id}"><span class="muted">Previous in ${esc(topicName(i.topic))}</span><span>${esc(name(p))}</span></button>`:'<span></span>'}${n?`<button data-act="open" data-id="${n.id}"><span class="muted">Next in ${esc(topicName(i.topic))}</span><span>${esc(name(n))}</span></button>`:'<span></span>'}</nav>`}
const linksBlock=i=>{const out=refsIn(i).map(item).filter(Boolean),inn=linkedFrom(i.id);const ln=x=>`<button class="ln" data-act="open" data-id="${x.id}">${ic(TYPES[x.type][2])}${esc(name(x))}</button>`;
  return `${out.length?`<div><h2>Links to</h2>${out.map(ln).join('')}</div>`:''}${inn.length?`<div><h2>Linked from</h2>${inn.map(ln).join('')}</div>`:''}`};
function itemView(i){
  if(i.type==='pdf')return pdfView(i);
  if(i.type==='homework')return hwView(i);
  if(i.type==='link')return chrome(i)+`<div class="page"><p class="muted small" style="margin-bottom:6px">${esc(new URL(i.url).host)} · Link only</p>${titleBox(i)}${metaRow(i)}<p class="muted" style="overflow-wrap:anywhere;margin-bottom:14px">${esc(i.url)}</p><div class="filters" style="margin-bottom:26px"><button data-act="open-url">${ic('globe')}Open original</button><button data-act="note-about" data-id="${i.id}">${ic('note')}Write a note about this</button></div><p class="muted" style="margin-bottom:24px">Only the link is saved. Open the original page to read it.</p><div class="rail" style="display:block;border:0;padding:0"><div style="position:static">${linksBlock(i)}</div></div>${prevNext(i)}</div>`;
  const blank=!text(i)&&!wrapHtml(i.html).querySelector('h2');
  return chrome(i)+`<div class="stick">${tools()}</div><div class="note"><article class="page">${titleBox(i)}${metaRow(i)}
  <details class="phoneonly" style="margin-bottom:18px"><summary style="min-height:32px;cursor:pointer;color:var(--t2)">Outline</summary><div class="rail" style="display:block;border:0;padding:0 0 0 6px"><div class="ol" style="position:static;gap:0"></div></div></details>
  ${blank?`<div class="starts"><span>Write, or start from</span>${Object.entries(TPL).slice(1).map(([k,v])=>`<button class="pill" data-act="tpl" data-id="${k}">${v[0]}</button>`).join('')}</div>`:''}
  ${prose(i,'Start writing. Type [[ to link to something in '+esc(sub().name)+'.','Note')}${prevNext(i)}</article>
  <aside class="rail" aria-label="About this note"><div><div><h2>Outline</h2><div class="ol"></div></div><div class="lk">${linksBlock(i)}</div>${i.cards?`<div><h2>Cards from this note</h2><div class="ln">${plural(i.cards,'card')} · ${i.due} due</div></div>`:''}</div></aside></div>`;
}
function pdfView(i){
  const p=PAGES[i.pages],m=R.show||'both';
  return chrome(i)+`<div class="pbar" style="padding:4px 14px"><button class="chip" data-act="set-topic" data-id="${i.id}" aria-haspopup="menu" aria-label="Topic: ${esc(topicName(i.topic))}">${ic('folder')}${esc(topicName(i.topic))}</button><div class="seg sp" role="group" aria-label="Show">${[['both','Both'],['pdf','PDF'],['notes','Notes']].map(([k,l])=>`<button data-act="show" data-id="${k}" aria-pressed="${m===k}">${l}</button>`).join('')}</div></div>
  <div class="pdf" data-show="${m}"><section class="pview" aria-label="PDF"><div class="pbar"><button class="bare icon" data-act="page" data-id="-1" aria-label="Previous page">${ic('left')}</button><span id="pg" role="status">Page 1 of ${p.length}</span><button class="bare icon" data-act="page" data-id="1" aria-label="Next page">${ic('right')}</button><button class="bare sp" data-act="quote-pdf" title="Select text in the PDF, then copy it to your notes">${ic('quote')}Quote in notes</button></div><div class="pages" tabindex="0" aria-label="PDF pages">${p.map((h,n)=>`<div class="paper" data-n="${n+1}">${h}<footer>${n+1}</footer></div>`).join('')}</div></section>
  <section class="pnotes" aria-label="Notes on this PDF">${tools(`<button data-act="page-ref">${ic('doc')}Page link</button>`)}${prose(i,'Write while you read. Your notes stay with this PDF.','Notes on this PDF')}${prevNext(i,1)}</section></div>`;
}
function hwView(i){
  const att=i.attached.map(item).filter(Boolean);
  return chrome(i)+`<div class="page">${titleBox(i)}<div class="hw"><div class="lab"><span>Status</span><div class="seg" role="group" aria-label="Status"><button data-act="status" data-id="0" aria-pressed="${!i.done}">To do</button><button data-act="status" data-id="1" aria-pressed="${!!i.done}">Done</button></div></div><label>Due date<input type="date" value="${i.dueDate}" data-duedate="${i.id}"></label><span class="small ${!i.done&&days(i.dueDate)<0?'err':'muted'}" style="padding-bottom:9px">${i.done?'':rel(i.dueDate)}</span></div>
  ${metaRow(i)}<section class="sec"><div class="bh"><h2>Materials for this homework</h2><button class="bare" data-act="attach" data-id="${i.id}">${ic('plus')}Attach</button></div>${att.map(x=>`<div class="lrow">${ic(TYPES[x.type][2])}<div class="g"><button class="txt" data-act="open" data-id="${x.id}">${esc(name(x))}</button></div><button class="bare icon" data-act="detach" data-id="${x.id}" aria-label="Remove ${esc(x.title)} from this homework">${ic('x')}</button></div>`).join('')||'<p class="none">Nothing attached.</p>'}</section>
  <h2 style="font-size:13.5px;letter-spacing:0;margin-bottom:6px">Notes</h2>${prose(i,'What do you need to do?','Homework notes')}${prevNext(i)}</div>`;
}
function grow(t){t.style.height='auto';t.style.height=t.scrollHeight+'px'}
function outline(){
  const hs=$$('.prose h2,.prose h3');
  $$('.ol').forEach(o=>o.innerHTML=hs.filter(h=>h.textContent.trim()).map(h=>`<button class="ln ${h.tagName==='H3'?'l3':''}" data-act="jump" data-n="${hs.indexOf(h)}">${esc(h.textContent)}</button>`).join('')||'<p class="muted">Add a heading and it shows here.</p>');
}
function save(b){
  const i=item(b.dataset.body);if(!i)return;
  i.html=b.innerHTML==='<br>'?(b.innerHTML='',''):b.innerHTML;i.edited='Today';if(i.type==='note')sub().last=i.id;
  const lk=$('.lk');if(lk)lk.innerHTML=linksBlock(i);
  if(text(i)){const st=$('.starts');st&&st.remove()}
  outline();saved();
}
function saved(){const s=$('.saved>span');if(!s)return;s.textContent='Saving…';clearTimeout(saveT);saveT=setTimeout(()=>{const x=$('.saved>span');if(x)x.textContent='Saved'},500)}

/* ---- menu, toast, dialog ---- */
let menuBtn=null;
function menu(btn,items){
  closeMenu();menuBtn=btn;const m=document.createElement('div');m.className='menu';m.setAttribute('role','menu');
  items.forEach(x=>{if(x==='-'){m.append(document.createElement('hr'));return}
    const b=document.createElement('button');b.setAttribute('role',x.on===undefined?'menuitem':'menuitemradio');if(x.on!==undefined)b.setAttribute('aria-checked',x.on);
    b.innerHTML=(x.html||ic(x.icon||'right'))+`<span>${esc(x.label)}</span>${x.on?`<span class="n">${ic('check2')}</span>`:x.n?`<span class="n">${esc(x.n)}</span>`:''}`;
    b.onclick=e=>{e.stopPropagation();closeMenu();btn.isConnected&&btn.focus();x.fn()};m.append(b)});
  document.body.append(m);btn.setAttribute('aria-expanded','true');
  const r=btn.getBoundingClientRect();
  m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+'px';
  m.style.top=(r.bottom+4+m.offsetHeight>innerHeight?Math.max(8,r.top-m.offsetHeight-4):r.bottom+4)+'px';
  $('button',m).focus();
  m.onkeydown=e=>{const a=$$('button',m),n=a.indexOf(document.activeElement);
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();a[(n+(e.key==='ArrowDown'?1:-1)+a.length)%a.length].focus()}
    else if(e.key==='Escape'){e.stopPropagation();closeMenu();btn.focus()}else if(e.key==='Tab')closeMenu()};
}
function closeMenu(){$$('.menu').forEach(m=>m.remove());if(menuBtn){menuBtn.setAttribute('aria-expanded','false');menuBtn=null}}
function toast(t,label,fn){
  const w=$('#toast');clearTimeout(toastT);w.innerHTML=`<div><span>${esc(t)}</span>${label?`<button data-t>${label}</button>`:''}<button class="bare icon" aria-label="Dismiss">${ic('x')}</button></div>`;
  $$('button',w).forEach(b=>b.onclick=()=>{w.innerHTML='';if(b.hasAttribute('data-t'))fn()});
  toastT=setTimeout(()=>w.innerHTML='',fn?12000:5000);
}
function dialog(title,body,init){
  $$('dialog').forEach(d=>d.remove());
  const d=document.createElement('dialog');d.setAttribute('aria-labelledby','dt');
  d.innerHTML=`<div class="dh"><h2 id="dt">${title}</h2><button class="bare icon" data-close aria-label="Close">${ic('x')}</button></div><div class="body">${body}</div>`;
  document.body.append(d);d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-close]'))d.close()});
  d.addEventListener('close',()=>d.remove());
  d.showModal();init&&init(d);return d;
}
const closeD=()=>$$('dialog').forEach(d=>d.close());
const topicField=(sel='')=>`<div class="stack" style="gap:8px"><label>Topic<select name="topic"><option value="">No topic</option>${sub().topics.map(([id,n])=>`<option value="${id}" ${id===sel?'selected':''}>${esc(n)}</option>`).join('')}<option value="+">New topic…</option></select></label><label data-nt hidden>New topic name<input name="newtopic" maxlength="60"></label></div>`;
const wireTopic=d=>{const s=$('[name=topic]',d);s&&(s.onchange=()=>{const n=$('[data-nt]',d);n.hidden=s.value!=='+';if(!n.hidden)$('input',n).focus()})};
function readTopic(d){const s=$('[name=topic]',d);if(!s)return '';if(s.value!=='+')return s.value;const n=$('[name=newtopic]',d).value.trim();return n?addTopic(n):''}
function addTopic(n){const t=sub().topics,ex=t.find(x=>x[1].toLowerCase()===n.toLowerCase());if(ex)return ex[0];let id=slug(n);while(t.some(x=>x[0]===id))id+='-2';t.push([id,n]);return id}
function fail(d,name,msg){const f=$(`[name=${name}]`,d),e=$(`#e-${name}`,d);f.setAttribute('aria-invalid','true');f.setAttribute('aria-describedby','e-'+name);e.textContent=msg;f.focus()}
const clearFail=d=>$$('[aria-invalid]',d).forEach(f=>{f.removeAttribute('aria-invalid');$('#e-'+f.name,d).textContent=''});
const errP=n=>`<span class="err" id="e-${n}" role="alert"></span>`;

/* ---- add ---- */
function addMenu(btn,topic){menu(btn,addOpts().map(([t,l,i])=>({icon:i,label:l,fn:()=>add(t,topic)})))}
/* Notes are written in new-note.html. It doesn't know subjects made only in this page, so those keep the form here. */
const notePage=()=>!sub().made||sub().inGraph;
function add(type,topic=''){
  if(type==='note'&&notePage()){location.href=link('new-note',topic?'&topic='+encodeURIComponent(topic):'');return}
  const d=dialog(`Add to ${esc(sub().name)}`,'<div class="seg types" role="group" aria-label="Type"></div><div class="form" style="margin-top:16px"></div>');
  const show=t=>{clearInterval(uploadT);const keep=$('[name=topic]',d);if(keep&&keep.value!=='+')topic=keep.value;
    $('.types',d).innerHTML=Object.entries(TYPES).filter(([k])=>k!=='note'||!notePage()).map(([k,v])=>`<button type="button" data-k="${k}" aria-pressed="${k===t}">${v[0]}</button>`).join('');
    $$('.types button',d).forEach(b=>b.onclick=()=>{show(b.dataset.k);$(`.types [data-k=${b.dataset.k}]`,d).focus()});
    forms[t](d,$('.form',d),topic);wireTopic(d)};
  show(type);const f=$('.form input:not([type=radio]):not([type=checkbox]),.form .files button',d);f&&f.focus();
}
const actions=(label)=>`<div class="da"><button type="button" data-close>Cancel</button><button class="primary">${label}</button></div>`;
const forms={
note(d,f,topic){
  f.innerHTML=`<form class="stack" novalidate><label>Title<input name="title" maxlength="200" placeholder="Untitled note"></label>${topicField(topic)}<fieldset><legend>Start from</legend><div class="tpl">${Object.entries(TPL).map(([k,v],n)=>`<label class="opt"><input type="radio" name="tpl" value="${k}" ${n?'':'checked'}><span><b>${v[0]}</b><small>${v[1]}</small></span></label>`).join('')}</div></fieldset>${actions('Create note')}</form>`;
  $('form',f).onsubmit=e=>{e.preventDefault();newNote($('[name=title]',f).value.trim()||'Untitled note',readTopic(d),TPL[$('[name=tpl]:checked',f).value][2])}},
pdf(d,f,topic){
  f.innerHTML=`<div class="stack">${topicField(topic)}<div class="lab"><span>Choose a file <span class="muted">· sample files, nothing leaves this page</span></span><div class="files">${FILES.map((x,n)=>`<button type="button" data-n="${n}">${ic('doc')}<span class="fn">${x[0]}</span><span class="muted">${x[1]}</span></button>`).join('')}</div></div><div class="da"><button type="button" data-close>Cancel</button></div></div>`;
  $$('.files button',f).forEach(b=>b.onclick=()=>upload(d,f,FILES[b.dataset.n],readTopic(d)))},
link(d,f,topic){
  f.innerHTML=`<form class="stack" novalidate><label>Link<input name="url" type="url" inputmode="url" placeholder="https://">${errP('url')}</label><label>Title (optional)<input name="title" maxlength="300"></label>${topicField(topic)}<p class="muted">Only the link is saved. Orbyn doesn’t fetch the page.</p>${actions('Save link')}</form>`;
  $('form',f).onsubmit=e=>{e.preventDefault();clearFail(d);let u;const v=$('[name=url]',f).value.trim();
    try{u=new URL(v);if(!/^https?:$/.test(u.protocol))throw 0}catch(_){return fail(d,'url','Enter a full link that starts with https://')}
    const dup=sub().items.find(i=>i.url===u.href);if(dup)return fail(d,'url',`Already in ${sub().name} as “${dup.title}”.`);
    put(I(uid(slug(u.host)),'link',$('[name=title]',f).value.trim()||u.host+(u.pathname==='/'?'':u.pathname),readTopic(d),{url:u.href,edited:'Today'}))}},
homework(d,f,topic){
  const a=sub().items.filter(i=>i.type!=='homework');
  f.innerHTML=`<form class="stack" novalidate><label>What is it?<input name="title" maxlength="200">${errP('title')}</label><label>Due date<input name="date" type="date">${errP('date')}</label>${topicField(topic)}<div class="lab"><span>Status</span><div><div class="seg" role="group" aria-label="Status"><button type="button" aria-pressed="true">To do</button><button type="button" aria-pressed="false">Done</button></div></div></div>${a.length?`<fieldset><legend>Attach materials (optional)</legend><div class="stack" style="gap:4px">${a.map(i=>`<label class="opt"><input type="checkbox" value="${i.id}"><span>${esc(name(i))}</span></label>`).join('')}</div></fieldset>`:''}${actions('Add homework')}</form>`;
  const st=$$('.form .seg button',d);st.forEach(b=>b.onclick=()=>st.forEach(x=>x.setAttribute('aria-pressed',x===b)));
  $('form',f).onsubmit=e=>{e.preventDefault();clearFail(d);const t=$('[name=title]',f).value.trim(),dt=$('[name=date]',f).value;
    if(!t)return fail(d,'title','Give the homework a name.');if(!dt)return fail(d,'date','Pick a due date.');
    put(I(uid(slug(t)),'homework',t,readTopic(d),{dueDate:dt,done:st[1].getAttribute('aria-pressed')==='true',edited:'Today',attached:$$(':checked[type=checkbox]',f).map(x=>x.value)}))}}
};
function put(i){sub().items.push(i);closeD();go({view:'materials'});toast(`Added to ${topicName(i.topic)} in ${sub().name}.`,'Open',()=>item(i.id)&&go({view:'item',id:i.id}))}
function newNote(title,topic,html){const i=I(uid(slug(title)),'note',title==='Untitled note'?'':title,topic,{html,edited:'Today'});sub().items.push(i);sub().last=i.id;closeD();go({view:'item',id:i.id});const p=i.title?$('.prose'):$('.title');p.focus()}
function upload(d,f,file,topic){
  let p=0,said=0;const t0=Date.now();f.innerHTML=`<div class="stack"><div><b style="font-weight:500">${file[0]}</b> <span class="muted">${file[1]}</span></div><div class="prog" role="progressbar" aria-label="Adding PDF" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><p class="muted" role="status">Reading the file…</p><div class="da"><button type="button" data-stop>Cancel</button></div></div>`;
  $('.types',d).hidden=true;const back=()=>{clearInterval(uploadT);$('.types',d).hidden=false;forms.pdf(d,f,topic);wireTopic(d);$('.files button',f).focus()};
  $('[data-stop]',f).onclick=back;$('[data-stop]',f).focus();
  uploadT=setInterval(()=>{if(!d.open)return clearInterval(uploadT);p=Math.min(100,Math.round((Date.now()-t0)/22));$('.prog i',f).style.width=p+'%';$('.prog',f).setAttribute('aria-valuenow',p);
    if(p>=40&&!said){said=1;if(file[2]){clearInterval(uploadT);f.innerHTML=`<div class="stack"><div class="box bad" role="alert"><b style="font-weight:500">Couldn’t read ${file[0]}</b><p>The file is damaged or has a password. Nothing was added.</p></div><div class="da"><button data-close type="button">Close</button><button class="primary" type="button" data-again>Choose another file</button></div></div>`;$('[data-again]',f).onclick=back;$('[data-again]',f).focus();return}
      $('[role=status]',f).textContent='Encrypting on this device…'}
    if(p>=100){clearInterval(uploadT);put(I(uid(slug(file[0].replace(/\.pdf$/,''))),'pdf',file[0],topic,{size:file[1],pages:'generic',edited:'Today'}))}},110);
}

/* ---- search and link picker ---- */
function finder(o){
  const d=dialog(o.title,`<input type="text" role="combobox" aria-expanded="true" aria-controls="res" aria-label="${o.title}" placeholder="${o.ph}" autocomplete="off"><p class="scope" style="margin-top:10px">${ic('lock')}${o.scope}</p><div class="res" id="res" role="listbox"></div>`);
  const inp=$('input',d),res=$('.res',d);let n=0;
  const mark=()=>{$$('button',res).forEach((b,k)=>{b.classList.toggle('cur',k===n);b.setAttribute('aria-selected',k===n);b.id='r'+k});inp.setAttribute('aria-activedescendant','r'+n)};
  const run=()=>{n=0;const v=inp.value.trim().toLowerCase(),hits=o.find(v);
    res.innerHTML=hits.map(h=>`<button role="option" tabindex="-1">${ic(h.icon)}<span class="g">${esc(h.label)}<small>${esc(h.sub)}</small></span></button>`).join('')||`<p class="muted" role="status" style="padding:10px">Nothing in ${esc(sub().name)} matches “${esc(inp.value.trim())}”.</p>`;
    $$('button',res).forEach((b,k)=>b.onclick=()=>{d.close();hits[k].fn()});mark()};
  inp.oninput=run;inp.onkeydown=e=>{const a=$$('button',res);if(!a.length)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();n=(n+(e.key==='ArrowDown'?1:-1)+a.length)%a.length;mark();a[n].scrollIntoView({block:'nearest'})}else if(e.key==='Enter'){e.preventDefault();a[n].click()}};
  run();inp.focus();
}
const hitItem=(i,fn)=>({icon:TYPES[i.type][2],label:i.title||'Untitled note',sub:`${TYPES[i.type][0]} · ${topicName(i.topic)}`,fn});
function search(){const s=sub();finder({title:`Search ${esc(s.name)}`,ph:'Notes, PDFs, links, homework, topics, tags',scope:`Searching ${esc(s.name)} only. To search another subject, switch to it first.`,
  find:v=>[...s.items.filter(i=>!v||(i.title+' '+text(i)+' '+(i.url||'')).toLowerCase().includes(v)).sort((a,b)=>b.title.toLowerCase().includes(v)-a.title.toLowerCase().includes(v)).map(i=>hitItem(i,()=>go({view:'item',id:i.id}))),
  ...(v?s.topics.filter(t=>t[1].toLowerCase().includes(v)).map(t=>({icon:'folder',label:t[1],sub:'Topic',fn:()=>toTopic(t[0])})):[]),
  ...(v?s.tags.filter(t=>('#'+t).toLowerCase().includes(v)).map(t=>({icon:'hash',label:'#'+t,sub:'Tag',fn:()=>go({view:'materials',tag:t})})):[])]})}
function linkPicker(self){const s=sub(),b=$('.prose'),r=range;finder({title:'Link to',ph:`Find something in ${esc(s.name)}`,scope:`Showing ${esc(s.name)} only. Links can’t cross subjects.`,
  find:v=>s.items.filter(i=>i.id!==self&&(!v||i.title.toLowerCase().includes(v))).map(i=>hitItem(i,()=>{insert(b,r,ref(i.id,i.title||'Untitled note',TYPES[i.type][2])+'&nbsp;')}))})}
function insert(b,r,html){
  b.focus();const sel=getSelection();
  if(r&&b.contains(r.startContainer)){sel.removeAllRanges();sel.addRange(r)}else{const e=document.createRange();const l=b.lastElementChild;e.selectNodeContents(l&&/^(P|DIV)$/.test(l.tagName)&&!l.classList.contains('cornell')?l:b);e.collapse(false);sel.removeAllRanges();sel.addRange(e)}
  const x=sel.getRangeAt(0);x.deleteContents();const t=document.createElement('template');t.innerHTML=html;const last=t.content.lastChild;x.insertNode(t.content);x.setStartAfter(last);x.collapse(true);sel.removeAllRanges();sel.addRange(x);save(b);
}

/* ---- move to another subject ---- */
function moveDialog(id){
  const i=item(id),s=sub(),others=Object.values(S).filter(x=>x.id!==cur);
  const out=refsIn(i).map(item).filter(Boolean),inn=s.items.filter(x=>x.id!==id&&refsIn(x).includes(id)),hwIn=s.items.filter(x=>(x.attached||[]).includes(id)),att=(i.attached||[]).map(item).filter(Boolean);
  const names=a=>a.map(x=>'“'+esc(name(x))+'”').join(', ');
  const rows=[];
  const all=[...new Set([...out,...inn])];
  if(all.length)rows.push(['link',`<b>${plural(out.length+inn.length,'link')} will be removed.</b> ${names(all)} ${all.length>1?'stay':'stays'} in ${esc(s.name)}. The words stay as plain text.`]);
  if(hwIn.length)rows.push(['todo',`<b>It will be detached from ${plural(hwIn.length,'homework item')}:</b> ${names(hwIn)}.`]);
  if(att.length)rows.push(['clip',`<b>${plural(att.length,'attached material')} will stay behind:</b> ${names(att)}.`]);
  rows.push(['cards',i.cards?`<b>${plural(i.cards,'card')} will move with it</b>, ${i.due} due now. ${i.cards===1?'Its':'Their'} review dates stay the same.`:'<b>No cards</b> are made from this.']);
  if(i.tags.length)rows.push(['hash',`<b>Tags</b> ${i.tags.map(t=>'#'+esc(t)).join(', ')} will become <span data-to></span> tags.`]);
  dialog('Move to another subject',`<form class="stack"><p>“${esc(i.title||'Untitled note')}” will leave ${esc(s.name)}.</p><label>Subject<select name="to">${others.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label><label>Topic<select name="tt"></select></label><div class="box impact">${rows.map(r=>`<div>${ic(r[0])}<span>${r[1]}</span></div>`).join('')}</div>${actions('')}</form>`,d=>{
    const sel=$('[name=to]',d),sync=()=>{const t=S[sel.value];$('[name=tt]',d).innerHTML='<option value="">No topic</option>'+t.topics.map(x=>`<option value="${x[0]}">${esc(x[1])}</option>`).join('');$$('[data-to]',d).forEach(e=>e.textContent=t.name);$('.primary',d).textContent='Move to '+t.name};
    sel.onchange=sync;sync();
    $('form',d).onsubmit=e=>{e.preventDefault();doMove(i,S[sel.value],$('[name=tt]',d).value)}});
}
function unlink(html,test){const w=wrapHtml(html);$$('[data-ref]',w).forEach(a=>{if(test(a.dataset.ref))a.replaceWith(a.textContent)});return w.innerHTML}
function doMove(i,to,topic){
  undo={S:structuredClone(S),cur,R};const from=sub();
  from.items=from.items.filter(x=>x!==i);from.items.forEach(x=>{x.html=unlink(x.html,r=>r===i.id);if(x.attached)x.attached=x.attached.filter(a=>a!==i.id)});
  if(from.last===i.id)from.last=(from.items.find(x=>x.type==='note')||{}).id;
  i.html=unlink(i.html,()=>true);if(i.attached)i.attached=[];i.topic=topic;i.id=uid(i.id,to);
  i.tags.forEach(t=>to.tags.includes(t)||to.tags.push(t));to.items.push(i);
  closeD();go({view:'materials'},'replace');
  toast(`Moved to ${to.name}.`,'Undo',()=>{S=undo.S;cur=undo.cur;go(undo.R,'replace');toast('Move undone. Links and cards are back.')});
}

/* ---- other actions ---- */
const toTopic=id=>{go({view:'materials'});const t=document.getElementById('t-'+(id||'none'));t&&t.scrollIntoView({block:'start'})};
function itemMenu(btn,id,inside){const i=item(id);menu(btn,[...(inside?[]:[{icon:'edit',label:'Open',fn:()=>go({view:'item',id})}]),
  {icon:'folder',label:'Change topic',fn:()=>topicMenu(btn,id)},{icon:'hash',label:'Add a tag',fn:()=>tagDialog(id)},{icon:'cards',label:'Practise this',fn:()=>out(link('quiz-build','&item='+id))},'-',{icon:'share',label:'Move to another subject…',fn:()=>moveDialog(id)}])}
function topicMenu(btn,id){const i=item(id),set=t=>{i.topic=t;draw();toast(`“${name(i)}” is now in ${topicName(t)}.`)};
  menu(btn.isConnected?btn:$('#main'),[...sub().topics.map(([t,n])=>({icon:'folder',label:n,on:i.topic===t,fn:()=>set(t)})),{icon:'x',label:'No topic',on:!i.topic,fn:()=>set('')},'-',{icon:'plus',label:'New topic…',fn:()=>topicDialog(set)}])}
function topicDialog(fn){dialog('New topic',`<form class="stack" novalidate><label>Name<input name="name" maxlength="60">${errP('name')}</label>${actions('Add topic')}</form>`,d=>{$('input',d).focus();$('form',d).onsubmit=e=>{e.preventDefault();const n=$('input',d).value.trim();if(!n)return fail(d,'name','Give the topic a name.');const id=addTopic(n);d.close();fn?fn(id):draw()}})}
function tagDialog(id){const i=item(id),s=sub(),left=s.tags.filter(t=>!i.tags.includes(t));dialog('Add a tag',`<form class="stack" novalidate><label>Tag<input name="tag" maxlength="40">${errP('tag')}</label>${left.length?`<div class="filters" style="margin:0">${left.map(t=>`<button type="button" class="pill" data-tg="${esc(t)}">#${esc(t)}</button>`).join('')}</div>`:''}<p class="scope">${ic('lock')}These are ${esc(s.name)}’s tags only.</p>${actions('Add tag')}</form>`,d=>{
  const put=t=>{t=t.replace(/^#/,'').trim();if(!t)return fail(d,'tag','Type a tag name.');t=s.tags.find(x=>x.toLowerCase()===t.toLowerCase())||t;if(!s.tags.includes(t))s.tags.push(t);if(!i.tags.includes(t))i.tags.push(t);d.close();draw()};
  $('input',d).focus();$$('[data-tg]',d).forEach(b=>b.onclick=()=>put(b.dataset.tg));$('form',d).onsubmit=e=>{e.preventDefault();put($('input',d).value)}})}
function attachDialog(id){const i=item(id),a=sub().items.filter(x=>x.type!=='homework');dialog('Attach materials',`<form class="stack"><p class="scope">${ic('lock')}Showing ${esc(sub().name)} only.</p><div class="stack" style="gap:4px">${a.map(x=>`<label class="opt"><input type="checkbox" value="${x.id}" ${i.attached.includes(x.id)?'checked':''}><span>${esc(name(x))}</span></label>`).join('')||'<p class="muted">Add a note, PDF or link first.</p>'}</div>${actions('Save')}</form>`,d=>{$('form',d).onsubmit=e=>{e.preventDefault();i.attached=$$(':checked',d).map(x=>x.value);d.close();draw()}})}
function examDialog(){const s=sub();dialog('Exam date',`<form class="stack"><label>${esc(s.name)} exam<input type="date" name="d" value="${s.exam}"></label><div class="da">${s.exam?'<button type="button" data-rm style="margin-right:auto">Remove date</button>':''}<button type="button" data-close>Cancel</button><button class="primary">Save</button></div></form>`,d=>{const rm=$('[data-rm]',d);if(rm)rm.onclick=()=>{s.exam='';d.close();draw()};$('form',d).onsubmit=e=>{e.preventDefault();s.exam=$('input',d).value;d.close();draw()}})}
function subjectDialog(){dialog('New subject',`<form class="stack" novalidate><label>Name<input name="name" maxlength="60" placeholder="Chemistry">${errP('name')}</label><fieldset><legend>Colour</legend><div class="filters" style="margin:0">${Object.keys(COLORS).map(c=>`<label class="opt" style="align-items:center"><input type="radio" name="c" value="${c}" ${c==='purple'?'checked':''} style="margin:0"><span class="dot" style="--c:${COLORS[c]}"></span><span>${c[0].toUpperCase()+c.slice(1)}</span></label>`).join('')}</div></fieldset><label>Exam date (optional)<input name="ex" type="date"></label>${actions('Create subject')}</form>`,d=>{$('[name=name]',d).focus();$('form',d).onsubmit=e=>{e.preventDefault();clearFail(d);const n=$('[name=name]',d).value.trim();if(!n)return fail(d,'name','Give the subject a name.');if(Object.values(S).some(s=>s.name.toLowerCase()===n.toLowerCase()))return fail(d,'name','You already have a subject with this name.');let id=slug(n);while(Object.hasOwn(S,id))id+='-2';S[id]={id,name:n,color:$('[name=c]:checked',d).value,exam:$('[name=ex]',d).value,last:'',tags:[],topics:[],items:[],made:1};cur=id;closeD();go({view:'overview'})}})}
const theme=t=>{document.documentElement.dataset.theme=t;store.set('orbyn-mock-theme',t);drawSide()};
function out(href){if(sub().made&&!(sub().inGraph&&href.includes('subjects-graph')))return toast(`${sub().name} was made here, so the other mocks don’t know it. Try Biology.`);location.href=href}
const closeSide=()=>{$('#side').classList.remove('open');$('.scrim').classList.remove('open');$('#burger').setAttribute('aria-expanded','false')};
const paperAt=()=>{const p=$('.pages'),top=p.getBoundingClientRect().top+p.clientHeight/3;return $$('.paper',p).filter(x=>x.getBoundingClientRect().top<=top).length||1};
const toPage=n=>{const p=$('.pages'),x=$(`.paper[data-n="${n}"]`);if(x)p.scrollTo({top:p.scrollTop+x.getBoundingClientRect().top-p.getBoundingClientRect().top-10,behavior:'smooth'})};
const A={
 overview:()=>go({view:'overview'}),materials:()=>go({view:'materials'}),filter:b=>go({view:'materials',filter:b.dataset.id},'replace'),
 tag:b=>go({view:'materials',tag:b.dataset.tag}),topic:b=>toTopic(b.dataset.id),open:b=>go({view:'item',id:b.dataset.id}),
 switch:b=>b.dataset.id===cur?go({view:'overview'}):switchTo(b.dataset.id),
 subjects:b=>menu(b,[...Object.values(S).map(s=>({html:dot(s),label:s.name,on:s.id===cur,fn:()=>s.id!==cur&&switchTo(s.id)})),'-',{icon:'plus',label:'New subject…',fn:subjectDialog}]),
 'new-subject':subjectDialog,'new-topic':()=>topicDialog(),'add-menu':b=>addMenu(b,b.dataset.topic||''),add:b=>add(b.dataset.type),
 'item-menu':b=>itemMenu(b,b.dataset.id,b.dataset.in),'set-topic':b=>topicMenu(b,b.dataset.id),'add-tag':b=>tagDialog(b.dataset.id),
 toggle:b=>{const i=item(b.dataset.id);i.done=!i.done;draw();toast(i.done?`“${i.title}” is done.`:`“${i.title}” is back to do.`,'Undo',()=>{i.done=!i.done;draw()})},
 status:b=>{item(R.id).done=b.dataset.id==='1';draw();saved();$(`[data-act=status][data-id="${b.dataset.id}"]`).focus()},
 attach:b=>attachDialog(b.dataset.id),detach:b=>{const i=item(R.id);i.attached=i.attached.filter(x=>x!==b.dataset.id);draw()},
 exam:examDialog,search,theme:b=>{theme(b.dataset.id);$(`[data-act=theme][data-id=${b.dataset.id}]`).focus()},
 existing:b=>toast(`${b.dataset.name} is in the app today. It isn’t part of this mock.`),
 'open-url':()=>toast('Sample link. The mock doesn’t open outside pages.'),
 'note-about':b=>{const i=item(b.dataset.id);newNote('Notes on '+i.title,i.topic,`<p>${ref(i.id,i.title,'link')}</p><p><br></p>`)},
 tpl:b=>{const i=item(R.id);i.html=TPL[b.dataset.id][2];draw();$('.prose').focus()},
 jump:b=>{const h=$$('.prose h2,.prose h3')[b.dataset.n];const det=b.closest('details');if(det)det.open=false;h.scrollIntoView({block:'start',behavior:'smooth'})},
 show:b=>{R={...R,show:b.dataset.id};draw();$(`[data-act=show][data-id=${b.dataset.id}]`).focus()},
 page:b=>toPage(paperAt()+ +b.dataset.id),
 'page-ref':()=>insert($('.prose'),range,pref(paperAt())+'&nbsp;'),
 'quote-pdf':()=>{const s=getSelection(),t=String(s).trim(),p=s.anchorNode&&s.anchorNode.parentElement.closest('.paper');if(!t||!p)return toast('Select text in the PDF first.');const b=$('.prose');b.insertAdjacentHTML('beforeend',`<blockquote>${esc(t)} ${pref(p.dataset.n)}</blockquote><p><br></p>`);save(b);if($('.pdf').dataset.show==='pdf')toast('Quote added to your notes.');b.scrollTop=b.scrollHeight}
};
function cmd(c){
  const b=$('.prose');if(c==='link')return linkPicker(R.id);
  if(range&&b.contains(range.startContainer)){b.focus();const s=getSelection();s.removeAllRanges();s.addRange(range)}else if(document.activeElement!==b){b.focus();const s=getSelection();s.selectAllChildren(b);s.collapseToEnd()}
  const x=(k,v)=>document.execCommand(k,false,v),block=t=>x('formatBlock',document.queryCommandValue('formatBlock').toLowerCase()===t?'p':t);
  ({undo:()=>x('undo'),bold:()=>x('bold'),italic:()=>x('italic'),ul:()=>x('insertUnorderedList'),ol:()=>x('insertOrderedList'),h2:()=>block('h2'),quote:()=>block('blockquote'),todo:()=>{const sel=getSelection();let n=sel.anchorNode;while(n&&n.parentNode!==b&&n!==b)n=n.parentNode;const t=document.createElement('template');t.innerHTML=todo('<br>');const e=t.content.firstChild;if(n&&n!==b)n.after(e);else b.append(e);const r=document.createRange();r.setStart(e.lastChild,0);sel.removeAllRanges();sel.addRange(r)}})[c]();save(b);
}
function follow(a){if(a.dataset.page){if(R.show==='notes'){R={...R,show:'both'};draw()}return toPage(a.dataset.page)}if(item(a.dataset.ref))go({view:'item',id:a.dataset.ref})}

/* ---- events ---- */
document.addEventListener('mousedown',e=>{if(e.target.closest('[data-cmd],[data-act=page-ref],[data-act=quote-pdf]'))e.preventDefault()});
document.addEventListener('click',e=>{
  if(!e.target.closest('.menu')&&menuBtn&&!menuBtn.contains(e.target))closeMenu();
  const r=e.target.closest('.prose .ref');if(r){e.preventDefault();return follow(r)}
  const k=e.target.closest('.prose .check');if(k){k.setAttribute('aria-checked',k.getAttribute('aria-checked')!=='true');return save(k.closest('.prose'))}
  const o=e.target.closest('a[data-out]');if(o&&sub().made){e.preventDefault();return out(o.href)}
  const c=e.target.closest('[data-cmd]');if(c)return cmd(c.dataset.cmd);
  const b=e.target.closest('[data-act]');if(b){if(menuBtn===b)return closeMenu();A[b.dataset.act](b)}
});
document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!$('dialog[open]')){closeMenu();search()}}
  if(e.key==='Escape'&&$('#side').classList.contains('open')){closeSide();$('#burger').focus()}
  if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('.prose .ref,.prose .check')){e.preventDefault();e.target.click()}
});
document.addEventListener('selectionchange',()=>{const s=getSelection(),b=$('.prose');if(s.rangeCount&&b&&b.contains(s.anchorNode))range=s.getRangeAt(0).cloneRange()});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.matches('.prose')){save(t);const s=getSelection(),n=s.anchorNode;if(n&&n.nodeType===3&&n.data.slice(0,s.anchorOffset).endsWith('[[')){const at=s.anchorOffset;n.deleteData(at-2,2);const r=document.createRange();r.setStart(n,at-2);r.collapse(true);range=r;save(t);linkPicker(R.id)}}
  else if(t.dataset.title){const i=item(t.dataset.title);i.title=t.value.replace(/\n/g,' ');grow(t);const c=$('.crumb .cur');c.textContent=i.title||'Untitled note';saved();
    Object.values(sub().items).forEach(x=>{const w=wrapHtml(x.html);const a=$$(`[data-ref="${i.id}"]`,w);if(a.length){a.forEach(l=>l.lastChild.textContent=i.title);x.html=w.innerHTML}})}
});
document.addEventListener('change',e=>{if(e.target.dataset.duedate&&e.target.value){item(e.target.dataset.duedate).dueDate=e.target.value;draw();saved()}});
document.addEventListener('paste',e=>{if(e.target.closest&&e.target.closest('.prose')){e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))}});
document.addEventListener('scroll',e=>{if(e.target.classList&&e.target.classList.contains('pages'))$('#pg').textContent=`Page ${paperAt()} of ${$$('.paper').length}`},true);
addEventListener('resize',()=>$$('.title').forEach(grow));
$('#burger').onclick=()=>{$('#side').classList.add('open');$('.scrim').classList.add('open');$('#burger').setAttribute('aria-expanded','true');$('#side .searchbtn').focus()};
$('.scrim').onclick=closeSide;

/* ---- start ---- */
{const t=q.get('theme')||store.get('orbyn-mock-theme');document.documentElement.dataset.theme=['light','dark','dim'].includes(t)?t:matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'}
const startItem=q.get('item'),startTopic=q.get('topic');
if(startItem&&item(startItem))go({view:'item',id:startItem},'replace');
else if(startTopic&&sub().topics.some(t=>t[0]===startTopic)){go({view:'materials'},'replace');document.getElementById('t-'+startTopic).scrollIntoView()}
else go({view:q.get('view')==='materials'?'materials':'overview'},'replace');
if(q.get('subject')&&q.get('subject')!==cur)toast('That subject isn’t in this mock. Showing Biology.');
