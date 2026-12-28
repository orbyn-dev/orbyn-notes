/* Planned: shared sample data for the Study and Quiz mocks. Not product code.
   Load with <script src="quiz-data.js"></script>. Everything is on window.QZ. */
(()=>{"use strict";
const SUBJECTS={
  /* item: the matching id in subject-space.html */
  biology:{name:"Biology",color:"green",exam:"12 Feb 2027",topics:["Cells","Respiration","Genetics"],mats:[
    {id:"resp",item:"cell-respiration",date:"2026-12-27",kind:"note",name:"Cell respiration",topics:["Respiration"]},
    {id:"cell",item:"cell-structure",date:"2026-12-14",kind:"note",name:"Cell structure",topics:["Cells"]},
    {id:"ch5",item:"chapter-5",date:"2026-12-19",kind:"pdf",name:"Chapter 5 - Respiration.pdf",topics:["Respiration","Cells"]},
    {id:"krebs",item:"krebs-link",date:"2026-12-17",kind:"link",name:"Krebs cycle explained",topics:["Respiration"]},
    {id:"work",item:"respiration-worksheet",date:"2026-12-18",kind:"homework",name:"Respiration worksheet",topics:["Respiration"],due:"8 Jan 2027"}]},
  maths:{name:"Maths",color:"blue",exam:"19 Feb 2027",topics:["Algebra","Calculus"],mats:[
    {id:"quad",item:"quadratics",date:"2026-12-12",kind:"note",name:"Quadratic equations",topics:["Algebra"]},
    {id:"diff",item:"differentiation",date:"2026-12-22",kind:"note",name:"Differentiation rules",topics:["Calculus"]},
    {id:"sheet",item:"formula-sheet",date:"2026-12-11",kind:"pdf",name:"Algebra formula sheet.pdf",topics:["Algebra"]},
    {id:"chain",item:"chain-rule",date:"2026-12-21",kind:"link",name:"Chain rule, step by step",topics:["Calculus"]},
    {id:"set",item:"problem-set",date:"2026-12-16",kind:"homework",name:"Quadratics problem set",topics:["Algebra"],due:"11 Jan 2027"}]},
  history:{name:"History",color:"amber",exam:null,topics:["Cold War"],mats:[
    {id:"cold",item:"timeline",date:"2026-12-10",kind:"note",name:"Cold War timeline",topics:["Cold War"]},
    {id:"cuba",item:"cuba",date:"2026-12-09",kind:"note",name:"Cuban Missile Crisis",topics:["Cold War"]},
    {id:"unit3",item:"unit-3",date:"2026-12-08",kind:"pdf",name:"Unit 3 - Cold War.pdf",topics:["Cold War"]},
    {id:"berlin",item:"berlin",date:"2026-12-09",kind:"link",name:"Berlin Wall archive",topics:["Cold War"]}]}
};
/* [id, material, place, topic, level, question, options with the right one first, index to show it at, explanation, source passage] */
const RAW={
biology:[
 ["b1","resp","Paragraph 1","Respiration",1,"Where in the cell does glycolysis take place?",["Cytoplasm","Mitochondrial matrix","Inner mitochondrial membrane","Nucleus"],2,"The enzymes for glycolysis are in the cytoplasm. Only the later stages happen in the mitochondria.","Glycolysis happens in the cytoplasm. It splits one glucose molecule into two molecules of pyruvate and does not need oxygen."],
 ["b2","resp","Paragraph 2","Respiration",2,"What is the net gain of ATP from glycolysis for each glucose molecule?",["2 ATP","1 ATP","4 ATP","36 ATP"],1,"Glycolysis makes 4 ATP but spends 2 at the start, so the net gain is 2.","Glycolysis uses 2 ATP to get started and makes 4 ATP, so the net gain is 2 ATP for each glucose."],
 ["b3","ch5","Page 94","Respiration",1,"What is the final electron acceptor in aerobic respiration?",["Oxygen","Carbon dioxide","NAD⁺","Water"],0,"Oxygen takes the electrons at the end of the chain. Water is what forms, not what accepts them.","At the end of the electron transport chain, oxygen accepts electrons and hydrogen ions to form water."],
 ["b4","ch5","Page 95","Respiration",2,"What drives ATP synthase during oxidative phosphorylation?",["Hydrogen ions flowing back down their gradient","Glucose crossing the inner membrane","Oxygen binding directly to ADP","Heat released by the Krebs cycle"],3,"Electron transport pumps hydrogen ions across the inner membrane. Their flow back through ATP synthase powers ATP production.","Hydrogen ions flow back down their gradient through ATP synthase. This flow drives the enzyme to join ADP and phosphate."],
 ["b5","krebs","Section 2","Respiration",2,"How many times does the Krebs cycle turn for each glucose molecule?",["Twice","Once","Four times","Six times"],1,"One glucose gives two acetyl-CoA, and each one drives a single turn.","Each glucose gives two pyruvate, and so two acetyl-CoA. The cycle turns once for each acetyl-CoA."],
 ["b6","krebs","Section 1","Respiration",1,"Where does the Krebs cycle take place in animal cells?",["Mitochondrial matrix","Cytoplasm","Outer mitochondrial membrane","Ribosome"],3,"The Krebs cycle enzymes are in the matrix, the fluid inside the inner membrane.","In animal cells the Krebs cycle runs in the mitochondrial matrix, the fluid inside the inner membrane."],
 ["b7","work","Box above question 2","Respiration",1,"What do human muscle cells make from pyruvate when oxygen runs short?",["Lactate","Ethanol","Acetyl-CoA","Starch"],2,"Human cells reduce pyruvate to lactate. Yeast is the organism that makes ethanol.","During a sprint, muscle cells can run short of oxygen. They then turn pyruvate into lactate."],
 ["b8","work","Box above question 4","Respiration",2,"Why does making lactate allow glycolysis to continue?",["It turns NADH back into NAD⁺","It releases extra oxygen","It supplies the cell with glucose","It carries ATP into the mitochondria"],0,"Glycolysis needs NAD⁺. Making lactate uses NADH and frees NAD⁺ to be used again.","Turning pyruvate into lactate changes NADH back into NAD⁺. Glycolysis needs this NAD⁺ to keep going."],
 ["b9","ch5","Page 93","Respiration",1,"Which gas is released by the link reaction and the Krebs cycle?",["Carbon dioxide","Oxygen","Hydrogen","Nitrogen"],2,"Carbon atoms from pyruvate leave as carbon dioxide during these two stages.","The link reaction and the Krebs cycle both release carbon dioxide as carbon atoms are removed."],
 ["b10","cell","Paragraph 2","Cells",1,"Where in a cell are proteins made?",["Ribosomes","Lysosomes","Vacuoles","Centrioles"],1,"Ribosomes join amino acids together in the order set by messenger RNA.","Ribosomes make proteins by joining amino acids. Some float in the cytoplasm and some sit on the rough ER."],
 ["b11","cell","Paragraph 4","Cells",1,"Which structure do plant cells have that animal cells do not?",["Cell wall","Mitochondria","Ribosomes","Cell membrane"],3,"Plant cells have a cellulose wall outside the membrane. The other three are found in both.","Plant cells have a cellulose cell wall, chloroplasts and a large permanent vacuole. Animal cells have none of these."],
 ["b12","cell","Paragraph 1","Cells",1,"Which structure controls what enters and leaves a cell?",["Cell membrane","Cell wall","Nucleus","Cytoplasm"],0,"The membrane is partially permeable. The cell wall gives support but lets most small molecules through.","The cell membrane is partially permeable. It controls which substances enter and leave the cell."],
 ["b13","ch5","Page 90","Cells",2,"How do the folds in the inner mitochondrial membrane help the cell?",["They give more surface area for making ATP","They store glucose until it is needed","They keep oxygen out of the matrix","They copy the DNA of the cell"],2,"The folds, called cristae, leave room for more electron transport proteins and ATP synthase.","The inner membrane is folded into cristae. The folds give a large surface area for the proteins that make ATP."],
 ["b14","cell","Paragraph 5","Cells",2,"What do prokaryotic cells lack that eukaryotic cells have?",["A nucleus","Ribosomes","A cell membrane","DNA"],3,"Prokaryotes have DNA, but it is not held inside a nucleus.","Prokaryotic cells, such as bacteria, have DNA, ribosomes and a cell membrane, but no nucleus."],
 ["b15","cell","Paragraph 3","Cells",2,"What is the main job of the Golgi apparatus?",["To modify and package proteins","To make most of the cell’s ATP","To store the cell’s DNA","To split glucose into pyruvate"],1,"Proteins from the rough ER are changed, sorted and packed into vesicles by the Golgi apparatus.","The Golgi apparatus modifies proteins from the rough ER, then packages them into vesicles."]],
maths:[
 ["m1","quad","Warm-up","Algebra",1,"Solve 2x + 5 = 17.",["x = 6","x = 11","x = 12","x = 22"],1,"Subtract 5 to get 2x = 12, then divide by 2.","To solve 2x + 5 = 17, subtract 5 from both sides and then divide both sides by 2."],
 ["m2","quad","Example 1","Algebra",1,"Factorise x² + 5x + 6.",["(x + 2)(x + 3)","(x + 1)(x + 6)","(x − 2)(x − 3)","(x + 1)(x + 5)"],2,"2 and 3 multiply to 6 and add to 5.","To factorise x² + 5x + 6, find two numbers that multiply to 6 and add to 5."],
 ["m3","quad","Example 3","Algebra",2,"How many different real roots does x² − 4x + 4 = 0 have?",["One","None","Two","Four"],0,"b² − 4ac = 16 − 16 = 0, so there is one repeated root, x = 2.","If b² − 4ac is zero, the quadratic has one repeated real root."],
 ["m4","diff","Power rule","Calculus",1,"What is the derivative of x³?",["3x²","x²","3x","x⁴ ÷ 4"],3,"Bring the power down and reduce it by one.","Power rule: the derivative of xⁿ is n times xⁿ⁻¹."],
 ["m5","chain","Step 2","Calculus",2,"What is the derivative of (3x + 1)²?",["6(3x + 1)","2(3x + 1)","3(3x + 1)","9x² + 1"],2,"Differentiate the outside to get 2(3x + 1), then multiply by 3, the derivative of the inside.","Chain rule: differentiate the outside, leave the inside alone, then multiply by the derivative of the inside."],
 ["m7","sheet","Page 1","Algebra",1,"Which part of the quadratic formula shows how many real roots there are?",["b² − 4ac","−b","2a","4ac"],1,"This part is called the discriminant. Positive means two real roots, zero means one, negative means none.","The discriminant, b² − 4ac, tells you how many real roots a quadratic has."],
 ["m8","set","Question 1","Algebra",1,"Factorise x² − 9.",["(x + 3)(x − 3)","(x − 3)²","(x + 3)²","(x + 9)(x − 1)"],2,"This is a difference of two squares: x² − 3².","Set B, question 1: factorise x² − 9."],
 ["m6","diff","Gradients","Calculus",2,"What is the gradient of y = x² at x = 3?",["6","9","3","12"],0,"The derivative is 2x. At x = 3 that is 6.","The gradient at a point is the derivative at that point. For y = x² the derivative is 2x."]],
history:[
 ["h4","cold","1948","Cold War",1,"How was West Berlin supplied during the blockade of 1948 to 1949?",["By air","By sea","By tunnel","By a new motorway"],1,"The Western powers flew in food and fuel until the blockade ended in May 1949.","1948: Berlin is blockaded, and supplied by air."],
 ["h1","berlin","Section 1","Cold War",1,"In which year did building of the Berlin Wall begin?",["1961","1945","1949","1989"],1,"East Germany began the wall in August 1961. It opened in November 1989.","August 1961: East Germany begins building the Berlin Wall."],
 ["h2","cuba","Paragraph 1","Cold War",1,"Which crisis brought the USA and USSR close to nuclear war in October 1962?",["Cuban Missile Crisis","Berlin Blockade","Suez Crisis","Prague Spring"],2,"The USA found Soviet missile sites being built in Cuba.","October 1962: Soviet missiles in Cuba bring the USA and USSR close to nuclear war."],
 ["h3","unit3","Page 4","Cold War",2,"What did the Truman Doctrine of 1947 promise?",["Support for countries resisting communism","An end to nuclear testing","A joint government for Germany","Independence for all colonies"],0,"It began with aid to Greece and Turkey.","March 1947: President Truman promises support to countries resisting communism, starting with Greece and Turkey."]]
};
/* Level 3: harder questions. The builder reveals these when the student asks for harder ones. */
const HARD={
biology:[
 ["b31","resp","Paragraphs 1 and 3","Respiration",3,"A drug stops the electron transport chain. What happens first in the matrix?",["NADH builds up and the Krebs cycle slows","Glycolysis stops at once","Oxygen use goes up","Lactate turns back into glucose"],1,"With the chain blocked, NADH cannot unload its electrons. NAD⁺ runs short, so the Krebs cycle slows.","The chain takes electrons from NADH and gives back NAD⁺, which the Krebs cycle needs."],
 ["b32","ch5","Page 95","Respiration",3,"Hydrogen ions leak across the inner membrane without using ATP synthase. What is the result?",["Oxygen is still used, but less ATP is made","More ATP is made from less oxygen","The Krebs cycle runs backwards","No heat is released"],2,"The chain keeps pumping and using oxygen, but the gradient no longer drives ATP synthase. The energy leaves as heat.","The gradient only makes ATP when hydrogen ions flow through ATP synthase."],
 ["b33","work","Box above question 4","Respiration",3,"Yeast and muscle cells both lack oxygen. Which change do they share?",["NADH is turned back into NAD⁺","Carbon dioxide is released","Lactate is made","Ethanol is made"],0,"Only yeast releases carbon dioxide and ethanol, and only muscle makes lactate. Both recycle NAD⁺.","Both pathways exist to free NAD⁺, so that glycolysis can keep going."],
 ["b34","cell","Paragraphs 2 and 3","Cells",3,"A cell makes large amounts of protein to send outside. Which set of parts would you expect to be well developed?",["Rough ER, Golgi apparatus and mitochondria","Cell wall and vacuole","Smooth ER and centrioles","Nucleus only"],3,"Ribosomes on the rough ER make the protein, the Golgi packs it, and mitochondria supply the ATP.","Protein made on the rough ER is packed by the Golgi apparatus before it leaves the cell."]],
maths:[
 ["m31","quad","Example 3","Algebra",3,"For which value of k does x² + kx + 9 = 0 have exactly one real root, with k positive?",["6","3","9","18"],2,"One root means k² − 36 = 0, so k = 6 when k is positive.","A quadratic has one repeated root when b² − 4ac = 0."],
 ["m32","chain","Step 3","Calculus",3,"What is the gradient of y = (2x − 1)³ at x = 1?",["6","3","2","1"],1,"dy/dx = 3(2x − 1)² × 2 = 6(2x − 1)². At x = 1 this is 6.","Differentiate the outside, multiply by the derivative of the inside, then put in the value of x."]],
history:[
 ["h32","cuba","Paragraph 2","Cold War",3,"Why was the removal of US missiles from Turkey kept quiet in 1962?",["So it would not look like the US had traded for a deal","Because the missiles did not exist","Because Turkey had left NATO","So the USSR would not find out"],1,"The US agreed to it privately. Saying so in public would have looked like giving in to pressure.","Soviet missiles left Cuba. The US promised not to invade, and quietly removed missiles from Turkey."]]
};
HARD.history.unshift(["h31","berlin","Section 1","Cold War",3,"What best explains why the Berlin Wall was built in 1961 and not in 1948?",["Many skilled people were leaving East Germany by 1961","West Berlin asked for it","The airlift had just begun","NATO had been closed down"],3,"By 1961 millions had left through Berlin. The wall stopped people leaving, which was a different problem from the 1948 blockade.","August 1961: East Germany begins building the Berlin Wall, after years of people leaving for the West."]);
const one=([qid,mat,place,topic,level,q,o,ans,why,passage])=>{const opts=o.slice(1);opts.splice(ans,0,o[0]);return{qid,mat,place,topic,level,q,opts,ans,why,passage}};
const BANK={};for(const s in RAW)BANK[s]=[...RAW[s],...HARD[s]].map(one);
/* Flashcards that already exist. A card and a quiz question share one qid, so a card can become a question and a miss can become a card. */
const CARDS={biology:["b1","b3","b7","b10","b12","b6","b11"],maths:["m1","m4"],history:[]};
const DUE={biology:["b1","b3","b7","b10","b12"],maths:["m1","m4"],history:[]};
const copy=x=>JSON.parse(JSON.stringify(x)),find=(s,id)=>BANK[s].find(q=>q.qid===id);
const secs=n=>({mode:"total",seconds:n});
const quiz=(id,subject,title,qids,settings,at)=>({id,subject,title,source:{topics:[...new Set(qids.map(i=>find(subject,i).topic))],mats:[...new Set(qids.map(i=>find(subject,i).mat))],from:null,to:null},items:qids.map(i=>copy(find(subject,i))),settings:{timer:{mode:"off",seconds:0},shuffleQuestions:true,shuffleAnswers:true,feedback:"each",...settings},createdAt:at});
const attempt=(id,z,at,usedMs,wrong)=>({id,quizId:z.id,subject:z.subject,title:z.title,at,usedMs,timer:z.settings.timer,timeUp:false,items:copy(z.items),answers:z.items.map(q=>q.qid in wrong?wrong[q.qid]:q.ans),msPer:z.items.map((q,i)=>Math.round(usedMs/z.items.length*(q.qid in wrong?1.4:.85))),flags:z.items.map(()=>false)});
function seed(){
  const q1=quiz("q1","biology","Respiration basics",["b1","b3","b6","b7","b9"],{timer:secs(300)},"2026-12-20T16:00:00"),
        q2=quiz("q2","biology","Cells and energy",["b10","b11","b12","b2","b5","b8"],{feedback:"end",timer:{mode:"perQuestion",seconds:45}},"2026-12-23T17:30:00"),
        q3=quiz("q3","maths","Algebra warm-up",["m1","m2","m3"],{},"2026-12-18T15:00:00");
  return{quizzes:[q1,q2,q3],attempts:[attempt("a1",q1,"2026-12-20T16:10:00",214000,{b3:1,b7:0}),attempt("a2",q3,"2026-12-18T15:05:00",96000,{m3:1}),attempt("a3",q2,"2026-12-23T17:40:00",231000,{b2:2,b5:0,b8:null}),attempt("a4",q1,"2026-12-26T18:00:00",176000,{b7:3})],addedCards:[],next:5}}
const KEY="orbyn-mock-quiz-1";let mem=null;
const api={TODAY:"2026-12-28",SUBJECTS,BANK,CARDS,DUE,copy,find,
 load(){if(!mem)try{mem=JSON.parse(sessionStorage.getItem(KEY))}catch{}return mem??=seed()},
 save(){try{sessionStorage.setItem(KEY,JSON.stringify(api.load()))}catch{}},
 reset(){mem=seed();api.save()},
 id(prefix){const d=api.load();return prefix+(d.next++)},
 score:a=>a.items.filter((q,i)=>a.answers[i]===q.ans).length};
window.QZ=api;
})();
