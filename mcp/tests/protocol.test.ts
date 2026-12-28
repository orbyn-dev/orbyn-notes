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
