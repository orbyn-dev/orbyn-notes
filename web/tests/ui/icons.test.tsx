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

describe("icons", () => {
  it.each(Object.entries(icons))("%s is a Lucide icon at stroke 1.5", (_name, Icon) => {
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

  it("keeps the earlier aliases", () => {
    expect(icons.Link).toBe(icons.Link2);
    expect(icons.ArrowLeft).toBe(icons.ChevronLeft);
    const link = render(<icons.Link2 />).container.querySelector("svg");
    expect(link).toHaveClass("lucide-link");
    const back = render(<icons.ArrowLeft />).container.querySelector("svg");
    expect(back).toHaveClass("lucide-chevron-left");
  });

  it("keeps lucide-react inside icons.tsx", () => {
    expect(containing("lucide-react")).toEqual(["src/ui/icons.tsx"]);
  });

  it("leaves only the logo hand-drawn", () => {
    expect(containing("<svg")).toEqual(["src/ui/NotesMark.tsx"]);
  });
});
