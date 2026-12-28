import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Note } from "../../src/domain/contracts";
import type { Subject } from "../../src/library/contracts";
import { useSidebarSelection } from "../../src/ui/SidebarSelection";
import { SubjectGraphEmpty, SubjectNav } from "../../src/ui/SubjectNav";

afterEach(cleanup);

it("orders active subjects and counts only their own non-trashed notes", () => {
  const selection = renderHook(useSidebarSelection).result.current;
  const onSelect = vi.fn(), onAdd = vi.fn();
  const subjects = ["Maths", "History", "Biology"].map((name, order): Subject => ({
    id: name, name, order, state: order === 1 ? "deleted" : "active", color: "blue",
    topics: [], revision: 1, examDate: null, createdAt: "", updatedAt: "",
  })).reverse();
  const notes = [{ id: "a" }, { id: "b" }, { id: "c", trashedAt: "yesterday" }, { id: "d" }] as Note[];
  const memberships = ["a", "b", "c", "d"].map(noteId => ({
    noteId, subjectId: noteId === "a" ? "Maths" : "Biology", topicId: null,
  }));
  render(<SubjectNav snapshot={{ subjects, notes, memberships }} selection={selection}
    selectedId="Biology" onAdd={onAdd} onSelect={onSelect} />);
  const [add, maths, biology] = screen.getAllByRole("button");
  expect(screen.queryByText("History")).toBeNull();
  expect(maths?.getAttribute("aria-label")).toBe("Maths, 1 note");
  expect(biology?.getAttribute("aria-label")).toBe("Biology, 2 notes");
  expect(biology?.getAttribute("aria-current")).toBe("page");
  fireEvent.click(maths!);
  expect(onSelect).toHaveBeenCalledWith("Maths");
  fireEvent.click(add!);
  expect(onAdd).toHaveBeenCalledOnce();
});

it("offers subject creation from the empty graph", () => {
  const onAdd = vi.fn();
  render(<SubjectGraphEmpty onAdd={onAdd} />);
  fireEvent.click(screen.getByRole("button", { name: "New subject" }));
  expect(onAdd).toHaveBeenCalledOnce();
});
