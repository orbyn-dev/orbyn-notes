const requestId = { type: "string", pattern: "^[a-zA-Z0-9_-]{1,64}$" };
const pattern = new RegExp(requestId.pattern);
const fields = {
  requestId,
  title: { type: "string", minLength: 1, maxLength: 120 },
  text: { type: "string", minLength: 1, maxLength: 4000 },
  links: { type: "array", items: requestId, maxItems: 12, uniqueItems: true },
};
const subjectName = { type: "string", minLength: 1, maxLength: 100, pattern: "\\S" };
const color = { type: "string", enum: ["green", "blue", "purple"] };
const examDate = { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const changes = { name: subjectName, color, examDate };
const tools = [
  {
    name: "notes_create",
    description:
      "Save a desktop note. Link to earlier request IDs from this session. Retry only with the identical request ID and content.",
    inputSchema: {
      type: "object",
      properties: fields,
      required: ["requestId", "title", "text"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "notes_read",
    description: "Read the title, links and backlinks for a note created in this session by request ID.",
    inputSchema: {
      type: "object",
      properties: { requestId },
      required: ["requestId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "subjects_list",
    description: "List active local subjects and live note counts in subject order.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "subjects_create",
    description: "Create a local subject. Creating the first subject upgrades the stored library format.",
    inputSchema: { type: "object", properties: changes, required: ["name", "color"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "subjects_update",
    description: "Update a subject by current name. Pass null to clear the exam date.",
    inputSchema: {
      type: "object", properties: { subject: subjectName, ...changes },
      required: ["subject"], minProperties: 2, additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "subjects_file_note",
    description: "File an unfiled local note by exact, case-sensitive title. Can confirm title existence across the library.",
    inputSchema: {
      type: "object", properties: { title: { type: "string", maxLength: 500 }, subject: subjectName },
      required: ["title", "subject"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
const validId = (v: unknown): v is string => typeof v === "string" && pattern.test(v);
const validText = (v: unknown, max: number) =>
  typeof v === "string" && v.length <= max && v.trim().length > 0;

const validName = (v: unknown): v is string => validText(v, 100);
const validColor = (v: unknown) => typeof v === "string" && color.enum.includes(v);
function validDate(v: unknown) {
  if (v === null) return true;
  if (typeof v !== "string" || !new RegExp(examDate.pattern).test(v)) return false;
  const time = Date.parse(v + "T00:00:00.000Z");
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(v);
}

function subjectReply(value: unknown) {
  if (!record(value)) return;
  const { name, color, examDate, noteCount } = value;
  if (validName(name) && name === name.trim() && validColor(color) && validDate(examDate) &&
      typeof noteCount === "number" && Number.isSafeInteger(noteCount) && noteCount >= 0)
    return { name, color, examDate, noteCount };
}

function command(name: unknown, args: unknown) {
  if (!record(args)) return;
  const keys = Object.keys(args);
  if (name === "subjects_list" && !keys.length) return { op: name };
  if (name === "subjects_file_note" && keys.length === 2 && validName(args.subject) &&
      typeof args.title === "string" && args.title.length <= 500)
    return { op: name, title: args.title, subject: args.subject };
  if (name === "subjects_create" || name === "subjects_update") {
    const update = name === "subjects_update";
    if (keys.every(key => Object.hasOwn(changes, key) || (update && key === "subject")) &&
        (!update || (validName(args.subject) && keys.length >= 2)) &&
        ((update && !("name" in args)) || validName(args.name)) &&
        ((update && !("color" in args)) || validColor(args.color)) &&
        (!("examDate" in args) || validDate(args.examDate)))
      return { op: name, ...args };
    return;
  }
  if (!validId(args.requestId)) return;
  const { requestId, title, text, links = [] } = args;
  if (name === "notes_read" && Object.keys(args).length === 1) return { op: "read", requestId };
  if (
    name === "notes_create" &&
    Object.keys(args).every((key) => Object.hasOwn(fields, key)) &&
    validText(title, fields.title.maxLength) &&
    validText(text, fields.text.maxLength) &&
    Array.isArray(links) &&
    links.length <= fields.links.maxItems &&
    links.every(validId) &&
    new Set(links).size === links.length &&
    !links.includes(requestId)
  )
    return { op: "create", requestId, title, text, links };
}

const versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const errors = new Set([
  "subject_not_found",
  "subject_name_taken",
  "note_not_found",
  "note_ambiguous",
  "note_in_other_subject",
  "invalid_request",
  "unavailable",
  "request_conflict",
  "session_limit",
  "save_failed",
  "desktop_unavailable",
]);
export function serve(call: (payload: NonNullable<ReturnType<typeof command>>) => Promise<unknown>) {
  let state: "initial" | "negotiating" | "ready" = "initial";
  return async (line: string) => {
    let message: unknown;
    let id: unknown = null;
    const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
    const send = (result: object) => ({ jsonrpc: "2.0", id, result });
    try {
      message = JSON.parse(line);
    } catch {
      return fail(-32700, "Parse error");
    }
    if (!record(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string")
      return fail(-32600, "Invalid request");
    const { method, params = {} } = message;
    if (message.id === undefined) {
      if (method === "notifications/initialized" && state === "negotiating") state = "ready";
      return;
    }
    if (typeof message.id !== "string" && !Number.isSafeInteger(message.id))
      return fail(-32600, "Invalid id");
    id = message.id;
    if (!record(params)) return fail(-32602, "Invalid params");
    if (method === "ping") return send({});
    if (method === "initialize" && state === "initial") {
      const version = params.protocolVersion;
      if (typeof version !== "string") return fail(-32602, "Invalid protocol version");
      state = "negotiating";
      return send({
        protocolVersion: versions.includes(version) ? version : versions[0],
        serverInfo: { name: "orbyn-notes", version: "0.1.0" },
        capabilities: { tools: {} },
      });
    }
    if (state !== "ready") return fail(-32002, "Not initialized");
    if (method === "tools/list") return send({ tools });
    if (method !== "tools/call") return fail(-32601, "Method not found");
    const request = command(params.name, params.arguments);
    if (!request) return fail(-32602, "Invalid tool name or arguments");
    const reply = await call(request);
    let data;
    if (record(reply) && !("error" in reply)) {
      if ("requestId" in request) {
        const { requestId, title, links, backlinks } = reply;
        if (requestId === request.requestId && Array.isArray(links) && Array.isArray(backlinks) &&
            links.every(validId) && backlinks.every(validId) && validText(title, fields.title.maxLength))
          data = { requestId, title, links, backlinks };
      } else if (request.op === "subjects_list") {
        if (Array.isArray(reply.subjects)) {
          const subjects = reply.subjects.map(subjectReply);
          if (subjects.every(Boolean)) data = { subjects };
        }
      } else if (request.op === "subjects_file_note" && request.subject !== undefined) {
        const { title, subject, changed } = reply;
        if (title === request.title && subject === request.subject.trim() && typeof changed === "boolean")
          data = { title, subject, changed };
      } else if (record(params.arguments)) {
        const args = params.arguments;
        const subject = subjectReply(reply);
        const expectedName = args.name ?? args.subject;
        const creating = request.op === "subjects_create";
        if (subject && validName(expectedName) && subject.name === expectedName.trim() &&
            (!("color" in args) || subject.color === args.color) &&
            (creating ? subject.noteCount === 0 && subject.examDate === (args.examDate ?? null)
                      : !("examDate" in args) || subject.examDate === args.examDate))
          data = subject;
      }
    }
    if (!data) {
      const text =
        record(reply) && typeof reply.error === "string" && errors.has(reply.error)
          ? reply.error
          : "desktop_unavailable";
      return send({ isError: true, content: [{ type: "text", text }] });
    }
    return send({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
  };
}
