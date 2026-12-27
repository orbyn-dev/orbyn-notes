import type { NoteDocument, RichNode } from "../domain/contracts";
import { validateNoteDocument } from "../domain/validation";
import {
  escapeMarkdownText,
  markdownCodeSpan,
  parseMarkdown,
} from "../transfer";
import { encodeNoteReference } from "../links/reference";
import type { NoteTarget } from "../links/contracts";

/** A source session owns references already admitted by the note, never arbitrary targets. */
export type MarkdownSource = {
  text: string;
  original: NoteDocument;
  references: Map<string, RichNode>;
};
const marker = "\uE000ORBYN";

function markdownDestination(href: string): string {
  // Markdown unescapes punctuation before URI normalization. Protect entities and
  // delimiters without percent-encoding characters that were literal in storage.
  const destination = href.replace(/[\\()<>&]/g, "\\$&");
  const parsed = parseMarkdown([
    { name: "Link.md", content: `\n[Link](${destination})` },
  ])[0]?.document.content[0]?.content?.[0]?.marks?.find(
    (mark) => mark.type === "link",
  );
  // The import parser normalizes some valid stored URLs (Unicode, backslashes,
  // angle brackets). Refuse source admission rather than retarget those links
  // after an unrelated edit; Rich view keeps the original document intact.
  if (parsed?.attrs?.href !== href)
    throw Error(
      "This link cannot be preserved as Markdown. Keep using Rich view.",
    );
  return destination;
}

export function createMarkdownSource(document: NoteDocument): MarkdownSource {
  const original = validateNoteDocument(document),
    references = new Map<string, RichNode>();
  const inline = (nodes: RichNode[] = []): string =>
    nodes
      .map((node) => {
        if (node.type === "hardBreak") return "  \n";
        if (node.type === "noteLink") {
          const token = `[[note:${encodeNoteReference(node.attrs?.target as NoteTarget)}]]`;
          references.set(token, structuredClone(node));
          return token;
        }
        if (node.type !== "text")
          throw Error(
            "This content cannot be edited as Markdown. Keep using Rich view.",
          );
        let text = escapeMarkdownText(node.text ?? "");
        for (const mark of node.marks ?? []) {
          if (mark.type === "bold") text = `**${text}**`;
          else if (mark.type === "italic") text = `*${text}*`;
          else if (mark.type === "strike") text = `~~${text}~~`;
          else if (mark.type === "code")
            text = markdownCodeSpan(node.text ?? "");
          else if (mark.type === "link")
            text = `[${text}](${markdownDestination(String(mark.attrs?.href))})`;
          else
            throw Error(
              "This formatting cannot be edited as Markdown. Keep using Rich view.",
            );
        }
        return text;
      })
      .join("");
  const blocks = (nodes: RichNode[] = []): string =>
    nodes
      .map((node) => {
        if (node.type === "paragraph") return inline(node.content);
        if (node.type === "heading")
          return `${"#".repeat(Number(node.attrs?.level) || 2)} ${inline(node.content)}`;
        if (node.type === "horizontalRule") return "---";
        if (node.type === "blockquote")
          return blocks(node.content)
            .split("\n")
            .map((line) => `> ${line}`)
            .join("\n");
        if (node.type === "codeBlock") {
          const text =
            node.content?.map((child) => child.text ?? "").join("") ?? "";
          const fence = "`".repeat(
            Math.max(
              3,
              ...[...text.matchAll(/`+/g)].map((match) => match[0].length + 1),
            ),
          );
          return `${fence}${String(node.attrs?.language ?? "")}\n${text}\n${fence}`;
        }
        if (["bulletList", "orderedList", "taskList"].includes(node.type))
          return (node.content ?? [])
            .map((item, i) => {
              const prefix =
                node.type === "orderedList"
                  ? `${Number(node.attrs?.start ?? 1) + i}. `
                  : node.type === "taskList"
                    ? `- [${item.attrs?.checked ? "x" : " "}] `
                    : "- ";
              return blocks(item.content)
                .split("\n")
                .map((line, index) =>
                  index ? " ".repeat(prefix.length) + line : prefix + line,
                )
                .join("\n");
            })
            .join("\n");
        throw Error(
          "This content cannot be edited as Markdown. Keep using Rich view.",
        );
      })
      .join("\n\n");
  const text = blocks(original.content);
  if (text.includes(marker))
    throw Error(
      "This content cannot be edited as Markdown. Keep using Rich view.",
    );
  return { text, original, references };
}

/** The codec rejects images and tables at the token level, so it knows which
 *  Markdown shapes are literal code: a fenced block, an indented code block
 *  and a code span never carry an image or a table token. The source editor
 *  states its own refusal for those two cases and keeps every other codec
 *  error, such as an unsafe link, as it is. */
function parseDraft(body: string): NoteDocument {
  try {
    // Leading newline prevents body horizontal rules being interpreted as file front matter.
    const file = { name: "Note.md", content: `\n${body}` };
    return parseMarkdown([file])[0]!.document;
  } catch (failure) {
    // The codec error code is its prefix, the same shape the importer reads.
    const code =
      failure instanceof Error ? failure.message.split(":", 1)[0] : "";
    if (code === "unsupported_image" || code === "unsupported_table")
      throw Error(
        "Images and tables are not supported. Your Markdown draft is still here.",
      );
    throw failure;
  }
}

type Fence = { char: "`" | "~"; length: number; rest: string };
/** A Markdown fence opens with three or more backticks or tildes, indented by
 *  at most three spaces. A backtick fence may not carry a backtick in its
 *  info string. A pasted draft can carry CRLF, so a line that ends in a
 *  carriage return still opens and closes its fence. */
function fenceMarker(line: string): Fence | null {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)\r?$/.exec(line);
  if (!match) return null;
  const marker = match[1]!,
    rest = match[2]!;
  if (marker.startsWith("`") && rest.includes("`")) return null;
  return { char: marker[0] as "`" | "~", length: marker.length, rest };
}
/** A fence closes with its own character, at least as long as the opening
 *  fence, and carries nothing but whitespace after the marker. */
function closesFence(line: string, open: Fence): boolean {
  const marker = fenceMarker(line);
  if (!marker) return false;
  return (
    marker.char === open.char &&
    marker.length >= open.length &&
    !marker.rest.trim()
  );
}
/** Blanks every line of a fenced code block and keeps the rest of the draft
 *  unchanged, so a guard that scans the draft keeps its exact meaning outside
 *  code. Image syntax inside a fence is literal text, not an image. */
function withoutFencedCode(text: string): string {
  const lines = text.split("\n"),
    masked: string[] = [];
  let open: Fence | null = null;
  for (const line of lines) {
    if (open) {
      masked.push(" ".repeat(line.length));
      if (closesFence(line, open)) open = null;
      continue;
    }
    const marker = fenceMarker(line);
    if (!marker) {
      masked.push(line);
      continue;
    }
    open = marker;
    masked.push(" ".repeat(line.length));
  }
  return masked.join("\n");
}

/** The codec cannot see a reference-style image whose label resolves to
 *  nothing: the parser keeps the text and drops the definition line that
 *  holds the URL, so the draft would lose a line without saying so. Every
 *  unescaped `![` that is not inline image syntax is refused, as the earlier
 *  draft-wide guard did; inline image syntax is left to the codec, which
 *  keeps it as literal code inside a fence and refuses it in prose. */
function hasReferenceImage(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    if (text[index] !== "!" || text[index + 1] !== "[") continue;
    // An escaped image is literal text, as it was for the earlier guard.
    if (index > 0 && text[index - 1] === "\\") continue;
    // Find the label's closing bracket, honouring nested and escaped brackets.
    let depth = 0,
      label = index + 2;
    for (; label < text.length; label++) {
      const character = text[label]!;
      if (character === "\\") {
        label++;
        continue;
      }
      if (character === "[") depth++;
      else if (character === "]") {
        if (!depth) break;
        depth--;
      }
    }
    // Inline image syntax carries its URL in parentheses. A reference image
    // carries it in a definition line the parser may drop.
    if (text[label + 1] !== "(") return true;
  }
  return false;
}

export function parseMarkdownSource(
  text: string,
  source?: MarkdownSource,
): NoteDocument {
  if (source && text === source.text) return structuredClone(source.original);
  // A blank draft is an empty note, not a file import: import admission rejects
  // empty files, so the source editor states its own empty document.
  if (!text.trim())
    return validateNoteDocument({
      type: "doc",
      content: [{ type: "paragraph", content: [] }],
    });
  if (text.includes(marker))
    throw Error(
      "Unsupported source marker. Your Markdown draft is still here.",
    );
  // Images and tables must never be silently flattened by the import codec.
  // The draft outside code decides the raw shapes: a reference-style image and
  // a table-shaped line. The codec decides the real ones, so literal code
  // inside a fence stays literal text.
  const prose = withoutFencedCode(text);
  if (hasReferenceImage(prose) || /^\s*\|.*\|\s*$/m.test(prose))
    throw Error(
      "Images and tables are not supported. Your Markdown draft is still here.",
    );
  const references: RichNode[] = [];
  const body = text.replace(/(?<!\\)\[\[note:[^\]\n]+\]\]/g, (token) => {
    const node = source?.references.get(token);
    if (!node)
      throw Error(
        "Choose note links in Rich view. Unknown reference tokens cannot be saved.",
      );
    references.push(node);
    return `${marker}${references.length - 1}\uE001`;
  });
  const document = parseDraft(body);
  const restore = (nodes: RichNode[]): RichNode[] =>
    nodes.flatMap((node) => {
      if (node.type === "text" && !node.text) return [];
      if (node.type === "text" && node.text?.includes(marker)) {
        if (node.marks?.length)
          throw Error(
            "Note-link tokens cannot have inline formatting. Your source draft is still here.",
          );
        const result: RichNode[] = [],
          matcher = /\uE000ORBYN(\d+)\uE001/g;
        let start = 0;
        for (const match of node.text.matchAll(matcher)) {
          if (match.index > start)
            result.push({
              type: "text",
              text: node.text.slice(start, match.index),
            });
          result.push(structuredClone(references[Number(match[1])]!));
          start = match.index + match[0].length;
        }
        if (start < node.text.length)
          result.push({ type: "text", text: node.text.slice(start) });
        return result;
      }
      if (node.content) node.content = restore(node.content);
      return [node];
    });
  document.content = restore(document.content);
  return validateNoteDocument(document);
}
