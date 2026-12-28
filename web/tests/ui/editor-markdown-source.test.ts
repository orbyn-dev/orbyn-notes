import { describe, expect, it } from "vitest";
import {
  createMarkdownSource,
  parseMarkdownSource,
} from "../../src/editor/markdownSource";
import type { NoteDocument } from "../../src/domain/contracts";
it.each([
  "https://example.test/?x=&copy;",
  "https://example.test/?x=&#169;&other=1",
  "https://example.test/a(b)",
  "https://example.test/caf%C3%A9",
  "https://example.test/a%5Cb%3Cc%3E?x=&copy;",
])(
  "preserves an external destination after unrelated source edits: %s",
  (href) => {
    const document: NoteDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Link",
              marks: [{ type: "link", attrs: { href } }],
            },
          ],
        },
      ],
    };
    const source = createMarkdownSource(document);
    const edited = parseMarkdownSource(source.text + "\n\nExtra", source);
    expect(edited.content[0]?.content?.[0]?.marks?.[0]?.attrs?.href).toBe(href);
  },
);
it.each([
  "https://example.test/a\\b",
  "https://example.test/a<b>",
  "https://example.test/café",
])(
  "refuses source admission when the parser normalizes a stored destination: %s",
  (href) => {
    const document: NoteDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Link",
              marks: [{ type: "link", attrs: { href } }],
            },
          ],
        },
      ],
    };
    const original = structuredClone(document);
    expect(() => createMarkdownSource(document)).toThrow(
      "This link cannot be preserved as Markdown",
    );
    expect(document).toEqual(original);
  },
);
it("round-trips an untouched structured note exactly, including empty paragraphs", () => {
  const document: NoteDocument = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Heading" }],
      },
      { type: "paragraph" },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "A bold note", marks: [{ type: "bold" }] },
        ],
      },
    ],
  };
  const source = createMarkdownSource(document);
  expect(parseMarkdownSource(source.text, source)).toEqual(document);
  expect(
    parseMarkdownSource(source.text + "\n\nAnother line", source).content,
  ).toContainEqual({
    type: "paragraph",
    content: [{ type: "text", text: "Another line" }],
  });
});
it("preserves original note references and refuses fabricated or foreign reference tokens", () => {
  const link = {
    type: "noteLink",
    attrs: {
      version: 1,
      target: {
        kind: "note",
        accountId: "11111111-1111-4111-8111-111111111111",
        libraryEpoch: "22222222-2222-4222-8222-222222222222",
        noteId: "target",
      },
    },
  };
  const document = {
    type: "doc",
    content: [{ type: "paragraph", content: [link] }],
  } as NoteDocument;
  const source = createMarkdownSource(document);
  expect(
    parseMarkdownSource(source.text + " text", source).content[0]?.content?.[0],
  ).toEqual(link);
  expect(() => parseMarkdownSource("[[note:unknown]]", source)).toThrow(
    "Unknown reference",
  );
  expect(() => parseMarkdownSource(source.text)).toThrow("Unknown reference");
});
it("keeps a zero-based ordered list at zero in the Markdown source view", () => {
  const document: NoteDocument = {
    type: "doc",
    content: [
      {
        type: "orderedList",
        attrs: { start: 0 },
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Zero" }] },
            ],
          },
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "One" }] },
            ],
          },
        ],
      },
    ],
  };
  expect(createMarkdownSource(document).text).toBe("0. Zero\n1. One");
});
it("preserves an initial horizontal rule and rejects content that the import codec would flatten", () => {
  expect(parseMarkdownSource("---\n\nText").content[0]?.type).toBe(
    "horizontalRule",
  );
  expect(() => parseMarkdownSource("![diagram](diagram.png)")).toThrow(
    "not supported",
  );
  expect(() => parseMarkdownSource("| A | B |\n| - | - |")).toThrow(
    "not supported",
  );
  expect(() =>
    createMarkdownSource({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Underline", marks: [{ type: "underline" }] },
          ],
        },
      ],
    }),
  ).toThrow("Keep using Rich");
});

describe("images and tables in literal code", () => {
  it("admits a tilde fence and keeps its literal image text", () => {
    expect(parseMarkdownSource("~~~\n![a](b)\n~~~").content).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "![a](b)" }],
    });
  });
  it("admits a backtick fence and keeps its literal image text", () => {
    expect(parseMarkdownSource("```\n![a](b)\n```").content).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "![a](b)" }],
    });
  });
  it("keeps a longer fence open until its own closing fence", () => {
    const document = parseMarkdownSource("````\n![a](b)\n```\n![c](d)\n````");
    expect(document.content).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "![a](b)\n```\n![c](d)" }],
    });
  });
  it("still refuses image syntax in ordinary prose", () => {
    expect(() => parseMarkdownSource("Text ![a](b)")).toThrow(
      "Images and tables are not supported. Your Markdown draft is still here.",
    );
  });
  it("still refuses image syntax after a closed code fence", () => {
    expect(() => parseMarkdownSource("```\ncode\n```\n![a](b)")).toThrow(
      "Images and tables are not supported. Your Markdown draft is still here.",
    );
  });
  it("keeps an escaped image out of the guard, as before", () => {
    const document = parseMarkdownSource("!\\[a](b)");
    expect(document.content).toContainEqual({
      type: "paragraph",
      content: [{ type: "text", text: "![a](b)" }],
    });
  });
  it("admits image syntax inside a fence nested in a blockquote", () => {
    const document = parseMarkdownSource("> ~~~\n> ![a](b)\n> ~~~");
    expect(document.content).toContainEqual({
      type: "blockquote",
      content: [
        {
          type: "codeBlock",
          attrs: { language: null },
          content: [{ type: "text", text: "![a](b)" }],
        },
      ],
    });
  });
  it("admits image syntax inside an indented code block", () => {
    expect(parseMarkdownSource("    ![a](b)").content).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "![a](b)" }],
    });
  });
  it("admits image syntax inside an inline code span", () => {
    expect(parseMarkdownSource("`![a](b)`").content).toContainEqual({
      type: "paragraph",
      content: [{ type: "text", text: "![a](b)", marks: [{ type: "code" }] }],
    });
  });
  it("admits a table inside a fenced code block", () => {
    expect(parseMarkdownSource("~~~\n| a | b |\n~~~").content).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "| a | b |" }],
    });
  });
  it("still refuses a table in ordinary prose", () => {
    expect(() => parseMarkdownSource("| A | B |\n| - | - |")).toThrow(
      "Images and tables are not supported. Your Markdown draft is still here.",
    );
  });
  it("refuses a table-shaped line in prose, as the earlier guard did", () => {
    expect(() => parseMarkdownSource("| a | b |")).toThrow(
      "Images and tables are not supported. Your Markdown draft is still here.",
    );
  });
  it("refuses reference-style image syntax", () => {
    for (const draft of [
      "![alt][ref]",
      "![alt][]",
      "![alt] [ref]",
      "![alt][ref]\n\n[unused]: http://example.com/image.png",
    ])
      expect(() => parseMarkdownSource(draft)).toThrow(
        "Images and tables are not supported. Your Markdown draft is still here.",
      );
  });
  it("admits reference-style image syntax inside a fenced code block", () => {
    expect(parseMarkdownSource("~~~\n![alt][ref]\n~~~").content).toContainEqual(
      {
        type: "codeBlock",
        attrs: { language: null },
        content: [{ type: "text", text: "![alt][ref]" }],
      },
    );
    expect(parseMarkdownSource("~~~\n![alt]\n~~~").content).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "![alt]" }],
    });
  });
  it("keeps an escaped reference-style image out of the refusal, as before", () => {
    const document = parseMarkdownSource("!\\[alt][ref]");
    expect(document.content).toContainEqual({
      type: "paragraph",
      content: [{ type: "text", text: "![alt][ref]" }],
    });
  });
  it("keeps a codec refusal that is not an image or a table", () => {
    expect(() => parseMarkdownSource("[a](relative/path)")).toThrow(
      "unsafe_link: Only HTTPS, HTTP and email links are supported.",
    );
  });
  it("admits a real table inside a fenced code block as literal text", () => {
    const document = parseMarkdownSource("~~~\n| A | B |\n| - | - |\n~~~");
    expect(document.content).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "| A | B |\n| - | - |" }],
    });
  });
  it("refuses the source marker before it reads the draft for images", () => {
    expect(() => parseMarkdownSource("\uE000ORBYN0\uE001 ![a](b)")).toThrow(
      "Unsupported source marker. Your Markdown draft is still here.",
    );
  });
  it("admits a fenced code block in a CRLF draft as literal text", () => {
    expect(
      parseMarkdownSource("~~~\r\n![alt][ref]\r\n~~~\r\n").content,
    ).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "![alt][ref]" }],
    });
    expect(
      parseMarkdownSource("~~~\r\n![a](b)\r\n~~~\r\n").content,
    ).toContainEqual({
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "![a](b)" }],
    });
  });
  it("still refuses image and table syntax in the prose of a CRLF draft", () => {
    expect(() => parseMarkdownSource("![alt][ref]\r\n")).toThrow(
      "Images and tables are not supported. Your Markdown draft is still here.",
    );
    expect(() => parseMarkdownSource("| a | b |\r\n")).toThrow(
      "Images and tables are not supported. Your Markdown draft is still here.",
    );
    expect(() => parseMarkdownSource("![a](b)\r\n")).toThrow(
      "Images and tables are not supported. Your Markdown draft is still here.",
    );
  });
});
