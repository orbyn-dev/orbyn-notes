import { CLOCK_BEHIND } from "../data/stage";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import type { StudyState } from "../collections/contracts";
import type { LibrarySnapshot } from "../library/contracts";
import type { Quiz, QuizQuestion } from "../quiz/contracts";
import { resolveQuizSource, type QuizCard, type QuizChoice } from "../quiz/source";
import { questionFromCard } from "../quiz/fromCards";
import { proposeQuizChange, applyQuizChange, type QuizEdit } from "../quiz/changes";
import { cardText } from "../study/model";
import { Check, ChevronLeft, Undo2 } from "./icons";
import { Dialog } from "./primitives";
import type { SettingsLeaveGuard } from "./studySettingsTypes";
import "../styles/quiz-builder.css";

export type QuizBuilderProps = {
  library: LibrarySnapshot;
  study: StudyState;
  now: Date;
  random: () => number;
  initialSubjectId?: string;
  initialChoice?: QuizChoice;
  leaveGuard?: Ref<SettingsLeaveGuard>;
  onClose: () => void;
  onSave: (quiz: Quiz) => Promise<"saved" | "conflict" | "failed" | "clock_behind">;
};

const fold = (s: string) => s.trim().normalize().toUpperCase().toLowerCase();
const distinctOptions = (options: string[]) => new Set(options.map(fold)).size === 4;
function fits({ entry, card }: QuizCard) {
  const { front, back } = cardText(entry, card.key);
  return front.trim() && back.trim() && front.length <= 4000 && back.length <= 2000;
}
const level = ({ card }: QuizCard) =>
  card.schedule.state === "review" ? 1 : card.schedule.state === "learning" ? 2 : 3;
const count = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");

function Choices<T extends string>({ label, options, value, change }: {
  label: string; options: Record<T, string>; value: T; change: (value: T) => void;
}) {
  return <div className="qb-options" role="group" aria-label={label}>
    {(Object.keys(options) as T[]).map(key => <button key={key} aria-pressed={key === value}
      onClick={() => change(key)}>{options[key]}</button>)}
  </div>;
}

function Editor({ item, close, accept }: {
  item: QuizQuestion | QuizCard; close: () => void;
  accept: (value: QuizQuestion | string[]) => void;
}) {
  const manual = "card" in item;
  const text = manual ? cardText(item.entry, item.card.key) : { front: item.prompt, back: "" };
  const [prompt, setPrompt] = useState(text.front);
  const [options, setOptions] = useState(manual ? [text.back, "", "", ""] : item.options);
  const answer = manual ? 0 : item.answer;
  const valid = prompt.trim() && prompt.length <= 4000 && options.every(s => s.trim() && s.length <= 2000) &&
    distinctOptions(options);
  return <Dialog title={manual ? "Add wrong answers" : "Edit question"} onClose={close} className="qb-editor">
    <label>Question<textarea maxLength={4000} readOnly={manual} value={prompt} onChange={e => setPrompt(e.target.value)} /></label>
    {options.map((s, i) => <label key={i}>{i === answer ? "Right answer" : "Wrong answer " + (i < answer ? i + 1 : i)}
      <textarea maxLength={2000} value={s} readOnly={manual && !i}
        onChange={e => setOptions(options.map((v, j) => i === j ? e.target.value : v))} />
    </label>)}
    <p role="status">{!valid && "Enter a question and four different answers."}</p>
    <button onClick={close}>Cancel</button>
    <button className="primary" disabled={!valid} onClick={() => accept(manual ? options.slice(1) :
      { ...item, prompt, options })}>{manual ? "Add question" : "Done"}</button>
  </Dialog>;
}

type Draft = { questions: QuizQuestion[]; pending: QuizCard[] };
export function QuizBuilder({ library, study, now, random, initialSubjectId, initialChoice, leaveGuard, onClose, onSave }: QuizBuilderProps) {
  const subjects = library.subjects.filter(s => s.state === "active");
  const [subjectId, select] = useState(initialSubjectId ?? subjects[0]?.id ?? "");
  const subject = subjects.find(s => s.id === subjectId);
  const [topicIds, setTopics] = useState<readonly string[] | null>(
    initialChoice?.kind === "topics" ? initialChoice.topicIds : null);
  const [scope, setScope] = useState<"due" | "all">(topicIds ? "all" : "due");
  const [picked, pick] = useState<Set<string>>();
  function cover(ids: readonly string[] | null) {
    setTopics(ids);
    pick(undefined);
  }
  const [step, go] = useState(0);
  const [pool, setPool] = useState<QuizQuestion[]>([]);
  const [history, setHistory] = useState<Draft[]>([]);
  const { questions, pending } = history.at(-1) ?? { questions: [], pending: [] };
  const [editing, edit] = useState<QuizQuestion | QuizCard>();
  const [leave, confirm] = useState<{ proceed: () => void }>();
  const [title, name] = useState("");
  const [kind, setKind] = useState<Quiz["kind"]>("quiz");
  const [mode, setMode] = useState<Quiz["timer"]["mode"]>("off");
  const [minutes, setMinutes] = useState("10");
  const [seconds, setSeconds] = useState("45");
  const [reveal, setReveal] = useState<Quiz["reveal"]>("each");
  const [saving, busy] = useState(false);
  const [status, announce] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const quizId = useRef("");
  const epoch = useRef("");
  const sources = useRef<QuizCard[]>([]);
  const undo = useRef<HTMLButtonElement>(null);
  const at = +now;
  const { all, due, distinct, usable, counts, live } = useMemo(() => {
    const subjectCards = resolveQuizSource(library, study, subjectId,
      { kind: "cards", cardIds: study.cards.map(c => c.id) }).cards;
    const counts = new Map<string, number>();
    for (const { topicId } of subjectCards) {
      if (topicId) counts.set(topicId, (counts.get(topicId) ?? 0) + 1);
    }
    const ids = topicIds && new Set(topicIds);
    const includes = (c: QuizCard) => !ids || (c.topicId !== null && ids.has(c.topicId));
    const all = subjectCards.filter(includes);
    const due = resolveQuizSource(library, study, subjectId, { kind: "due", at: new Date(at) }).cards.filter(includes);
    const usable = new Set(subjectCards.filter(fits).map(c => c.card.id));
    const live = new Map(subjectCards.map(c => [c.card.id, c]));
    const distinct = new Map<string, QuizCard>();
    for (const c of subjectCards) {
      const { entry, card } = c;
      if (!usable.has(card.id)) continue;
      const back = cardText(entry, card.key).back;
      if (!distinct.has(fold(back))) distinct.set(fold(back), c);
      if (distinct.size === 4) break;
    }
    return { all, due, distinct, usable, counts, live };
  }, [library, study, subjectId, at, topicIds]);
  const stale = step > 0 && (!subject || epoch.current !== library.token.epoch || sources.current.some(c => {
    const current = live.get(c.card.id);
    return !current || current.entry.id !== c.entry.id || current.card.key !== c.card.key ||
      current.entry.revision !== c.entry.revision || current.card.revision !== c.card.revision ||
      (current.entry !== c.entry && cardText(current.entry, current.card.key).back !== cardText(c.entry, c.card.key).back) ||
      current.topicId !== c.topicId ||
      current.entry.source?.noteId !== c.entry.source?.noteId;
  }));
  const cards = scope === "due" ? due : all;
  const eligible = cards.filter(c => usable.has(c.card.id));
  const dueIds = new Set(due.map(c => c.card.id));
  const ordered = eligible.length > 100 ? eligible.sort((a, b) =>
    Number(dueIds.has(b.card.id)) - Number(dueIds.has(a.card.id))) : eligible;
  const selected = ordered.filter(c => !picked || picked.has(c.card.id)).slice(0, 100);
  const chosen = new Set(selected.map(c => c.card.id));
  const ready = distinct.size === 4;
  const total = kind === "exam" || mode === "total";
  const invalidTime = total && (!Number.isInteger(+minutes) || +minutes < 1 || +minutes > 1440);
  const duration = +seconds * questions.length;
  const size = count(questions.length, "question");
  useEffect(() => { heading.current?.focus(); announce(""); }, [step]);
  useEffect(() => {
    if (!step) return;
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [step]);
  function requestLeave(proceed: () => void) {
    if (saving) return;
    if (step) confirm({ proceed });
    else proceed();
  }
  useImperativeHandle(leaveGuard, () => ({ canClose: () => !step, requestLeave }));

  function build() {
    const generated: QuizQuestion[] = [];
    const missing: QuizCard[] = [];
    epoch.current = library.token.epoch;
    const usedSources = new Set(ordered);
    // Four distinct backs suffice even when one matches the target. Preserve topic preference.
    const topics = new Map<string | null, Map<string, QuizCard>>();
    for (const c of all) {
      if (!usable.has(c.card.id)) continue;
      const group = topics.get(c.topicId) ?? new Map<string, QuizCard>();
      topics.set(c.topicId, group);
      const key = fold(cardText(c.entry, c.card.key).back);
      if (key && group.size < 4 && !group.has(key)) group.set(key, c);
    }
    for (const c of ordered) {
      const local = topics.get(c.topicId)!;
      const answers = [...local.values(), ...distinct.values()];
      const result = ready && questionFromCard(c, c.card.id, level(c), { cards: answers }, random);
      if (result && result.ok && distinctOptions(result.question.options)) {
        generated.push(result.question);
        result.question.options.forEach((option, index) => {
          if (index === result.question.answer) return;
          const key = fold(option);
          usedSources.add(local.get(key) ?? distinct.get(key)!);
        });
      } else if (chosen.has(c.card.id)) missing.push(c);
    }
    sources.current = [...usedSources];
    setPool(generated);
    setHistory([{ questions: generated.filter(q => chosen.has(q.id)), pending: missing }]);
    quizId.current = crypto.randomUUID();
    name(subject!.name.slice(0, 251) + " quiz");
    go(1);
  }
  function update(next: QuizQuestion[], message: string, remaining = pending) {
    setHistory([...history, { questions: next, pending: remaining }]);
    announce(message);
  }
  useEffect(() => {
    if (step === 1 && document.activeElement === document.body) {
      (history.length > 1 ? undo.current : heading.current)?.focus();
    }
  }, [history, step]);
  function change(action: QuizEdit) {
    const proposal = proposeQuizChange({ subjectId, questions }, action, { subjectId, questions: pool });
    update(applyQuizChange(proposal).questions, action.kind === "remove" ? "Question removed." : "Questions updated.");
  }
  function move(i: number, to: number) {
    const ids = questions.map(q => q.id);
    ids.splice(to, 0, ...ids.splice(i, 1));
    change({ kind: "reorder", ids });
  }
  function accept(value: QuizQuestion | string[]) {
    if (Array.isArray(value)) {
      if (!editing || !("card" in editing)) return;
      const result = questionFromCard(editing, editing.card.id, level(editing), { wrongAnswers: value }, random);
      if (!result.ok) return;
      update([...questions, result.question], "Question added.", pending.filter(c => c !== editing));
    } else update(questions.map(q => q.id === value.id ? value : q), "Question updated.");
    edit(undefined);
  }
  async function save() {
    const time = now.toISOString();
    busy(true);
    announce("Saving…");
    try {
      const result = await onSave({
        id: quizId.current, revision: 1, subjectId, title: title.trim(), kind, questions: structuredClone(questions),
        timer: total ? { mode: "total", seconds: +minutes * 60 } :
          mode === "question" ? { mode, seconds: +seconds } : { mode: "off" },
        reveal: kind === "exam" ? "end" : reveal, createdAt: time, updatedAt: time,
      });
      if (result === "saved") return onClose();
      if (result === "clock_behind") return announce(CLOCK_BEHIND);
      announce(result === "conflict" ? "Changes conflict. Your draft is here. Try again." : "Couldn’t save. Try again.");
    } catch { announce("Couldn’t save. Your draft is here. Try again."); }
    finally { busy(false); }
  }
  const used = new Set(questions.map(q => q.id));
  const levels = new Set(pool.filter(q => !used.has(q.id)).map(q => q.level));
  const preview = selected[0];
  const sample = preview && cardText(preview.entry, preview.card.key);
  return <section className="qb">
    <header>
      <button aria-label="Back" disabled={saving} onClick={() => step === 2 && !stale ? go(1) : requestLeave(step ?
        () => { setHistory([]); setPool([]); edit(undefined); sources.current = []; go(0); } : onClose)}><ChevronLeft /></button>
      <h1 tabIndex={-1} ref={heading}>{["New quiz", "Your questions", "Name and set up"][step]}</h1>
      {!step ? <select aria-label="Subject" value={subjectId} onChange={e => { select(e.target.value); cover(null); }}>
        {!subject && <option value="">Choose a subject</option>}
        {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select> : <span>{size} · {subject?.name}</span>}
    </header>
    <div className="qb-steps">{["Source", "Questions", "Finish"].map((s, i) =>
      <span key={s} aria-current={i === step ? "step" : undefined}>{s}</span>)}</div>
    <div className="qb-body" key={step}>
      {stale && <p role="alert">The source cards changed. Restore them or go back to discard this draft.</p>}
      {/* design: notes-subject-study/quiz-source-cards */}
      {/* design: notes-subject-study/quiz-source-cards-phone */}
      {!step && <div className="qb-source"><div>
        <h4>What should it cover?</h4>
        {/* design: notes-subject-study/quiz-source-topics */}
        {/* design: notes-subject-study/quiz-source-topics-phone */}
        {(!!subject?.topics.length || topicIds) && <>
          <Choices label="Coverage" value={topicIds ? "topics" : "subject"}
            options={{ topics: "Topics", subject: "Flashcards" }}
            change={v => {
              if (v === "subject" && topicIds) cover(null);
              else if (v === "topics" && !topicIds) { cover([]); setScope("all"); }
            }} />
          {topicIds ? <div role="group" aria-label="Topics">
            <h5>Topics in {subject?.name}</h5>
            {subject?.topics.map(t => <label key={t.id}>
              <input type="checkbox" aria-label={t.name} checked={topicIds.includes(t.id)}
                onChange={e => cover(e.target.checked ? [...topicIds, t.id] : topicIds.filter(id => id !== t.id))} />
              <span><b>{t.name}</b></span>{count(counts.get(t.id) ?? 0, "flashcard")}
            </label>)}
          </div> : <h5>Whole subject</h5>}
        </>}
        <Choices label="Which cards" value={scope} change={v => { setScope(v); pick(undefined); }}
          options={{ due: "Due now (" + due.length + ")", all: "All cards (" + all.length + ")" }} />
        {sample && <><h5>How a card becomes a question</h5>
          <p>The front becomes the question. The back becomes the right answer.</p>
          <div className="qb-grid"><div className="qb-card">Flashcard<b>{sample.front}</b>{sample.back}</div>
            <div className="qb-card">Multiple choice question<b>{sample.front}</b>
              <span className="qb-right">{sample.back}<small>From the back of your card</small></span>
              {[...distinct.values()].map(c => cardText(c.entry, c.card.key).back).filter(s => fold(s) !== fold(sample.back)).slice(0, 3).map(s =>
                <span key={s}>{s}</span>)}
            </div></div></>}
        <h5>Cards to use</h5>
        {!cards.length && <p>{topicIds && !all.length ? "No questions yet" : scope === "due" ? "No cards due." : "No flashcards in this subject."}</p>}
        {eligible.length > chosen.size && <p>Unchecked cards can be used for replacements.</p>}
        {eligible.length > 100 && <p role="status">Choose up to 100 cards. Due cards are selected first. Uncheck one to choose another.</p>}
        {cards.map(c => {
          const { card, entry } = c;
          const { front, back } = cardText(entry, card.key);
          return <label key={card.id}><input type="checkbox" checked={chosen.has(card.id)}
            disabled={!usable.has(card.id) || (chosen.size === 100 && !chosen.has(card.id))}
            onChange={e => {
              const next = new Set(chosen);
              if (e.target.checked) next.add(card.id); else next.delete(card.id);
              pick(next);
            }} />
            <span>{usable.has(card.id) ? <><b>{front}</b><br />{back}</> : <>
              <b>{front.slice(0, 40)}{front.length > 40 && "…"}</b><br />
              <small>Needs editing. Use 1–4,000 characters on the front and 1–2,000 on the back.</small>
            </>}</span>{Date.parse(card.schedule.due) <= at && "Due"}</label>;
        })}
      </div><div className="qb-card" role="status"><b>Selected</b>
        {topicIds && <span>{subject?.topics.filter(t => topicIds.includes(t.id)).map(t => t.name).join(", ")}</span>}
        {count(selected.length, "flashcard")}
        <strong>{count(ready ? selected.length : 0, "question")}</strong>
        {/* design: notes-subject-study/quiz-not-enough */}
        {/* design: notes-subject-study/quiz-not-enough-phone */}
        {ready ? "One from each card." : !!selected.length && <span className="qb-short">
          Not enough different answers. Add wrong answers on the next step.
        </span>}
      </div></div>}
      {/* design: notes-subject-study/quiz-check */}
      {/* design: notes-subject-study/quiz-check-phone */}
      {!stale && step === 1 && <>
        <button ref={undo} disabled={history.length < 2} onClick={() => { setHistory(history.slice(0, -1)); announce("Change undone."); }}>
          <Undo2 />Undo</button>
        {pending.map(c => <article key={c.card.id}>{cardText(c.entry, c.card.key).front}
          <button onClick={() => edit(c)}>Add wrong answers</button></article>)}
        {questions.map((q, i) => <article key={q.id} aria-label={"Question " + (i + 1)}>
          <span>{i + 1} · {["Easy", "Medium", "Hard"][q.level - 1]} · You have this flashcard</span>
          <b>{q.prompt}</b>
          <div className="qb-grid">{q.options.map((s, j) =>
            <span key={j} className={q.answer === j ? "qb-right" : ""}>{"ABCD"[j]} {s}
              {q.answer === j && <small><Check />Answer</small>}</span>)}</div>
          <div className="qb-actions">
            <button disabled={!i} onClick={() => move(i, i - 1)}>Move up</button>
            <button disabled={i === questions.length - 1} onClick={() => move(i, i + 1)}>Move down</button>
            {[...levels].some(l => l > q.level) && <button onClick={() => change({ kind: "harder", id: q.id })}>Make harder</button>}
            {[...levels].some(l => l < q.level) && <button onClick={() => change({ kind: "easier", id: q.id })}>Make easier</button>}
            <button onClick={() => change({ kind: "remove", id: q.id })}>Remove</button>
            <button onClick={() => edit(q)}>Edit</button>
          </div>
        </article>)}
      </>}
      {/* design: notes-subject-study/quiz-finish */}
      {/* design: notes-subject-study/quiz-finish-phone */}
      {!stale && step === 2 && <fieldset disabled={saving}>
        <label>Quiz name<input maxLength={256} value={title} onChange={e => name(e.target.value)} /></label>
        <Choices label="Type" options={{ quiz: "Quiz", exam: "Exam" }} value={kind} change={setKind} />
        <div>Timer
          {kind === "quiz" && <Choices label="Timer" value={mode} change={setMode}
            options={{ off: "Off", total: "Whole quiz", question: "Per question" }} />}
          {total ? <label>Total minutes<input type="number" min="1" max="1440" aria-invalid={invalidTime} value={minutes}
            onChange={e => setMinutes(e.target.value)} /></label> : mode === "question" && <>
            <Choices label="Seconds" value={seconds} change={setSeconds}
              options={{ "15": "15 s", "30": "30 s", "45": "45 s", "60": "1 min" }} />
            <small>Up to {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, "0")} in all. When a question’s time ends it closes and the next one opens.</small>
          </>}
        </div>
        {invalidTime && <p role="alert">Enter a whole number from 1 to 1,440 minutes.</p>}
        <div>Show the right answer
          {kind === "exam" ? <p>At the end</p> : <Choices label="Show the right answer" value={reveal}
            change={setReveal} options={{ each: "After each question", end: "At the end" }} />}
        </div>
      </fieldset>}
    </div>
    <footer><span role="status">{status || [
      "Wrong answers come from other cards in this subject. You can change them.",
      "Nothing is saved until you finish."][step]}</span>
      {!step && <button className="primary" disabled={!selected.length} onClick={build}>Turn {count(selected.length, "card")} into questions</button>}
      {!stale && step === 1 && <button className="primary" disabled={!questions.length} onClick={() => go(2)}>Continue with {size}</button>}
      {!stale && step === 2 && <button className="primary" disabled={saving || !subject || !title.trim() || title.length > 256 || invalidTime}
        onClick={save}>Save for later</button>}
    </footer>
    {!stale && editing && <Editor item={editing} close={() => edit(undefined)} accept={accept} />}
    {leave && <Dialog title="Discard this draft?" onClose={() => confirm(undefined)}>
      <button onClick={() => confirm(undefined)}>Keep editing</button>
      <button className="danger" onClick={() => { confirm(undefined); leave.proceed(); }}>Discard</button>
    </Dialog>}
  </section>;
}
