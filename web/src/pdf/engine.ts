import type { PDFPageProxy, RenderTask, TextLayer } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?worker&url";
import { PdfOpenError, type OpenPdf, type PdfPage } from "./contracts";
import "./text.css";

type Engine = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
declare const __PDF_ROOT__: string;
const assets = import.meta.env.BASE_URL + __PDF_ROOT__;
const maxPixels = 16_000_000;
const maxSide = 8192;
// PDF.js leaves out larger images. An A4 page scanned at 600 dpi has 35 million pixels.
const maxImagePixels = 64_000_000;
const active = new WeakMap<HTMLCanvasElement, AbortController>();

// PDF.js's canvasMaxAreaInBytes controls image resizing in the worker.
// Bound temporary main-thread surfaces (patterns, masks, groups) too.
class CanvasLimit extends Error {}
function resize(canvas: HTMLCanvasElement, width: number, height: number) {
  if (!(width > 0 && height > 0 && width <= maxSide * 2 && height <= maxSide * 2 &&
        width * height <= maxPixels * 4))
    throw new CanvasLimit();
  // Avoid allocating new width × previous height when rotating a large page.
  canvas.height = 0;
  canvas.width = width;
  canvas.height = height;
}

class CanvasFactory {
  create(width: number, height: number) {
    const canvas = document.createElement("canvas");
    resize(canvas, width, height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new PdfOpenError("unavailable");
    return { canvas, context };
  }
  reset({ canvas }: { canvas: HTMLCanvasElement }, width: number, height: number) {
    resize(canvas, width, height);
  }
  getNoAlphaContext(canvas: HTMLCanvasElement) {
    return canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  }
  destroy(entry: { canvas: HTMLCanvasElement | null; context: CanvasRenderingContext2D | null }) {
    if (entry.canvas) entry.canvas.width = 0;
    entry.canvas = entry.context = null;
  }
}

function aborted() {
  return new DOMException("Aborted", "AbortError");
}

function failure(error: unknown) {
  if (error instanceof DOMException && error.name === "AbortError") return error;
  if (error instanceof PdfOpenError) return error;
  if (error instanceof CanvasLimit) return new PdfOpenError("damaged");
  if (error instanceof Error) {
    switch (error.name) {
      case "PasswordException":
        return new PdfOpenError("password");
      case "InvalidPDFException":
      case "FormatError":
        return new PdfOpenError("damaged");
    }
  }
  return new PdfOpenError("unavailable");
}

// A failed module worker may never answer a PDF.js request.
async function untilStopped<T>(promise: Promise<T>, signal: AbortSignal) {
  let stop!: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });
  try {
    return await Promise.race([promise, interrupted]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

export const openPdf: OpenPdf = async (bytes, signal) => {
  if (signal.aborted) throw aborted();
  if (!bytes.length) throw new PdfOpenError("damaged");
  const lifetime = new AbortController();
  const stopped = lifetime.signal;
  let port: Worker | undefined;
  let worker: ReturnType<Engine["PDFWorker"]["create"]> | undefined;
  let task: ReturnType<Engine["getDocument"]> | undefined;
  let closing: Promise<void> | undefined;

  async function dispose() {
    signal.removeEventListener("abort", cancel);
    // destroy() waits for the worker handshake and the Terminate reply.
    // Bound that wait even when the worker script failed to load.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        task?.destroy(),
        new Promise<void>(resolve => { timer = setTimeout(resolve, 500); }),
      ]);
    } catch {
      // The port still belongs to us if PDF.js teardown failed.
    } finally {
      clearTimeout(timer);
      worker?.destroy();
      port?.terminate();
    }
  }
  function close(reason: Error = aborted()) {
    lifetime.abort(reason);
    return closing ??= dispose();
  }
  function cancel() { void close(); }
  function unavailable() { void close(new PdfOpenError("unavailable")); }

  signal.addEventListener("abort", cancel, { once: true });
  try {
    const pdf = await untilStopped(import("pdfjs-dist/legacy/build/pdf.mjs"), stopped);
    stopped.throwIfAborted();
    port = new Worker(workerUrl, { type: "module" });
    port.onerror = port.onmessageerror = unavailable;
    const verbosity = pdf.VerbosityLevel.ERRORS;
    worker = pdf.PDFWorker.create({ port, verbosity });
    task = pdf.getDocument({
      data: bytes, worker, verbosity,
      enableXfa: false,
      disableRange: true,
      disableStream: true,
      disableAutoFetch: true,
      CanvasFactory,
      maxImageSize: maxImagePixels,
      canvasMaxAreaInBytes: maxPixels * 4,
      useSystemFonts: false,
      useWorkerFetch: true,
      cMapUrl: assets + "cmaps/",
      standardFontDataUrl: assets + "standard_fonts/",
      iccUrl: assets + "iccs/",
      wasmUrl: assets + "wasm/",
    });
    const document = await untilStopped(task.promise, stopped);
    stopped.throwIfAborted();
    return {
      pages: document.numPages,
      close: () => close(),
      async page(number) {
        try {
          stopped.throwIfAborted();
          const page = await untilStopped(document.getPage(number), stopped);
          stopped.throwIfAborted();
          return wrapPage(pdf, page, stopped);
        } catch (error) {
          throw failure(stopped.reason ?? error);
        }
      },
    };
  } catch (error) {
    const reason = failure(stopped.reason ?? error);
    await close(reason);
    throw reason;
  }
};

// design: notes-subjects/subject-pdf, notes-subjects/subject-pdf-phone
function wrapPage(pdf: Engine, page: PDFPageProxy, stopped: AbortSignal): PdfPage {
  const { width, height } = page.getViewport({ scale: 96 / 72 });
  if (!(width > 0 && height > 0 && Number.isFinite(width + height)))
    throw new PdfOpenError("damaged");
  return {
    width, height,
    async render({ canvas, text, width: target, signal }) {
      stopped.throwIfAborted();
      if (signal.aborted) throw aborted();
      const viewport = page.getViewport({ scale: (target / width) * (96 / 72) });
      const w = viewport.width, h = viewport.height;
      if (!(w > 0 && h > 0 && Number.isFinite(w * h)))
        throw new PdfOpenError("damaged");
      const scale = Math.min(window.devicePixelRatio || 1, 3,
        maxSide / Math.max(w, h), Math.sqrt(maxPixels / (w * h)));

      active.get(canvas)?.abort();
      const owner = new AbortController();
      active.set(canvas, owner);
      const stop = AbortSignal.any([owner.signal, signal, stopped]);
      let paint: RenderTask | undefined;
      let layer: TextLayer | undefined;
      function cancel() {
        paint?.cancel();
        layer?.cancel();
        text.replaceChildren();
      }
      stop.addEventListener("abort", cancel, { once: true });
      try {
        resize(canvas, Math.max(1, Math.floor(w * scale)), Math.max(1, Math.floor(h * scale)));
        canvas.style.width = w + "px";
        canvas.style.height = h + "px";
        // Detach stale stream output even if a read was already queued.
        const container = document.createElement("div");
        text.replaceChildren(container);
        container.className = "pdfSelectableText";
        container.style.setProperty("--total-scale-factor", String(viewport.scale * page.userUnit));
        layer = new pdf.TextLayer({
          container, viewport, textContentSource: page.streamTextContent(),
        });
        const draw = () => page.render({
          canvas, viewport,
          transform: [canvas.width / w, 0, 0, canvas.height / h, 0, 0],
          annotationMode: pdf.AnnotationMode.DISABLE,
        });
        paint = draw();
        await Promise.all([
          paint.promise.catch(error => {
            if (!(error instanceof CanvasLimit) || stop.aborted) throw error;
            // Oversized masks and groups can shrink without changing the CSS or text layer.
            resize(canvas, Math.max(1, canvas.width >> 1), Math.max(1, canvas.height >> 1));
            paint = draw();
            return paint.promise;
          }).finally(() => { paint = undefined; }),
          layer.render().finally(() => { layer = undefined; }),
        ]);
        stop.throwIfAborted();
      } catch (error) {
        if (stop.aborted) throw stopped.reason ?? aborted();
        cancel();
        throw failure(error);
      } finally {
        stop.removeEventListener("abort", cancel);
        if (active.get(canvas) === owner) active.delete(canvas);
      }
    },
  };
}
