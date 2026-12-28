import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { emptyStudy } from "../../src/collections/validation";
import { StudyHome, type StudyHomeProps } from "../../src/ui/StudyHome";

it("continues the paused attempt and scopes history and actions to the picked subject", () => {
  const now = new Date("2026-12-26T12:00Z"), stamp = now.toISOString();
  const resume = vi.fn();
  const p: StudyHomeProps = {
    now, timeZone:"UTC", study:emptyStudy(), onContinue:resume,
    library:{token:{epoch:"e",revision:1}, notes:[], memberships:[],
      subjects:["Biology","Maths"].map(id => ({id,name:id,state:"active",color:"blue",topics:[],
        examDate:null,order:0,revision:1,createdAt:stamp,updatedAt:stamp}))},
    quizzes:[{id:"q",subjectId:"Biology",title:"Cells",kind:"quiz",timer:{mode:"off"},reveal:"end",
      questions:[],createdAt:stamp,updatedAt:stamp,revision:2}],
    attempts:["done","paused"].map(id => ({id,quizId:"q",quizRevision:1,mode:"full",startedAt:stamp,
      finishedAt:id==="done"?stamp:null,elapsedMs:1,answers:[],
      questions:[{id:"x",topicId:null,level:1,prompt:"Old",options:["a","b","c","d"],answer:0,
        hint:null,explanation:null,origin:{kind:"card",entryId:"e",cardKey:"k"}}]})),
  };
  render(<StudyHome {...p}/>);
  fireEvent.click(screen.getByText("Quizzes"));
  screen.getByText("Last score 0 of 1, 26 Dec");
  fireEvent.click(screen.getByText("Continue"));
  expect(resume).toHaveBeenCalledWith("paused");
  expect(screen.queryByText("Start")).toBeNull();
  fireEvent.click(screen.getByText("History"));
  screen.getByRole("img",{name:"26 Dec 0%"});
  fireEvent.change(screen.getByLabelText("Subject"),{target:{value:"Maths"}});
  expect(screen.queryByText("Cells")).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
});
