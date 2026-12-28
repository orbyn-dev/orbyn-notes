import { expect, it } from "vitest";
import { emptyStudy } from "../../src/collections/validation";
import { studyProgress, type ProgressInput, type StudyAttempt } from "../../src/quiz/progress";
import { initialSchedule } from "../../src/study/scheduler";

const now = new Date("2026-12-26T12:00Z"), stamp = now.toISOString();
const library: ProgressInput["library"] = {
  token: { epoch: "e", revision: 1 },
  subjects: ["a","b"].map(id => ({ id, name:id, color:"green", state:"active", examDate:null,
    topics:[{id,name:id}], revision:1, order:0, createdAt:stamp, updatedAt:stamp })),
  memberships: [{subjectId:"b", topicId:"b", noteId:"n"}],
  notes: [{id:"n", title:"N", revision:1, tags:[], document:{type:"doc",content:[]},
    createdAt:stamp, updatedAt:stamp, trashedAt:null}],
};
function attempt(id: string, choice: number, mode: StudyAttempt["mode"]="full"): StudyAttempt {
  return { id, subjectId:"a", quizId:"deleted", quizRevision:1, mode, startedAt:stamp,
    finishedAt:new Date(+now + Number(id)).toISOString(), elapsedMs:1,
    questions:[{id:"q", topicId:"a", level:1, prompt:"Old", options:["a","b","c","d"], answer:0,
      hint:null, explanation:null, origin:{kind:"card",entryId:"x",cardKey:"y"}}],
    answers:[{questionId:"q",choice,locked:true,elapsedMs:1,flagged:false,hintUsed:false,confidence:null}] };
}

it("keeps historical misses after deletion and excludes retries from scores and topic totals", () => {
  const attempts = [attempt("2",1), attempt("1",0), attempt("4",0,"retry"), attempt("3",1),
    {...attempt("5",1),subjectId:undefined}];
  const [a,b] = studyProgress({ library, study:emptyStudy(), quizzes:[], attempts, now });
  expect(a!.results.map(r => r.attempt.id)).toEqual(["4","3","2","1"]);
  expect(a!.scores.map(r => r.percent)).toEqual([100,0,0]);
  expect(a!.weak).toMatchObject([{right:1,total:3,attempts:3}]);
  expect(a!.repeated).toMatchObject([{misses:2,seen:4}]);
  expect(a!.outstanding).toEqual([]);
  expect(b!.results).toEqual([]);
});

it("counts due cards only under the live subject and topic", () => {
  const study = emptyStudy();
  study.entries.push({id:"e",deckId:"d",type:"basic",front:"a",back:"b",tags:[],revision:1,
    source:{noteId:"n",noteRevision:1,quote:"a"}});
  study.cards.push({id:"c",entryId:"e",key:"basic:forward",revision:1,schedule:initialSchedule(now)});
  const groups = studyProgress({library,study,now,quizzes:[],attempts:[]});
  expect(groups.map(g => g.byTopic[0]!.due)).toEqual([0,1]);
});
