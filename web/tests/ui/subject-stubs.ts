import { vi } from "vitest";

// Library fakes need the subject operations; no screen calls them yet.
export const subjectStubs = () => ({
  createQuiz: vi.fn(), updateQuiz: vi.fn(), deleteQuiz: vi.fn(),
  saveAttempt: vi.fn(), deleteAttempt: vi.fn(),
  addPdf: vi.fn(), readPdf: vi.fn(),
  createMaterial: vi.fn(),
  updateMaterial: vi.fn(),
  deleteMaterial: vi.fn(),
  setHomeworkDone: vi.fn(),
  createSubject: vi.fn(),
  updateSubject: vi.fn(),
  deleteSubject: vi.fn(),
  createTopic: vi.fn(),
  renameTopic: vi.fn(),
  deleteTopic: vi.fn(),
  setNoteSubject: vi.fn(),
});
