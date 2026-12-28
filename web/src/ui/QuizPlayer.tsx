import { ClockBehindError } from "../data/stage";
import { useEffect, useRef, useState } from "react";
import { resumeAttempt, startAttempt, type QuizAction, type QuizSession } from "../quiz/attempt";
import type { QuizAttempt } from "../quiz/contracts";
import { Eye, LogOut } from "./icons";
import { Dialog } from "./primitives";
import { QuizScore, duration, type QuizContext } from "./QuizScore";
import "../styles/quiz-player.css";

export type QuizPlayerProps = QuizContext & {
  saved?: { attempt: QuizAttempt; index: number };
  retryOf?: QuizAttempt;
  onRestart?: () => void;
  now: () => number;
  random: () => number;
  onSave: (attempt: QuizAttempt, index: number) => void | boolean | Promise<void | boolean>;
  onFinish: (attempt: QuizAttempt) => void | Promise<void>;
};

function remaining(s: QuizSession) {
  const used = s.timer.mode === "total" ? s.elapsedMs : s.answers[s.index]!.elapsedMs;
  return s.timer.mode === "off" ? null : s.timer.seconds - Math.floor(used / 1000);
}

// design: notes-subject-study/exam-start, quiz-resume, quiz-paused (and -phone)
export function QuizPlayer(props: QuizPlayerProps) {
  const key = [props.quiz.subjectId, props.quiz.id, props.quiz.revision, props.retryOf?.id];
  return <Player key={JSON.stringify(key)} {...props}/>;
}

function Player(props: QuizPlayerProps) {
  const { quiz, saved, retryOf, now, random, onSave, onFinish, onLeave } = props;
  const start = () => startAttempt(quiz, crypto.randomUUID(), now(), random, retryOf);
  const [reopened, setReopened] = useState(!!saved);
  const [session, setSession] = useState(() => saved ? resumeAttempt(quiz, saved.attempt, saved.index, now())
    : quiz.kind === "exam" && !retryOf ? null : start());
  const current = useRef(session);
  const stopped = useRef(false);
  const queue = useRef(Promise.resolve());
  const [clockError, setClockError] = useState("");
  const [failed, setFailed] = useState<"progress" | "leave" | "score" | "conflict" | null>(null);
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const active = !!session && !session.paused && !session.result;
  useEffect(() => { heading.current?.focus(); }, [session?.index, active, session?.paused]);

  function begin() {
    setFailed(null); setReopened(false);
    current.current = start();
    setSession(current.current);
  }
  function send(action: QuizAction, leave = false) {
    const prev = current.current;
    if (!prev || prev.result || leaving) return;
    const next = prev.step(action, now());
    current.current = next;
    setSession(next);
    if (action.type === "resume") { setReopened(false); if (!stopped.current) setFailed(null); }
    const before = remaining(prev), after = remaining(next);
    const locked = !prev.answers[prev.index]!.locked && next.answers[prev.index]!.locked;
    if (before !== null && after !== null && prev.index === next.index) {
      if (!after && before) setNotice("Time’s up.");
      else if (before > 60 && after <= 60) setNotice("1 minute left");
      else if (before > 300 && after <= 300) setNotice("5 minutes left");
    } else setNotice("");
    if (action.type === "tick" && !next.result && !locked) return;
    if (action.type === "check") heading.current?.focus();
    persist(next, leave);
  }
  function persist(next: QuizSession, leave = false) {
    if (leave || next.result) setLeaving(true);
    // Keep slow writes in order, including the final pause or submission.
    queue.current = queue.current.then(async () => {
      if (stopped.current) return;
      if (next.result) await onFinish(next.result);
      else if (await onSave(next.save(), next.index) === false) throw new Error("save");
      setFailed(null);
      if (leave && !next.result) onLeave();
    }).catch(e => {
      setClockError(e instanceof ClockBehindError ? e.message : "");
      stopped.current = ["attempt_conflict", "attempt_missing", "attempt_finished", "library_epoch_changed"].includes(e?.code);
      if (stopped.current && current.current?.paused) {
        current.current = current.current.step({ type: "resume" }, now()); setSession(current.current);
      }
      setFailed(stopped.current ? "conflict" : next.result ? "score" : leave ? "leave" : "progress");
    })
      .finally(() => { if (leave || next.result) setLeaving(false); });
  }

  const row = session?.answers[session.index];
  const running = active && session?.timer.mode !== "off" && !row?.locked;
  useEffect(() => {
    if (!running) return;
    const tick = () => send({ type: "tick" });
    const id = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [running, now, onSave, onFinish]);

  const last = session && session.index === session.answers.length - 1;
  const check = session?.reveal === "each" && !row?.locked && row?.choice != null;
  function advance() {
    if (check) send({ type: "check" });
    else if (last) setConfirm(true);
    else if (session) send({ type: "go", index: session.index + 1 });
  }
  useEffect(() => {
    if (!active || confirm) return;
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey ||
        document.querySelector('dialog[open],[role="dialog"]') ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable],[role="textbox"]'))) return;
      const k = e.key.toLowerCase();
      if (/^[1-4]$/.test(k)) send({ type: "answer", choice: Number(k) - 1 });
      else if (k === "f") send({ type: "flag" });
      else if (k === "n" && !last) send({ type: "go", index: session!.index + 1 });
      else if (k === "enter" && !(e.target instanceof Element && e.target.closest("button,a"))) advance();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!session || !row) return <section className="qp"><div className="qp-body">
    <h2 ref={heading} tabIndex={-1}>{quiz.title}</h2>
    <p>Questions {quiz.questions.length}</p>
    {quiz.timer.mode === "total" && <p>Timer {duration(quiz.timer.seconds)} whole exam</p>}
    <button className="primary" onClick={begin}>Start exam</button>
    <button onClick={onLeave}>Leave</button>
    <p>Exam rules: one clock, no hints, and answers only after you submit. If you leave, the clock pauses and your answers are kept.</p>
  </div></section>;

  const { index, answers, question, feedback, paused, result, timer } = session;
  const exam = quiz.kind === "exam" && timer.mode === "total";
  const finish = exam ? "Submit exam" : "Finish test";
  const left = remaining(session);
  const blanks = answers.flatMap((a, i) => a.choice === null ? [i + 1] : []);
  const flags = answers.flatMap((a, i) => a.flagged ? [i + 1] : []);
  const source = !exam && quiz.questions.find(q => q.id === question.id);
  const go = (index: number) => {
    setConfirm(false);
    send({ type: "go", index });
    if (index === session.index) queueMicrotask(() => heading.current?.focus());
  };
  const leave = () => send({ type: "pause" }, true);

  function exit(action: () => void) {
    if (failed === "score") setDiscard(() => action);
    else action();
  }
  // design: notes-subject-study/quiz-question, quiz-hint, quiz-feedback, exam-question, exam-flagged, exam-submit (and -phone)
  return <section className="qp">
    <span className="qp-live" role="status">{notice}</span>
    {failed === "conflict" ? <div role="alert" className="qp-row">
      This quiz changed in another window. Your answers here won’t be saved.
      <button onClick={onLeave}>Leave without saving</button>
    </div> : failed && !leaving && (!result || failed === "score") && <div role="alert" className="qp-row">
      {clockError || (result ? "Couldn’t save your score." : "Couldn’t save your progress.")}
      {failed === "progress" ? " You can keep going." : <>
        {failed === "leave" && " Your last answers may be lost."}
        <button onClick={() => persist(session, !result)}>Try again</button>
        {failed === "leave" && <button onClick={onLeave}>Leave without saving</button>}
      </>}
    </div>}
    {discard && <Dialog title="Leave without saving your score?" onClose={() => setDiscard(null)}>
      <button onClick={() => setDiscard(null)}>Cancel</button>
      <button onClick={() => { setDiscard(null); discard(); }}>Leave without saving</button>
    </Dialog>}
    {result ? <QuizScore {...props} attempt={result} saving={leaving || failed === "conflict"}
      onLeave={() => exit(onLeave)} onRetry={attempt => exit(() => props.onRetry(attempt))}/> : <>
      <div className="qp-bar">
        <button disabled={leaving || failed === "conflict"} onClick={leave}><LogOut/>Leave</button>
        <span className="qp-wide">{quiz.title}</span>
        <div className="qp-progress"><i style={{ width: Math.max(4, index / answers.length * 100) + "%" }}/></div>
        <small>{index + 1} of {answers.length}</small>
        {left !== null && <>
          {!hidden && <span role="timer">{duration(left)}</span>}
          <button aria-label={hidden ? "Show the timer" : "Hide the timer"} onClick={() => setHidden(!hidden)}><Eye/></button>
        </>}
        {!exam && !paused && <button aria-label="Pause" onClick={() => send({ type: "pause" })}>Ⅱ</button>}
      </div>
      {paused ? <div className="qp-body">
        <h2 tabIndex={-1} ref={heading}>{reopened ? "Test in progress, paused" : "Paused"}</h2>
        <p>{answers.length - blanks.length} of {answers.length} answered. {!hidden && left !== null &&
          duration(left) + " left" + (timer.mode === "question" ? " on question " + (index + 1) : "") + "."}</p>
        <p>The question is hidden until you resume.</p>
        {reopened && props.onRestart && <button disabled={leaving} onClick={props.onRestart}>Start over</button>}
        <button disabled={leaving} className="primary" onClick={() => send({ type: "resume" })}>Resume</button>
      </div> : <div className="qp-take">
        <div className="qp-stack">
          <small>{(source && source.topicId && props.topicNames.get(source.topicId)) || "Question " + (index + 1)}</small>
          <h2 ref={heading} tabIndex={-1}>{question.prompt}</h2>
          <div className="qp-options">{question.options.map((option, i) => {
            const chosen = row.choice === i, right = feedback?.answer === i;
            return <button key={i} disabled={row.locked} aria-pressed={chosen}
              className={right ? "right" : feedback && chosen ? "wrong" : ""}
              onClick={() => { send({ type: "answer", choice: i }); heading.current?.focus(); }}>
              <span>{ "ABCD"[i] }</span>{option}
              {right ? <small>✓ Right answer</small> : feedback && chosen && <small>✕ Your answer</small>}
            </button>;
          })}</div>
          {feedback ? <div className="qp-card" role="status">
            <strong>{feedback.answer === row.choice ? "✓ Right" : "✕ Not quite"}</strong>
            The answer is {"ABCD"[feedback.answer]}, {question.options[feedback.answer]}. {feedback.explanation}
            {source && source.origin.kind === "note" && <blockquote>{source.origin.passage}</blockquote>}
            {timer.mode !== "off" && <small>The timer is stopped while you read this.</small>}
          </div> : <>
            {!exam && !row.locked && <div className="qp-row"><small>How sure are you?</small>
              {(["guess", "sure"] as const).map(value => <button key={value} aria-pressed={row.confidence === value}
                onClick={() => send({ type: "confidence", value: row.confidence === value ? null : value })}>
                {value === "guess" ? "Just guessing" : "Sure"}</button>)}<small>Optional. Finds lucky guesses.</small></div>}
            <div className="qp-row"><button aria-pressed={row.flagged} onClick={() => send({ type: "flag" })}>
              {row.flagged && "⚑ "}{exam ? "Flag for later" : "Flag"}</button>
              {question.hasHint && !row.locked && (question.hint ? <span role="status">Hint used · {question.hint}</span>
                : <button onClick={() => send({ type: "hint" })}>Hint</button>)}</div>
          </>}
          <div className="qp-row"><small className="qp-wide">{feedback ? "Enter for next" : "1 to 4 to choose, N to skip"}</small>
            <button disabled={!index} onClick={() => go(index - 1)}>Back</button>
            <button onClick={advance}>{check ? "Check answer" : last ? finish : row.choice === null && !row.locked ? "Skip" : "Next question"}</button>
          </div>
        </div>
        <aside className="qp-card" aria-label="Questions">
          <div className="qp-row">Questions <small>{blanks.length} not answered</small></div>
          <div className="qp-grid">{answers.map((a, i) => <button key={i} aria-current={i === index}
            aria-label={`Question ${i + 1}, ${a.choice === null ? "not answered" : "answered"}${a.flagged ? ", flagged" : ""}`}
            className={a.choice !== null ? "filled" : ""} onClick={() => go(i)}>{i + 1}{a.flagged && <sup>⚑</sup>}</button>)}</div>
          <small>Filled means answered. {exam ? "A flag marks one to come back to. Right answers are shown after you submit."
            : session.reveal === "end" && "Right answers are shown at the end."}</small>
          <button onClick={() => setConfirm(true)}>{finish}</button>
        </aside>
      </div>}
      {confirm && <Dialog title={exam ? "Submit your exam?" : "Finish test?"} onClose={() => setConfirm(false)}>
        {!!blanks.length && <p>{blanks.length} {blanks.length === 1 ? "question" : "questions"} not answered ({blanks.join(", ")}). They count as wrong.</p>}
        {!!flags.length && <p>Flagged: {flags.join(", ")}.</p>}
        <p>You can’t change answers after this. {running && "The timer is still running."}</p>
        <div className="qp-row"><button onClick={() => setConfirm(false)}>Keep going</button>
          {!!blanks.length && <button onClick={() => go(blanks[0]! - 1)}>Go to question {blanks[0]}</button>}
          <button className="primary" onClick={() => send({ type: "finish" })}>{finish}</button></div>
      </Dialog>}
    </>}
  </section>;
}
