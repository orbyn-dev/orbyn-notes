import assert from "node:assert/strict";
import test from "node:test";
import { serve } from "../src/protocol.ts";

const rpc = (method: string, params = {}, id: number | null = 1) =>
  JSON.stringify({ jsonrpc: "2.0", method, params, ...(id === null ? {} : { id }) });
const create = (args: object) => rpc("tools/call", { name: "notes_create", arguments: args });
const note = { requestId: "ridge", title: "Ridge", text: "Look east." };

test("handshake gates access, create and read expose only graph metadata", async () => {
  const calls: object[] = [];
  const send = serve(async (request) => {
    calls.push(request);
    return { ...note, links: [], backlinks: ["trip"] };
  });
  const early = await send(create(note));
  assert.ok(early && "error" in early && early.error.code === -32002);
  await send(rpc("initialize", { protocolVersion: "2025-06-18" }));
  assert.equal(await send(rpc("notifications/initialized", {}, null)), undefined);
  const created = await send(create(note));
  const read = await send(rpc("tools/call", { name: "notes_read", arguments: { requestId: "ridge" } }));
  assert.deepEqual(calls, [
    { op: "create", ...note, links: [] },
    { op: "read", requestId: "ridge" },
  ]);
  assert.deepEqual(created, read);
  assert.match(JSON.stringify(read), /"backlinks":\["trip"\]/);
  assert.doesNotMatch(JSON.stringify(read), /Look east/);
});

test("invalid inputs never reach desktop and denied requests are tool errors", async () => {
  let calls = 0;
  const send = serve(async () => {
    calls++;
    return { error: "unavailable" };
  });
  await send(rpc("initialize", { protocolVersion: "2025-06-18" }));
  await send(rpc("notifications/initialized", {}, null));
  for (const patch of [
    { op: "read" },
    { title: " " },
    { text: "x".repeat(4001) },
    { requestId: "../x" },
    { links: ["ridge"] },
    { links: ["a", "a"] },
    { links: Array.from({ length: 13 }, (_, i) => String(i)) },
  ]) {
    const result = await send(create({ ...note, ...patch }));
    assert.ok(result && "error" in result && result.error.code === -32602);
  }
  assert.equal(calls, 0);
  const denied = await send(create({ ...note, links: ["missing"] }));
  assert.ok(denied && "result" in denied);
  assert.deepEqual(denied.result, { isError: true, content: [{ type: "text", text: "unavailable" }] });
  assert.equal(calls, 1);
});

test("subject tools reject invalid calls and return only tool-specific public fields", async () => {
  const calls: object[] = [];
  let reply: unknown;
  const send = serve(async request => {
    calls.push(request);
    return reply;
  });
  await send(rpc("initialize", { protocolVersion: "2025-06-18" }));
  await send(rpc("notifications/initialized", {}, null));
  const call = (name: string, args: object) => send(rpc("tools/call", { name, arguments: args }));
  const create = { name: "Art", color: "blue" };
  const update = { subject: "Art", examDate: null };
  const file = { title: " Painting ", subject: "Art" };
  const list = "subjects_list";
  for (const [name, args] of [
    [list, { requestId: "1" }],
    ["subjects_create", { ...create, name: " " }],
    ["subjects_create", { ...create, name: "a".repeat(101) }],
    ["subjects_create", { ...create, color: "red" }],
    ["subjects_create", { ...create, examDate: "2031-02-29" }],
    ["subjects_update", { subject: "Art" }],
    ["subjects_update", { ...update, op: "read" }],
    ["subjects_update", { ...update, name: null }],
    ["subjects_file_note", { ...file, title: "a".repeat(501) }],
    ["subjects_file_note", { ...file, requestId: "id" }],
  ] as const) {
    const result = await call(name, args);
    assert.ok(result && "error" in result && result.error.code === -32602);
  }
  assert.equal(calls.length, 0);
  const subject = { ...create, examDate: null, noteCount: 1 };
  const created = { ...subject, noteCount: 0 };
  const renamed = { ...subject, name: "Music", color: "purple" };
  const rename = { subject: "Art", name: " Music ", color: "purple" };
  const filed = { ...file, changed: false };
  const extra = { ...subject, id: "private", text: "private" };
  for (const [name, args, raw, expected] of [
    [list, {}, { subjects: [extra], libraryId: "private" }, { subjects: [subject] }],
    ["subjects_create", { ...create, name: " Art " }, { ...created, id: "private" }, created],
    ["subjects_update", rename, renamed, renamed],
    ["subjects_update", update, extra, subject],
    ["subjects_file_note", file, { ...filed, noteId: "private" }, filed],
  ] as const) {
    reply = raw;
    const response = await call(name, args);
    assert.deepEqual(calls.at(-1), { op: name, ...args });
    assert.ok(response && "result" in response);
    assert.deepEqual(response.result, {
      content: [{ type: "text", text: JSON.stringify(expected) }], structuredContent: expected,
    });
  }
  for (const [name, args, raw] of [
    [list, {}, { subjects: [extra, { ...extra, noteCount: -1 }] }],
    ["subjects_create", create, { ...created, color: "red" }],
    ["subjects_create", create, { ...created, name: "Other" }],
    ["subjects_create", create, { ...created, color: "green" }],
    ["subjects_create", create, { ...created, examDate: "2030-01-01" }],
    ["subjects_create", { ...create, examDate: "2030-01-01" }, created],
    ["subjects_create", create, subject],
    ["subjects_update", update, renamed],
    ["subjects_update", update, { ...subject, examDate: "2030-01-01" }],
    ["subjects_update", rename, { ...renamed, name: "Art" }],
    ["subjects_update", rename, { ...renamed, color: "green" }],
    ["subjects_create", create, { ...created, error: null }],
    ["subjects_update", update, { ...subject, error: "private" }],
    [list, {}, { subjects: [subject], error: false }],
    ["subjects_file_note", file, { ...filed, error: "" }],
    ["notes_create", note, { ...note, links: [], backlinks: [], error: null }],
    ["notes_read", { requestId: note.requestId }, { ...note, links: [], backlinks: [], error: null }],
    ["subjects_update", update, { ...extra, examDate: "2030-02-30" }],
    ["subjects_file_note", file, { ...filed, changed: 1 }],
    ["subjects_file_note", file, { ...filed, title: "private" }],
  ] as const) {
    reply = raw;
    const response = await call(name, args);
    assert.ok(response && "result" in response);
    assert.deepEqual(response.result, { isError: true, content: [{ type: "text", text: "desktop_unavailable" }] });
  }
  for (const error of ["subject_not_found", "subject_name_taken", "note_not_found", "note_ambiguous", "note_in_other_subject"]) {
    reply = { error, id: "private", text: "private" };
    const response = await call("subjects_file_note", file);
    assert.ok(response && "result" in response);
    assert.deepEqual(response.result, { isError: true, content: [{ type: "text", text: error }] });
  }
});
