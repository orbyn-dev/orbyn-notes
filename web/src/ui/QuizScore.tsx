import { useEffect, useRef, useState } from "react";
import type { Quiz, QuizAttempt, QuizOrigin } from "../quiz/contracts";
import { scoreAttempt } from "../quiz/score";
import { rules } from "../quiz/validation";
import "../styles/quiz-player.css";

export type QuizContext = {
  quiz: Quiz;
  topicNames: ReadonlyMap<string, string>;
  subjectName?: string;
  onLeave: () => void;
  canOpenSource?: (origin: QuizOrigin) => boolean;
  onOpenSource: (origin: QuizOrigin) => void;
  onRetry: (missesFrom?: QuizAttempt) => void;
};

export function duration(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

// design: notes-subject-study/quiz-score, quiz-review, exam-score, exam-time-up (and -phone)
export function QuizScore({ quiz, attempt, saving, topicNames, subjectName, onLeave, canOpenSource, onOpenSource, onRetry }:
  QuizContext & { attempt: QuizAttempt; saving?: boolean }) {
  const score = scoreAttempt(quiz, attempt);
  const { questions, answers, elapsedMs } = attempt;
  const { timer } = rules(quiz, attempt.mode);
  const exam = quiz.kind === "exam" && attempt.mode === "full";
  const levels = ["", "Easier", "Medium", "Harder"];
  const topic = (id: string | null) => (id && topicNames.get(id)) || "No topic";
  const filters = {
    All: questions.map(q => q.id), Missed: score.missedIds,
    Flagged: answers.filter(a => a.flagged).map(a => a.questionId), Slow: score.slowIds,
  };
  const [filter, select] = useState<keyof typeof filters>("All");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return <div className="qp qp-body">
    <h2 tabIndex={-1} ref={heading}>{exam ? "Exam score" : "Score"}</h2>
    <small>{[quiz.title, subjectName, new Date(attempt.finishedAt!).toLocaleString()].filter(Boolean).join(" · ")}</small>
    {timer.mode === "total" && elapsedMs === timer.seconds * 1000 &&
      <p>Time ran out. The {exam ? "exam" : "test"} was scored with the answers you had. {score.unanswered} questions had no answer.</p>}
    <div className="qp-card">
      <h2>{score.right} of {questions.length} · {score.percent}%</h2>
      <span>{duration(Math.round(elapsedMs / 1000))} used, about {duration(Math.round(elapsedMs / 1000 / questions.length))} per question.
        {timer.mode !== "off" && ` Timer: ${duration(timer.seconds)} ${timer.mode === "question" ? "per question" : "total"}.`}</span>
      <small>How it is counted: 1 point for each right answer. Wrong answers and questions with no answer get 0. Nothing is taken away.
        {!exam && " Hints and how sure you were do not change the score."}</small>
      <div className="qp-row">
        {!!score.missedIds.length && <button disabled={saving} className="primary" onClick={() => onRetry(attempt)}>Retry the {score.missedIds.length} you missed</button>}
        <button disabled={saving} onClick={() => onRetry()}>Take it again, reshuffled</button>
        <button disabled={saving} onClick={onLeave}>Back to Study</button>
      </div>
    </div>
    <div className="qp-breakdown">{(["byTopic", "byLevel"] as const).map(key =>
      <div className="qp-card" key={key}>{key === "byTopic" ? "By topic" : "By level"}
        {[...score[key]]
          .map(([id, counts]) => <div className="qp-row" key={JSON.stringify(id)}>
            {typeof id === "number" ? levels[id] : topic(id)}
            <small>{counts.right} of {counts.right + counts.wrong + counts.unanswered}</small>
          </div>)}
      </div>)}</div>
    {!exam && <div className="qp-card">Time per question
      {questions.map((q, i) => <div className="qp-row" key={q.id}>
        {i + 1} {answers[i]!.choice === q.answer ? "✓ Right" : answers[i]!.choice === null ? "✕ No answer" : "✕ Wrong"} {q.prompt}
        <small>{duration(Math.round(score.timeMs.get(q.id)! / 1000))}</small>
      </div>)}
    </div>}
    <h2>Review</h2>
    <div className="qp-row">{(Object.keys(filters) as (keyof typeof filters)[]).map(key =>
      <button key={key} aria-pressed={filter === key} onClick={() => select(key)}>{key} {filters[key].length}</button>)}</div>
    {questions.map((q, i) => {
      if (!filters[filter].includes(q.id)) return null;
      const a = answers[i]!;
      return <article className="qp-card" key={q.id}>
        <strong>{i + 1}. {q.prompt}</strong>
        <span>Your answer {a.choice === null ? "No answer ✕ 0 points" : q.options[a.choice] + (a.choice === q.answer ? " ✓ Right" : " ✕ Wrong")}</span>
        <span>Right answer {q.options[q.answer]}</span>
        {q.explanation}
        {q.origin.kind === "note" && <blockquote>{q.origin.passage}</blockquote>}
        <div className="qp-row">{canOpenSource?.(q.origin) !== false && <button onClick={() => onOpenSource(q.origin)}>{subjectName ? "Open in " + subjectName : "Open source"}</button>}
          <small>{topic(q.topicId)} · {levels[q.level]} · {duration(Math.round(a.elapsedMs / 1000))}{a.hintUsed && " · Hint used"}</small></div>
      </article>;
    })}
  </div>;
}
