import { vi } from "vitest";

// Library fakes need the subject operations; no screen calls them yet.
export const subjectStubs = () => ({
  createSubject: vi.fn(),
  updateSubject: vi.fn(),
  deleteSubject: vi.fn(),
});
