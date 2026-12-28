import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as icons from "../../src/ui/icons";

const sources = readdirSync(resolve(__dirname, "../../src"), {
  recursive: true,
  encoding: "utf8",
})
  .filter((path) => /\.tsx?$/.test(path))
  .map((path) => `src/${path.replaceAll("\\", "/")}`);
const containing = (text: string) =>
  sources
    .filter((path) =>
      readFileSync(resolve(__dirname, "../..", path), "utf8").includes(text),
    )
    .sort();

// The one export that builds a DOM node rather than being a component.
const { createNoteIconElement, ...components } = icons;
const shapes = (svg: Element) =>
  [...svg.children].map((child) => [
    child.tagName,
    Object.fromEntries(
      [...child.attributes].map(({ name, value }) => [name, value]),
    ),
  ]);

// Export name, data-icon value, Lucide class.
const drawings = [
  ["Settings", "gear", "sliders-horizontal"],
  ["Type", "text", "type"],
  ["BookOpen", "book", "book-open"],
  ["CheckSquare", "check", "square-check"],
  ["Globe", "globe", "globe"],
  ["Hash", "hash", "hash"],
  ["Users", "users", "users"],
  ["PanelLeft", "sidebar", "panel-left"],
  ["Copy", "copy", "copy"],
  ["X", "x", "x"],
  ["ChevronLeft", "left", "chevron-left"],
  ["ChevronRight", "right", "chevron-right"],
  ["ChevronDown", "down", "chevron-down"],
  ["Pin", "pin", "pin"],
  ["Paperclip", "clip", "paperclip"],
  ["Search", "search", "search"],
  ["Link2", "link", "link"],
  ["Download", "download", "download"],
  ["RefreshCw", "refresh", "refresh-cw"],
  ["Plug", "plug", "plug"],
  ["FileText", "doc", "file-text"],
  ["Plus", "plus", "plus"],
  ["Pencil", "edit", "pencil"],
  ["Layers", "layers", "layers"],
  ["Sun", "sun", "sun"],
  ["Trash2", "trash", "trash-2"],
  ["Check", "check2", "check"],
  ["Cards", "cards", "gallery-vertical-end"],
  ["ArrowLeft", "left", "chevron-left"],
  ["CalendarDays", "cal", "calendar-days"],
  ["Menu", "sidebar", "panel-left"],
  ["Note", "note", "file-text"],
  ["LogOut", "log-out", "log-out"],
  ["Minus", "minus", "minus"],
  ["Square", "square", "square"],
  ["RestoreWindow", "restore-window", "copy"],
  ["Tags", "tags", "tags"],
  ["Bold", "bold", "bold"],
  ["Italic", "italic", "italic"],
  ["Strikethrough", "strikethrough", "strikethrough"],
  ["Code", "code", "code"],
  ["List", "list", "list"],
  ["ListOrdered", "list-ordered", "list-ordered"],
  ["ListTodo", "list-todo", "list-todo"],
  ["Quote", "quote", "quote"],
  ["Link", "link", "link"],
  ["Undo2", "undo2", "undo-2"],
  ["Redo2", "redo2", "redo-2"],
  ["MoreHorizontal", "more-horizontal", "ellipsis"],
  ["Eye", "eye", "eye"],
  ["FileCode", "file-code", "file-code"],
  ["Clock3", "clock-3", "clock-3"],
  ["LockKeyhole", "lock-keyhole", "lock-keyhole"],
  ["Share2", "share-2", "share-2"],
  ["GraduationCap", "graduation-cap", "graduation-cap"],
  ["Bookmark", "bookmark", "bookmark"],
  ["Laptop", "laptop", "laptop"],
  ["User", "user", "user"],
  ["LayoutGrid", "layout-grid", "layout-grid"],
  ["Graph", "graph", "waypoints"],
  ["Alert", "alert", "triangle-alert"],
  ["FitGraph", "fit-graph", "maximize"],
  ["CloudOff", "cloud-off", "cloud-off"],
] as const;

describe("icons", () => {
  it("lists every export in the drawings table", () => {
    expect(Object.keys(components).sort()).toEqual(
      drawings.map(([name]) => name).sort(),
    );
  });

  it.each(drawings)("%s keeps data-icon %s and draws lucide-%s", (name, dataIcon, glyph) => {
    const Icon = components[name];
    const svg = render(<Icon />).container.querySelector("svg")!;
    expect(svg.dataset.icon).toBe(dataIcon);
    expect(svg).toHaveClass(`lucide-${glyph}`);
  });

  it.each(Object.entries(components))("%s is a Lucide icon at stroke 1.5", (_name, Icon) => {
    const { container } = render(<Icon size={18} />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveClass("lucide");
    expect(svg).toHaveAttribute("stroke-width", "1.5");
    expect(svg).toHaveAttribute("width", "18");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.dataset.icon).toBeTruthy();
  });

  it("does not let a caller change the stroke", () => {
    const { container } = render(<icons.Search {...({ strokeWidth: 3 } as object)} />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("stroke-width", "1.5");
    expect(svg).toHaveAttribute("width", "15");
  });

  it("does not let a caller's style change the stroke", () => {
    const { container } = render(
      <icons.Search style={{ strokeWidth: 3, color: "red" }} />,
    );
    const svg = container.querySelector("svg")!;
    expect(svg.style.strokeWidth).toBe("1.5");
    expect(svg.style.color).toBe("red");
  });

  it("builds the note chip icon from Lucide's FileText shapes", () => {
    const built = createNoteIconElement();
    const { container } = render(<icons.FileText />);
    expect(shapes(built)).toEqual(shapes(container.querySelector("svg")!));
    expect(built.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(built).toHaveClass("lucide");
    expect(built.dataset.icon).toBe("doc");
    for (const [name, value] of Object.entries({
      viewBox: "0 0 24 24",
      "aria-hidden": "true",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }))
      expect(built).toHaveAttribute(name, value);
    expect(built).not.toHaveAttribute("width");
    expect(built).not.toHaveAttribute("height");
  });

  it("keeps the earlier aliases", () => {
    expect(icons.Link).toBe(icons.Link2);
    expect(icons.ArrowLeft).toBe(icons.ChevronLeft);
    const link = render(<icons.Link2 />).container.querySelector("svg");
    expect(link).toHaveClass("lucide-link");
    const back = render(<icons.ArrowLeft />).container.querySelector("svg");
    expect(back).toHaveClass("lucide-chevron-left");
  });

  it("keeps lucide-react inside icons.tsx", () => {
    // The declaration file only adds a type; it imports nothing at run time.
    expect(containing("lucide-react")).toEqual([
      "src/ui/icons.tsx",
      "src/ui/lucide-icon-data.d.ts",
    ]);
  });

  it("builds SVG nodes only in icons.tsx", () => {
    expect(containing("createElementNS")).toEqual(["src/ui/icons.tsx"]);
  });

  it("limits inline SVG to the logo and Study score chart", () => {
    expect(containing("<svg")).toEqual([
      "src/ui/NotesMark.tsx",
      "src/ui/StudyHome.tsx", // The chart plots quiz scores from the selected subject.
    ]);
  });
});
