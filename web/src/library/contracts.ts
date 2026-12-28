import type { NoteLinksRow } from "../links/contracts";
import type { Note, NoteDocument, NotesStore } from "../domain/contracts";
import type {
  SourceAnchor,
  SourceReceipt,
  SourceAwareNoteUpdate,
} from "../study/sourceContracts";
import type { Quiz, QuizAttempt } from "../quiz/contracts";
export type QuizInput = Omit<Quiz, "id" | "createdAt" | "updatedAt" | "revision">;
export type SavedAttempt = { revision: number; attempt: QuizAttempt; index: number; quiz: Omit<QuizInput, "questions"> };
export type QuizAction = "quiz-create" | "quiz-update" | "quiz-delete" | "attempt-save" | "attempt-delete";
export type LibraryToken = { epoch: string; revision: number };
export type NoteSort = "edited" | "created" | "title";
export type TagColor = string | null;
export type Tag = {
  id: string;
  name: string;
  color: TagColor;
  // Persisted by tag-management builds; retain these when editing older libraries.
  pinned?: boolean;
  order?: number;
  revision: number;
  createdAt: string;
  updatedAt: string;
  state: "active" | "deleted" | "merged";
  mergedInto: string | null;
};
export type NoteMetadata = {
  noteId: string;
  revision: number;
  pinned: boolean;
  tagIds: string[];
};
export type NoteVersion = {
  id: string;
  noteId: string;
  noteRevision: number;
  capturedAt: string;
  reason: "edit" | "history-restore";
  title: string;
  document: NoteDocument;
  tagsAtCapture: { id: string; name: string; color: TagColor }[];
};
export type TrashUndo = {
  epoch: string;
  operationId: string;
  noteId: string;
  resultRevision: number;
  previousTrashedAt: string | null;
  resultTrashedAt: string | null;
  expiresAt: string;
};
export type LibraryAction =
  | "pin"
  | "sort"
  | "tag-create"
  | "tag-rename"
  | "tag-color"
  | "tag-pin"
  | "tag-reorder"
  | "tag-merge"
  | "tag-delete"
  | "history-restore"
  | "trash"
  | "restore"
  | "trash-undo"
  | "empty-trash"
  | "legacy-erase"
  | "note-links-repair"
  | QuizAction
  | MaterialAction
  | SubjectAction;
export type MaterialAction = "material-create" | "material-update" | "material-delete" | "homework-done";
export type PdfInput = {
  subjectId: string;
  topicId: string | null;
  title: string;
  note: string;
};
export type MaterialInput = PdfInput & ({ kind: "pdf" } | { kind: "link"; url: string } | { kind: "homework"; dueDate: string | null; noteIds: string[] });
export type Material = {
  id: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
} & ((PdfInput & { kind: "pdf"; size: number }) | Extract<MaterialInput, { kind: "link" }> |
  (Extract<MaterialInput, { kind: "homework" }> & { doneAt: string | null }));
export type StoredMaterial = Exclude<Material, { kind: "pdf" }> |
  (Extract<Material, { kind: "pdf" }> & import("../files/store").FileReference);
export type SubjectAction =
  | "subject-create"
  | "subject-update"
  | "subject-delete"
  | "subject-assign"
  | "topic-create"
  | "topic-rename"
  | "topic-delete";
export type LibraryOperationReceipt = {
  id: string;
  epoch: string;
  committedAt: string;
  libraryRevision: number;
  kind: LibraryAction;
  arguments: string;
  result:
    | { type: "metadata" }
    | { type: "tag"; tagId: string }
    | { type: "subject"; subjectId: string; topicId: string | null; removedCount?: number }
    | { type: "quiz"; quizId: string }
    | { type: "material"; materialId: string }
    | {
        type: "note";
        noteId: string;
        resultRevision: number;
        undo: TrashUndo | null;
      }
    | { type: "empty-trash"; removedCount: number }
    | { type: "note-links-repair"; indexDigest: string };
};
export type LegacyLibraryState = {
  version: 1;
  epoch: string;
  revision: number;
  tags: Tag[];
  noteMetadata: NoteMetadata[];
  versions: NoteVersion[];
  preferences: { sort: NoteSort };
  receipts: LibraryOperationReceipt[];
  legacyDuplicateTags: { noteId: string; values: string[] }[];
};
export type SourceLibraryState = Omit<LegacyLibraryState, "version"> & {
  version: 2;
  anchors: SourceAnchor[];
  sourceReceipts: SourceReceipt[];
};
export type LinkedLibraryState = Omit<SourceLibraryState, "version"> & {
  version: 3;
  noteLinks: NoteLinksRow[];
};
export type SubjectInput = Pick<Subject, "name" | "color" | "examDate">;
export type SubjectColor = "green" | "blue" | "purple";
export type Topic = { id: string; name: string };
export type Subject = {
  id: string;
  name: string;
  color: SubjectColor;
  examDate: string | null;
  topics: Topic[];
  order: number;
  revision: number;
  createdAt: string;
  updatedAt: string;
  state: "active" | "deleted";
};
// A note without a row is unfiled.
export type NoteSubject = {
  noteId: string;
  subjectId: string;
  topicId: string | null;
};
type SubjectFields = { subjects: Subject[]; memberships: NoteSubject[] };
export type SubjectLibraryState = Omit<LinkedLibraryState, "version"> &
  SubjectFields & { version: 4 };
export type MaterialLibraryState = Omit<SubjectLibraryState, "version"> & {
  version: 5;
  materials: StoredMaterial[];
};
export type QuizLibraryState = Omit<MaterialLibraryState, "version"> & {
  version: 6 | 7;
  quizzes: Quiz[];
  attempts: SavedAttempt[];
};
export type LibraryState =
  | QuizLibraryState
  | MaterialLibraryState
  | SourceLibraryState
  | LinkedLibraryState
  | SubjectLibraryState;
export type LibraryCommonState = Omit<SourceLibraryState, "version"> &
  ({ version: 2 | 3 } | ({ version: 4 } & SubjectFields) | Omit<MaterialLibraryState, "noteLinks"> | Omit<QuizLibraryState, "noteLinks">);
export type LibrarySnapshot = {
  token: LibraryToken;
  notes: Note[];
  tags: Tag[];
  metadata: NoteMetadata[];
  subjects: Subject[];
  memberships: NoteSubject[];
  materials: Material[];
  quizzes: Quiz[];
  attempts: SavedAttempt[];
  preferences: { sort: NoteSort };
};
export type LibraryReadResult =
  | { mode: "ready"; snapshot: LibrarySnapshot }
  | {
      mode: "legacy-read-only";
      notes: Note[];
      reason: "metadata-limit";
      recovery: { kind: "export-or-confirm-erase"; deviceGeneration: number };
    };
export type LibraryMutationResult = {
  snapshot: LibrarySnapshot;
  note: Note | null;
  tag: Tag | null;
  material: Material | null;
  quiz: Quiz | null;
  subject: Subject | null;
  topic: Topic | null;
  undo: TrashUndo | null;
  removedCount: number;
  replayed: boolean;
};
export interface NotesLibrary {
  replaceDocument(
    noteId: string,
    input: Pick<Note, "title" | "document" | "tags">,
    expectedRevision: number,
  ): Promise<Note>;
  updateWithSourceSteps: SourceAwareNoteUpdate;
  read(): Promise<LibraryReadResult>;
  setPinned(
    noteId: string,
    pinned: boolean,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  setSort(
    sort: NoteSort,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  createTag(
    input: { name: string; color: TagColor },
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  renameTag(
    id: string,
    name: string,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  recolorTag(
    id: string,
    color: TagColor,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  setTagPinned(id: string, pinned: boolean, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  mergeTag(
    sourceId: string,
    targetId: string,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  deleteTag(
    id: string,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  createQuiz(input: QuizInput, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  updateQuiz(id: string, input: QuizInput, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  deleteQuiz(id: string, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  saveAttempt(attempt: QuizAttempt, index: number, attemptRevision: number | null, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  deleteAttempt(id: string, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  addPdf(input: PdfInput, blob: Blob, expected: LibraryToken, operationId: string, signal?: AbortSignal): Promise<LibraryMutationResult>;
  readPdf(materialId: string, signal?: AbortSignal): Promise<Uint8Array>;
  createMaterial(input: MaterialInput, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  updateMaterial(id: string, input: MaterialInput, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  deleteMaterial(id: string, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  setHomeworkDone(id: string, done: boolean, expected: LibraryToken, operationId: string): Promise<LibraryMutationResult>;
  createSubject(
    input: SubjectInput,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  updateSubject(
    id: string,
    input: SubjectInput,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  deleteSubject(
    id: string,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  createTopic(
    subjectId: string,
    name: string,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  renameTopic(
    subjectId: string,
    topicId: string,
    name: string,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  deleteTopic(
    subjectId: string,
    topicId: string,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  setNoteSubject(
    noteId: string,
    target: { subjectId: string; topicId: string | null } | null,
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  history(noteId: string): Promise<NoteVersion[]>;
  version(noteId: string, versionId: string): Promise<NoteVersion | null>;
  restoreVersion(
    noteId: string,
    versionId: string,
    expectedNoteRevision: number,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  changeTrash(
    noteId: string,
    action: "trash" | "restore",
    expectedNoteRevision: number,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  undoTrash(
    receipt: TrashUndo,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  emptyTrash(
    expected: LibraryToken,
    operationId: string,
  ): Promise<LibraryMutationResult>;
  eraseLegacy(
    input: { deviceGeneration: number; confirmation: "ERASE" },
    operationId: string,
  ): Promise<LibraryMutationResult>;
}
export interface NotesLibraryStore extends NotesStore {
  library: NotesLibrary;
  create(input: Parameters<NotesStore["create"]>[0], creationId?: string,
    requireLive?: { epoch: string; noteIds: readonly string[] }): Promise<Note>;
}
export class LibraryReadOnlyError extends Error {
  readonly code = "library_read_only";
  constructor() {
    super(
      "library_read_only: Library metadata exceeds its limit. Export your notes or confirm erasing this workspace.",
    );
    this.name = "LibraryReadOnlyError";
  }
}
export class LibraryConflictError extends Error {
  readonly code = "library_conflict";
  constructor(public readonly current: LibrarySnapshot) {
    super("library_conflict: The library changed. Reload before trying again.");
    this.name = "LibraryConflictError";
  }
}
export class LibraryEpochError extends Error {
  readonly code = "library_epoch_changed";
  constructor() {
    super(
      "library_epoch_changed: This workspace was erased. Reopen it before making changes.",
    );
    this.name = "LibraryEpochError";
  }
}
export class LibraryCapacityError extends Error {
  readonly code = "library_capacity";
  constructor() {
    super(
      "library_capacity: Library metadata or history exceeds its supported size.",
    );
    this.name = "LibraryCapacityError";
  }
}
