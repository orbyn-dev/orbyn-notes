import { useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { createNoteExtensions } from "../../src/editor/schema";
import type { NoteDocument } from "../../src/domain/contracts";
import { EditorFormatting } from "../../src/ui/editorFormatting";

const initial: NoteDocument = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "A useful note" }] },
  ],
};

// The Markdown source owner, so block commands run against the source draft.
function Controls({ onChange }: { onChange: (document: NoteDocument) => void }) {
  const [markdown, setMarkdown] = useState(false);
  const editor = useEditor({
    extensions: createNoteExtensions(),
    content: initial,
    editable: true,
    immediatelyRender: false,
    editorProps: {
      attributes: { role: "textbox", "aria-label": "Note content" },
    },
    onUpdate: ({ editor: current }) =>
      onChange(current.getJSON() as NoteDocument),
  });
  if (!editor) return null;
  return (
    <>
      <EditorFormatting
        editor={editor}
        disabled={false}
        active
        noteLinks={false}
        openLink={() => {}}
        openNote={() => {}}
        onViewChange={setMarkdown}
        sourceEditing
        onUnsavedChange={() => {}}
      />
      <div hidden={markdown}>
        <EditorContent editor={editor} />
      </div>
    </>
  );
}

async function markdownSourceArea() {
  render(<Controls onChange={vi.fn()} />);
  await screen.findByRole("textbox", { name: "Note content" });
  fireEvent.click(screen.getByRole("button", { name: "Markdown" }));
  return screen.getByRole("textbox", {
    name: "Markdown source",
  }) as HTMLTextAreaElement;
}

async function applyBlock(source: HTMLTextAreaElement, block: RegExp) {
  source.setSelectionRange(0, source.value.length);
  fireEvent.click(screen.getByRole("button", { name: "Text style" }));
  const menu = await screen.findByRole("menu", { name: "Text style" });
  fireEvent.click(within(menu).getByRole("menuitem", { name: block }));
}

beforeEach(() => {
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: () => [],
  });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(),
  });
  Element.prototype.scrollIntoView = vi.fn();
});

it("keeps a completed task checked when To-do is applied to Markdown source", async () => {
  const source = await markdownSourceArea();
  fireEvent.change(source, { target: { value: "- [x] First\nSecond" } });
  await applyBlock(source, /^To-do/);
  expect(source).toHaveValue("- [x] First\n- [ ] Second");
});

it("keeps a single completed task checked when To-do is applied", async () => {
  const source = await markdownSourceArea();
  fireEvent.change(source, { target: { value: "- [x] First" } });
  await applyBlock(source, /^To-do/);
  expect(source).toHaveValue("- [x] First");
});

it("adds an unchecked box to plain text when To-do is applied", async () => {
  const source = await markdownSourceArea();
  fireEvent.change(source, { target: { value: "First" } });
  await applyBlock(source, /^To-do/);
  expect(source).toHaveValue("- [ ] First");
});

it("turns an existing bullet into an unchecked task", async () => {
  const source = await markdownSourceArea();
  fireEvent.change(source, { target: { value: "- First" } });
  await applyBlock(source, /^To-do/);
  expect(source).toHaveValue("- [ ] First");
});

it("keeps an unchecked task unchecked when To-do is applied", async () => {
  const source = await markdownSourceArea();
  fireEvent.change(source, { target: { value: "- [ ] First" } });
  await applyBlock(source, /^To-do/);
  expect(source).toHaveValue("- [ ] First");
});

it("does not drift when To-do is applied twice", async () => {
  const source = await markdownSourceArea();
  fireEvent.change(source, { target: { value: "- [x] First\nSecond" } });
  await applyBlock(source, /^To-do/);
  await applyBlock(source, /^To-do/);
  expect(source).toHaveValue("- [x] First\n- [ ] Second");
});

it.each([
  { label: "Heading", block: /^Heading/, expected: "# First" },
  { label: "Subheading", block: /^Subheading/, expected: "## First" },
  { label: "Bulleted list", block: /^Bulleted list/, expected: "- First" },
  { label: "Numbered list", block: /^Numbered list/, expected: "1. First" },
  { label: "Quote", block: /^Quote/, expected: "> First" },
])(
  "keeps the $label block command unchanged in Markdown source",
  async ({ block, expected }) => {
    const source = await markdownSourceArea();
    fireEvent.change(source, { target: { value: "First" } });
    await applyBlock(source, block);
    expect(source).toHaveValue(expected);
  },
);

it("drops the checkbox when a bulleted list is applied to a task", async () => {
  const source = await markdownSourceArea();
  fireEvent.change(source, { target: { value: "- [x] First" } });
  await applyBlock(source, /^Bulleted list/);
  expect(source).toHaveValue("- First");
});
