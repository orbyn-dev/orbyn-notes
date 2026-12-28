// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openPdf } from "../../src/pdf/engine";

// Run the real parser across a transferable channel without a browser Worker.
const modulePath = "pdfjs-dist/legacy/build/pdf.worker.mjs";
const { WorkerMessageHandler } = await import(modulePath);
const terminated = vi.fn();
class ParserPort {
  constructor() {
    const { port1, port2 } = new MessageChannel();
    WorkerMessageHandler.initializeFromPort(port2);
    port1.start();
    port2.start();
    return Object.assign(port1, {
      terminate() {
        port1.close();
        port2.close();
        terminated();
      },
    });
  }
}
beforeEach(() => {
  terminated.mockClear();
  vi.stubGlobal("Worker", ParserPort);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function tinyPdf(locked = false) {
  let data = "%PDF-1.4\n";
  const objects = [
    "/Type /Catalog /Pages 2 0 R",
    "/Type /Pages /Count 1 /Kids [3 0 R]",
    "/Type /Page /Parent 2 0 R /MediaBox [0 0 72 144] /Resources << >>",
  ];
  if (locked) {
    const field = "0".repeat(64);
    objects.push(`/Filter /Standard /V 1 /R 2 /P -4 /O <${field}> /U <${field}>`);
  }
  let table = "0000000000 65535 f \n";
  objects.forEach((body, i) => {
    table += String(data.length).padStart(10, "0") + " 00000 n \n";
    data += `${i + 1} 0 obj\n<< ${body} >>\nendobj\n`;
  });
  const offset = data.length, size = objects.length + 1;
  data += `xref\n0 ${size}\n${table}trailer\n<< /Root 1 0 R /Size ${size} `;
  if (locked) data += "/Encrypt 4 0 R /ID [<0123> <0123>] ";
  return new TextEncoder().encode(data + `>>\nstartxref\n${offset}\n%%EOF\n`);
}

it("reports CSS pixels and closes each document independently, once", async () => {
  const signal = new AbortController().signal;
  const a = await openPdf(tinyPdf(), signal);
  const b = await openPdf(tinyPdf(), signal);
  expect(a.pages).toBe(1);
  await Promise.all([a.close(), a.close()]);
  await expect(a.page(1)).rejects.toMatchObject({ name: "AbortError" });
  expect(terminated).toHaveBeenCalledOnce();
  expect(await b.page(1)).toMatchObject({ width: 96, height: 192 });
  await b.close();
  expect(terminated).toHaveBeenCalledTimes(2);
});

it("maps damaged and protected files and disposes failed opens", async () => {
  const signal = new AbortController().signal;
  await expect(openPdf(new Uint8Array([1]), signal)).rejects.toMatchObject({ code: "damaged" });
  await expect(openPdf(tinyPdf(true), signal)).rejects.toMatchObject({ code: "password" });
  expect(terminated).toHaveBeenCalledTimes(2);
});

it("rejects a cancelled open and releases a live file on abort", async () => {
  const controller = new AbortController();
  const file = await openPdf(tinyPdf(), controller.signal);
  const pending = openPdf(tinyPdf(), controller.signal);
  controller.abort("left screen");
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await expect(file.page(1)).rejects.toMatchObject({ name: "AbortError" });
  await file.close();
  expect(terminated).toHaveBeenCalledOnce();
});

it("reports an unavailable worker without exposing its error", async () => {
  vi.stubGlobal("Worker", class { constructor() { throw new Error("private"); } });
  await expect(openPdf(tinyPdf(), new AbortController().signal))
    .rejects.toMatchObject({ code: "unavailable", message: "unavailable" });
});
