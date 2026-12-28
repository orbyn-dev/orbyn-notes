import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Material, Subject } from "../library/contracts";
import { PdfOpenError, type PdfFile, type OpenPdf } from "../pdf/contracts";
import { Check, ChevronLeft, ChevronRight, Layers, Minus, Plus } from "./icons";
import type { MaterialEdit } from "./MaterialDialog";
import { PdfNotes, type PdfNotesHandle, type PdfNotesStatus } from "./PdfNotes";
import { pdfFileMessage, usePdfActions } from "./PdfRow";
import type { SubjectViewProps } from "./SubjectView";
import "../styles/pdf-reader.css";

type Props = Pick<SubjectViewProps, "library" | "snapshot" | "onSnapshot" | "onPdfDirty"> & {
  onDetached(text: string): void;
  item: Extract<Material, { kind: "pdf" }>;
  subject: Subject;
  back(): void;
  edit(value: MaterialEdit): void;
};
function message(reason: unknown) {
  if (reason instanceof PdfOpenError) {
    if (reason.code === "password") return "This PDF has a password. Orbyn Notes can’t open it yet.";
    if (reason.code === "damaged") return "This PDF is damaged.";
  }
  return pdfFileMessage(reason) ?? "The PDF reader is unavailable. It needs a connection the first time.";
}

// design: notes-subjects/subject-pdf
// design: notes-subjects/subject-pdf-phone
export default function PdfReader({ item, subject, library, snapshot, onSnapshot, onPdfDirty, onDetached, back, edit }: Props) {
  const notes = useRef<PdfNotesHandle>(null);
  const [status, setStatus] = useState<PdfNotesStatus>("saved");
  const [show, setShow] = useState("Both");
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [file, setFile] = useState<PdfFile | null>(null);
  const [error, setError] = useState("");
  const [final, setFinal] = useState(false);
  const [attempt, retry] = useState(0);
  const [width, setWidth] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selection, select] = useState("");
  const backwards = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const topic = subject.topics.find(t => t.id === item.topicId);
  const pages = file?.pages ?? null;
  const visible = show !== "Notes";
  const leaving = useRef(false);
  const [action, setAction] = useState<"edit" | "delete" | null>(null);
  async function leave(deleting?: boolean) {
    if (leaving.current) return;
    leaving.current = true;
    try {
      if (!await notes.current?.flush()) { if (show === "PDF") setShow("Both"); return; }
      if (!notes.current) return;
      if (deleting === undefined) back();
      else setAction(deleting ? "delete" : "edit");
    } finally { leaving.current = false; }
  }
  // Use the revision published by flush, not the item captured by the menu.
  useEffect(() => {
    if (action === null) return;
    edit({ kind: "pdf", item, deleting: action === "delete" });
    setAction(null);
  }, [action, edit, item]);
  function fail(reason: unknown) {
    setFinal(reason instanceof PdfOpenError && reason.code !== "unavailable");
    setError(message(reason));
  }
  const { menu, notice } = usePdfActions(item, library, (deleting = false) => void leave(deleting));

  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let opened: PdfFile | undefined;
    async function load() {
      const open: OpenPdf = (await import("../pdf/engine")).openPdf;
      if (signal.aborted) return;
      const bytes = await library.readPdf(item.id, signal);
      if (signal.aborted) { bytes.fill(0); return; }
      opened = await open(bytes, signal);
      if (signal.aborted) await opened.close();
      else setFile(opened);
    }
    setFile(null);
    setLoading(true);
    setError("");
    void load().catch(reason => { if (!signal.aborted) fail(reason); });
    return () => {
      controller.abort();
      void opened?.close().catch(() => {});
    };
  }, [library, item.id, attempt]);

  useLayoutEffect(() => {
    const node = viewport.current!;
    if (!visible) return;
    let timer: number;
    const measure = () => { if (node.clientWidth) setWidth(node.clientWidth); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(measure, 120);
    });
    observer.observe(node);
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [visible]);
  useLayoutEffect(() => {
    scroller.current!.scrollTop = scroller.current!.scrollLeft = 0;
  }, [page]);
  const pixels = Math.round(width * zoom / 100);
  useLayoutEffect(() => {
    if (!file || !pixels || !visible) return;
    const controller = new AbortController();
    const { signal } = controller;
    const target = paper.current!;
    const canvas = document.createElement("canvas");
    const text = document.createElement("div");
    target.replaceChildren(canvas, text);
    setLoading(true);
    setError("");
    function capture() {
      const range = window.getSelection();
      select(range && text.contains(range.anchorNode) && text.contains(range.focusNode) ? range.toString().trim() : "");
    }
    document.addEventListener("selectionchange", capture);
    void file.page(page).then(async sheet => {
      if (signal.aborted) return;
      target.style.aspectRatio = sheet.width + " / " + sheet.height;
      await sheet.render({ canvas, text, width: pixels, signal });
      if (!signal.aborted) {
        const node = scroller.current!;
        if (backwards.current) node.scrollTop = node.scrollHeight - node.clientHeight;
        backwards.current = false;
        setLoading(false);
      }
    }).catch(reason => { if (!signal.aborted) fail(reason); });
    return () => {
      controller.abort();
      document.removeEventListener("selectionchange", capture);
      select("");
      target.replaceChildren();
    };
  }, [file, page, pixels, visible]);

  function jump(number: number, bottom = false) {
    if (!pages || number < 1 || number > pages) return;
    if (!visible) setShow("Both");
    if (number === page) scroller.current!.scrollTop = 0;
    backwards.current = bottom;
    setPage(number);
  }
  return <section className="pdf-reader" aria-label={item.title}>
    <header>
      <nav aria-label="Location">
        <button autoFocus onClick={() => void leave()}><ChevronLeft /><span>{subject.name}</span></button>
        {topic && <><span>/</span><span>{topic.name}</span></>}
        <span>/</span><b>{item.title}</b>
      </nav>
      <span role="status">{status === "saved" && <Check size={14} />}
        {status === "saved" ? "Saved" : status === "saving" ? "Saving" : "Not saved"}</span>
      {menu}
    </header>
    {notice}
    <div className="pdf-bar">
      {topic && <span className="pdf-topic"><Layers size={12} /><span>{topic.name}</span></span>}
      <div role="group" aria-label="Show">
        {["Both", "PDF", "Notes"].map(mode =>
          <button key={mode} aria-pressed={mode === show} onClick={() => setShow(mode)}>{mode}</button>)}
      </div>
    </div>
    <div className="pdf-split" data-both={show === "Both"}>
      <section className="pdf-pane" hidden={!visible} aria-label="PDF" tabIndex={0} onKeyDown={e => {
        if (e.key !== "PageUp" && e.key !== "PageDown") return;
        e.preventDefault();
        const node = scroller.current!;
        const down = e.key === "PageDown";
        const end = node.scrollHeight - node.clientHeight;
        if (down ? node.scrollTop < end - 1 : node.scrollTop > 1) {
          const step = node.clientHeight * 0.9;
          node.scrollTop = down ? Math.min(end, node.scrollTop + step) : Math.max(0, node.scrollTop - step);
        } else jump(page + (down ? 1 : -1), !down);
      }}>
        <div className="pdf-bar">
          <button aria-label="Previous page" disabled={page === 1} onClick={() => jump(page - 1, true)}><ChevronLeft /></button>
          <span role="status">{pages && `Page ${page} of ${pages}`}</span>
          <button aria-label="Next page" disabled={!pages || page >= pages} onClick={() => jump(page + 1)}><ChevronRight /></button>
          <button aria-label="Zoom out" disabled={!file || zoom === 100} onClick={() => setZoom(zoom - 25)}><Minus /></button>
          <span>{zoom}%</span>
          <button aria-label="Zoom in" disabled={!file || zoom === 300} onClick={() => setZoom(zoom + 25)}><Plus /></button>
        </div>
        <div ref={scroller} className="pdf-scroll" role="group" tabIndex={0} aria-label="PDF page">
          <div ref={viewport}>
            {error ? <div role="alert">{error} {!final && <button onClick={() => retry(attempt + 1)}>Try again</button>}</div>
              : loading && <div role="status">Loading PDF…</div>}
            <div className="pdf-paper" ref={paper} style={{ width: pixels, visibility: loading || error ? "hidden" : "visible" }} />
          </div>
        </div>
      </section>
      <div className="pdf-writing" hidden={show === "PDF"}>
        <PdfNotes ref={notes} item={item} snapshot={snapshot} library={library} onSnapshot={onSnapshot}
          page={page} pages={pages} onPage={jump} quote={() => selection} canQuote={!!selection}
          onStatus={next => { setStatus(next); if (next === "unsaved" && show === "PDF") setShow("Both"); }} onDirty={onPdfDirty} onDetached={onDetached} />
      </div>
    </div>
  </section>;
}
