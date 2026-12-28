/** Quizzes and mock exams made from a person's own cards and notes. */
export type QuizLevel = 1 | 2 | 3;
/** Where a question came from, so a miss can lead back to it. */
export type QuizOrigin =
  | { kind: "card"; entryId: string; cardKey: string }
  | { kind: "note"; noteId: string; noteRevision: number; passage: string };
export type QuizQuestion = {
  id: string;
  topicId: string | null;
  level: QuizLevel;
  prompt: string;
  /** Four different answers. */
  options: string[];
  /** Index of the right answer in `options`. */
  answer: number;
  hint: string | null;
  explanation: string | null;
  origin: QuizOrigin;
};
export type QuizTimer =
  | { mode: "off" }
  | { mode: "total"; seconds: number }
  | { mode: "question"; seconds: number };
export type Quiz = {
  id: string;
  /** A quiz belongs to one subject and never uses another subject's questions. */
  subjectId: string;
  title: string;
  /** An exam has one total timer, no hints, and shows answers only at the end. */
  kind: "quiz" | "exam";
  timer: QuizTimer;
  reveal: "each" | "end";
  questions: QuizQuestion[];
  createdAt: string;
  updatedAt: string;
  revision: number;
};
export type QuizAnswer = {
  questionId: string;
  /** Index in the question's own `options`, or null when not answered. */
  choice: number | null;
  /** True once the answer can no longer change. */
  locked: boolean;
  elapsedMs: number;
  flagged: boolean;
  hintUsed: boolean;
  confidence: "sure" | "unsure" | "guess" | null;
};
export type QuizAttempt = {
  id: string;
  quizId: string;
  quizRevision: number;
  /** A retry covers only missed questions and never changes the quiz. */
  mode: "full" | "retry";
  /** The questions as they were when the attempt began, in the order shown. */
  questions: QuizQuestion[];
  answers: QuizAnswer[];
  startedAt: string;
  finishedAt: string | null;
  /** Time spent with the quiz open. Leaving pauses it. */
  elapsedMs: number;
};
