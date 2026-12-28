import { useMemo, useState, type ReactNode, type Ref } from "react";
import { studyProgress, type ProgressInput } from "../quiz/progress";
import type { QuizChoice } from "../quiz/source";
import { studyDay } from "../study/scheduler";
import { Plus, Trash2 } from "./icons";
import "../styles/study-home.css";

type Group = ReturnType<typeof studyProgress>[number];
type Action = (id: string) => void;
export type StudyHomeProps = ProgressInput & {
  loading?: boolean;
  subjectId?: string | null;
  timeZone: string;
  cards?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  onNewDeck?: () => void;
  onSubject?: (id: string | null) => void;
  onStudyCards?: (id: string | null, cardIds: string[]) => void;
  onMakeQuiz?: (id: string | null, choice?: QuizChoice) => void;
  onNewExam?: (id: string | null) => void;
  onStart?: Action;
  onContinue?: Action;
  onReview?: Action;
  onDeleteQuiz?: Action;
};
const count = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : noun === "quiz" ? "zes" : "s");
const clock = (seconds: number) => Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

function Row({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return <div className="sh-row"><div><b>{title}</b>{children}</div>{actions}</div>;
}

// design: notes-subject-study/study-history
// design: notes-subject-study/study-history-phone
function Trend({ group, day }: { group: Group; day: (d: Date) => string }) {
  const scores = group.scores.slice(-5);
  if (!scores.length) return null;
  const points = scores.map(({ percent, date }, i) => ({
    x: 58 + 232 * i / Math.max(1, scores.length - 1), y: 114 - percent, percent, date: day(date),
  }));
  return <>
    <h3>Score over time</h3>
    {group.subject.name}: share right in {count(scores.length, "full attempt")}
    <svg viewBox="0 -10 320 150" role="img" aria-label={points.map(p => p.date + " " + p.percent + "%").join(", ")}>
      {[0, 50, 100].map(n => <g key={n}>
        <line x1="42" x2="310" y1={114-n} y2={114-n} stroke="var(--line)" />
        <text x="36" y={118-n} textAnchor="end">{n}%</text>
      </g>)}
      <polyline points={points.map(p => p.x + "," + p.y).join(" ")} stroke="var(--t1)" strokeWidth="1.5" fill="none"/>
      {points.map(({x,y,percent,date}, i) => <g key={i} textAnchor="middle">
        <circle cx={x} cy={y} r="4"/><text x={x} y={y-10}>{percent}%</text><text x={x} y="132">{date}</text>
      </g>)}
    </svg>
    {new Set(scores.map(r => r.attempt.quizId)).size > 1 && "These are different quizzes, so a lower score can mean harder questions."}
  </>;
}

// design: notes-subject-study/study-today
// design: notes-subject-study/study-today-phone
// design: notes-subject-study/study-today-all
// design: notes-subject-study/study-today-all-phone
export function StudyHome(p: StudyHomeProps) {
  const [picked, pick] = useState<string | null>(null);
  const [tab, switchTab] = useState("Today");
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("");
  const id = p.subjectId === undefined ? picked : p.subjectId;
  const groups = useMemo(() => p.loading ? [] : studyProgress(p, id), [p.loading, p.library, p.study, p.quizzes, p.attempts, p.now, id]);
  const subjects = p.library.subjects.filter(s => s.state === "active").sort((a,b) => a.order - b.order);
  const single = id ? groups[0] : undefined;
  const prefix = (g: Group) => id ? "" : g.subject.name + " · ";
  const due = groups.flatMap(g => g.due.map(c => c.card.id));
  const day = (date: Date) => date.toLocaleDateString("en-GB", { timeZone: p.timeZone, day: "numeric", month: "short" });
  const today = studyDay(p.now, p.timeZone, 0);
  const tabs = ["Today", ...(p.cards != null ? ["Cards"] : []), "Quizzes", "History"];
  const active = tabs.includes(tab) ? tab : "Today";
  const filter = single?.byTopic.find(t => t.id === topic)?.id;
  const quizSubject = groups.find(g => g.cards.length)?.subject.id;
  const make = quizSubject && p.onMakeQuiz && <button className="sh-main" onClick={() => p.onMakeQuiz?.(quizSubject)}><Plus/>Make a quiz</button>;
  const canExam = groups.some(g => g.rows.reduce((n,r) => n + r.quiz.questions.length, 0) >= 3);
  const exam = active === "Quizzes" && canExam && p.onNewExam && <button onClick={() => p.onNewExam?.(id)}>New mock exam</button>;
  const suggested = groups.some(g => g.outstanding.length || g.repeated.length);
  const empty = groups.every(g => !g.cards.length && !g.rows.length && !g.results.length);

  const filed = new Set(p.library.memberships.filter(m => !id || m.subjectId === id).map(m => m.noteId));
  const notes = p.library.notes.filter(n => !n.trashedAt && filed.has(n.id)).length;

  // design: notes-subject-study/study-quizzes
  // design: notes-subject-study/study-quizzes-phone
  const rows = active === "History" ? [] : groups.flatMap(g => g.rows.filter(({quiz}) =>
    (active !== "Quizzes" || quiz.title.toLowerCase().includes(search.trim().toLowerCase())) &&
    (!filter || quiz.questions.some(q => q.topicId === filter))
  ).map(({quiz, open, last}) => {
    const timer = quiz.timer;
    const names = g.byTopic.filter(t => quiz.questions.some(q => q.topicId === t.id)).map(t => t.name);
    return <Row key={quiz.id} title={quiz.title} actions={<>
      {open ? p.onContinue && <button onClick={() => p.onContinue?.(open.id)}>Continue</button>
        : p.onStart && <button onClick={() => p.onStart?.(quiz.id)}>Start</button>}
      {active === "Quizzes" && p.onDeleteQuiz && <button aria-label={"Delete " + quiz.title}
        onClick={() => p.onDeleteQuiz?.(quiz.id)}><Trash2/></button>}
    </>}>
      {prefix(g)}{count(quiz.questions.length, "question")} · {timer.mode === "off" ? "No timer" :
        timer.mode === "total" ? clock(timer.seconds) + " timer" : timer.seconds + " s a question"}
      {active === "Quizzes" && names.length > 0 && " · " + names.join(" and ")}
      {last && <span>Last score {last.right} of {last.total}, {day(last.date)}</span>}
    </Row>;
  }));

  if (p.loading) return <div role="status">Loading Study…</div>;
  if (!subjects.length) return <div role="status">No subjects yet.</div>;
  return <section className="study-home" aria-label="Study">
    <header><h1 ref={p.headingRef}>Study</h1>
      <select data-color={single?.subject.color} aria-label="Subject" value={id ?? ""} disabled={p.subjectId !== undefined && !p.onSubject}
        onChange={e => { const next = e.target.value || null; pick(next); p.onSubject?.(next); setTopic(""); setSearch(""); }}>
        <option value="">All subjects</option>
        {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      {(make || exam) && <div>{exam}{make}</div>}
    </header>
    <nav aria-label="Study">{tabs.map(t => <button key={t} aria-pressed={active === t}
      onClick={() => { switchTab(t); setTopic(""); setSearch(""); }}>{t}</button>)}</nav>
    {!groups.length ? <div role="status">Subject unavailable.</div> : active === "Cards" ? p.cards :
    <div className="sh-body" key={active + id}>
      {active !== "Today" && <div className="sh-tools">
        {active === "Quizzes" && <input type="search" aria-label="Search saved quizzes" placeholder="Search saved quizzes"
          value={search} onChange={e => setSearch(e.target.value)}/>}
        {single && <select aria-label="Topic" value={filter ?? ""} onChange={e => setTopic(e.target.value)}>
          <option value="">All topics</option>{single.byTopic.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>}
        {active === "Quizzes" && <span role="status">{count(rows.length, "quiz")}</span>}
      </div>}
      {active === "Quizzes" && rows}
      {active === "History" && groups.map(g => {
        const results = g.results.filter(r => !filter || r.attempt.questions.some(q => q.topicId === filter));
        return <div className="sh-grid" key={g.subject.id}><div>
          <h3>{prefix(g)}Results <small role="status">{count(results.length, "attempt")}</small></h3>
          {results.map(({ attempt: a, quiz, date, right, total, percent, blank }) =>
            <Row key={a.id} title={(quiz?.title ?? "Deleted quiz") + (a.mode === "retry" ? " · Retry" : "")}
              actions={<><b>{right} of {total} · {percent}%</b>
                {p.onReview && <button onClick={() => p.onReview?.(a.id)}>Review</button>}</>}>
              {day(date)}, {date.toLocaleTimeString("en-GB", {timeZone:p.timeZone, hour:"2-digit",minute:"2-digit"})}
              {" · "}{clock(Math.floor(a.elapsedMs/1000))} used{blank > 0 && " · " + blank + " not answered"}
            </Row>)}
          <Trend group={{...g, scores: g.scores.filter(r => !filter || r.attempt.questions.some(q => q.topicId === filter))}} day={day}/>
        </div><div><h3>Topics to work on <small>Under 70% right</small></h3>
          {g.weak.filter(t => !filter || t.id === filter).map(t => <Row key={t.id} title={t.name}
            actions={p.onMakeQuiz && <button onClick={() => p.onMakeQuiz?.(g.subject.id, {kind:"topics",topicIds:[t.id]})}>Make a quiz</button>}>
            {t.right} of {t.total} right ({Math.round(100*t.right/t.total)}%), from {count(t.attempts,"attempt")}
            <progress aria-label={t.name} value={t.right} max={t.total}/>
          </Row>)}
        </div></div>;
      })}
      {active === "Today" && <div className="sh-grid"><div>
        {/* // design: notes-subject-study/study-empty
            // design: notes-subject-study/study-empty-phone */}
        <div className="sh-hero" role="status">{empty ? <>
          <b>Nothing to study yet</b>
          {!!notes && <>You have {count(notes,"note")} in {count(groups.length,"subject")}.</>}
          <span>You can turn cards made from a note filed in a subject into a quiz.</span>
          {p.onNewDeck && <div><button className="sh-main" onClick={p.onNewDeck}><Plus/>New deck</button></div>}
        </> : <>
          <b>{count(due.length,"card")} due today</b>
          {(single ? single.byTopic.filter(t => t.due).map(t => t.name + " " + t.due)
            : groups.filter(g => g.due.length).map(g => g.subject.name + " " + g.due.length)).join(" · ")}
          {!!due.length && <div>
            {p.onStudyCards && <button className="sh-main" onClick={() => p.onStudyCards?.(id,due)}>Study {count(due.length,"card")}</button>}
            {id && p.onMakeQuiz && <button onClick={() => p.onMakeQuiz?.(id,{kind:"due",at:p.now})}>Quiz me on these</button>}
          </div>}
        </>}</div>
        {suggested && <h3>Suggested</h3>}
        {groups.flatMap(g => g.outstanding.map(({result:r,questions}) =>
          <Row key={r.attempt.id} title={"Retry " + count(questions.length,"question") + " from " + (r.quiz?.title ?? "Deleted quiz")}
            actions={p.onReview && <button onClick={() => p.onReview?.(r.attempt.id)}>Review</button>}>
            {prefix(g)}You missed {r.missed.length} of {r.total} on {day(r.date)}.
          </Row>))}
        {groups.flatMap(g => g.repeated.map((s,i) => <Row key={g.subject.id+i} title={"You keep missing this: " + s.question.prompt}>
          {prefix(g)}Missed {s.misses} of {s.seen} times, last on {day(s.last)}.
        </Row>))}
      </div><div>
        {(groups.some(g => g.subject.examDate) || p.onNewExam) && <h3>Exams</h3>}
        {groups.map(g => {
          const date = g.subject.examDate;
          if (!date) return null;
          const days = (Date.parse(date)-Date.parse(today))/86400000;
          return <Row key={g.subject.id} title={prefix(g)+new Date(date).toLocaleDateString("en-GB",{timeZone:"UTC",dateStyle:"medium"})}>
            {days > 0 ? "In "+count(days,"day") : days === 0 ? "Today" : count(-days,"day")+" ago"}
          </Row>;
        })}
        {p.onNewExam && <Row title="Mock exam" actions={canExam && <button onClick={() => p.onNewExam?.(id)}>Set up</button>}>
          {canExam ? "Timed. Answers come at the end." : "Save at least 3 questions first."}
        </Row>}
        {!!rows.length && <h3>Saved quizzes</h3>}{rows}
      </div></div>}
    </div>}
  </section>;
}
