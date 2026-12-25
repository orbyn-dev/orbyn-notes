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

describe("icons", () => {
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
    const { container } = render(<icons.Search strokeWidth={3} />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("stroke-width", "1.5");
    expect(svg).toHaveAttribute("width", "15");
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

  it("leaves only the logo hand-drawn", () => {
    expect(containing("<svg")).toEqual(["src/ui/NotesMark.tsx"]);
  });
});
