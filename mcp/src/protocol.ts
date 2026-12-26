const requestId = { type: "string", pattern: "^[a-zA-Z0-9_-]{1,64}$" };
const pattern = new RegExp(requestId.pattern);
const fields = {
  requestId,
  title: { type: "string", minLength: 1, maxLength: 120 },
  text: { type: "string", minLength: 1, maxLength: 4000 },
  links: { type: "array", items: requestId, maxItems: 12, uniqueItems: true },
};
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
];

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
const validId = (v: unknown): v is string => typeof v === "string" && pattern.test(v);
const validText = (v: unknown, max: number) =>
  typeof v === "string" && v.length <= max && v.trim().length > 0;

function command(name: unknown, args: unknown) {
  if (!record(args) || !validId(args.requestId)) return;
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
    if (
      !record(reply) ||
      reply.requestId !== request.requestId ||
      !Array.isArray(reply.links) ||
      !Array.isArray(reply.backlinks) ||
      !reply.links.every(validId) ||
      !reply.backlinks.every(validId) ||
      !validText(reply.title, fields.title.maxLength)
    ) {
      const text =
        record(reply) && typeof reply.error === "string" && errors.has(reply.error)
          ? reply.error
          : "desktop_unavailable";
      return send({ isError: true, content: [{ type: "text", text }] });
    }
    const { requestId, title, links, backlinks } = reply;
    const data = { requestId, title, links, backlinks };
    return send({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
  };
}
