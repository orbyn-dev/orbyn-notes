import { spawn } from "node:child_process";
import { once } from "node:events";
import { isAbsolute } from "node:path";
import { createInterface } from "node:readline";
import { serve } from "./protocol.ts";

const exe = process.env.ORBYN_NOTES_EXE;
if (!exe || !isAbsolute(exe)) throw new Error("Set an absolute ORBYN_NOTES_EXE path");
const app = spawn(exe, ["--notes-mcp"], {
  // Keep the Windows GUI outside the Node kill-on-exit job when the host disconnects.
  detached: process.platform === "win32",
  stdio: ["pipe", "pipe", "ignore"],
  env: { ...process.env, ORBYN_NOTES_MCP_SESSION: "1" },
});
const output = createInterface({ input: app.stdout });
const replies = output[Symbol.asyncIterator]();
let stopped = false;
let ready = false;
function disconnect() {
  stopped = true;
  output.close();
  app.stdin.destroy();
  app.stdout.destroy();
  app.unref();
}
app.once("error", disconnect);
app.stdin.once("error", disconnect);
app.stdout.once("error", disconnect);
app.once("exit", disconnect);

// Bound even unterminated input and let the stream apply read backpressure.
async function* requests() {
  let pending = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    const lines = chunk.split("\n");
    lines[0] = pending + lines[0];
    pending = lines.pop()!;
    for (const line of lines) if (line.trim()) yield line;
    if (pending.length > 65536) break;
  }
}
const dispatch = serve(async (command) => {
  if (stopped) return { error: "desktop_unavailable" };
  // Never consume a late response as the result of a subsequent command.
  const timer = setTimeout(disconnect, 30_000);
  try {
    // Never queue writes while waiting for a local workspace to open.
    if (!ready) {
      const first = await replies.next();
      if (stopped || first.done || first.value !== "null") throw new Error("Desktop unavailable");
      ready = true;
    }
    app.stdin.write(JSON.stringify(command) + "\n");
    const reply = await replies.next();
    if (!reply.done) return JSON.parse(reply.value);
  } catch {
    disconnect();
  } finally {
    clearTimeout(timer);
  }
  return { error: "desktop_unavailable" };
});
for await (const line of requests()) {
  if (line.length > 65536) break;
  const response = await dispatch(line);
  if (response && !process.stdout.write(JSON.stringify(response) + "\n")) await once(process.stdout, "drain");
}
disconnect();
