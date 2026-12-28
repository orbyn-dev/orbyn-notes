import { invoke } from "@tauri-apps/api/core";
import type { NotesLibraryStore } from "../library/contracts";
import { NoteLinkError } from "../links/contracts";
import { createNoteLinkService } from "../links/store";
import { trackOperation } from "./closeGuard";

type Request = { requestId: string } & (
  | { op: "read" }
  | { op: "create"; title: string; text: string; links: string[] }
);
function validId(id: unknown): id is string {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}
function valid(value: unknown): value is Request {
  if (!value || typeof value !== "object") return false;
  const r = value as Request;
  if (!validId(r.requestId)) return false;
  if (r.op === "read") return Object.keys(r).length === 2;
  return r.op === "create" && Object.keys(r).length === 5 &&
    typeof r.title === "string" && r.title.length <= 120 && !!r.title.trim() &&
    typeof r.text === "string" && r.text.length <= 4000 && !!r.text.trim() &&
    Array.isArray(r.links) && r.links.length <= 12 && r.links.every(validId) &&
    new Set(r.links).size === r.links.length && !r.links.includes(r.requestId);
}

// The caller serializes requests. Never accept a library ID from the client.
export function desktopNoteSession(store: NotesLibraryStore) {
  const receipts = new Map<string, { id: string; input: string }>();
  const saved = new Map<string, string>();
  const service = createNoteLinkService(store);
  let revoked = false;
  service.onInvalidate(() => { revoked = true; });
  const unavailable = { error: "unavailable" };
  async function handle(r: unknown) {
    if (revoked) return unavailable;
    if (!valid(r)) return { error: "invalid_request" };
    const { requestId } = r;
    let receipt = receipts.get(requestId);
    if (r.op === "create") {
      const input = JSON.stringify([r.title, r.text, r.links]);
      if (receipt && receipt.input !== input) return { error: "request_conflict" };
      if (!receipt && receipts.size >= 100) return { error: "session_limit" };
      if (!receipt || !saved.has(receipt.id)) {
        const ids = r.links.map(key => receipts.get(key)?.id);
        if (ids.some(id => !id || !saved.has(id))) return unavailable;
        const proof = await service.verifyGraph();
        if (proof.status !== "ready") return unavailable;
        const refs = await Promise.all(ids.map(id => service.reference(id!))).catch(error => {
          if (error instanceof NoteLinkError && error.code === "note_link_unavailable") return null;
          throw error;
        });
        if (!refs || revoked) return unavailable;
        // Reserve the random ID before writing so an uncertain commit can be retried.
        receipt ??= { id: crypto.randomUUID(), input };
        receipts.set(requestId, receipt);
        const created = await store.create({
          title: r.title, tags: [],
          document: { type: "doc", content: [
            { type: "paragraph", content: [{ type: "text", text: r.text }] },
            ...refs.map(({ target }) => ({ type: "paragraph", content: [
              { type: "noteLink", attrs: { version: 1, target } },
            ] })),
          ] },
        }, receipt.id, { epoch: proof.token.epoch, noteIds: refs.map(ref => ref.target.noteId) })
          .catch(error => {
            if (error instanceof NoteLinkError && error.code === "note_link_unavailable") return null;
            throw error;
          });
        if (!created) return unavailable;
        saved.set(receipt.id, requestId);
      }
    }
    if (!receipt || !saved.has(receipt.id)) return unavailable;
    const note = await store.get(receipt.id);
    if (!note || note.trashedAt || note.revision !== 1) return unavailable;
    if ((await service.verifyGraph()).status !== "ready") return unavailable;
    const out = await service.outgoing(note.id);
    const back = await service.backlinks(note.id);
    if (revoked || out.status !== "ready" || back.status !== "ready") return unavailable;
    return {
      requestId, title: note.title,
      links: out.items.flatMap(({ target, resolution }) =>
        resolution.status === "available" ? saved.get(target.noteId) ?? [] : []),
      backlinks: back.items.flatMap(({ sourceId }) => saved.get(sourceId) ?? []),
    };
  }
  return { handle, close: service.close };
}

export async function serveDesktopNotes(store: NotesLibraryStore, current: () => boolean) {
  let request = await invoke("mcp_next", { reply: null });
  if (request === null) return;
  const session = current() ? desktopNoteSession(store) : null;
  try {
    while (request !== null) {
      const reply = session && current()
        ? await trackOperation(() => session.handle(request)).catch(() => ({ error: "save_failed" }))
        : { error: "unavailable" };
      request = await invoke("mcp_next", { reply: current() ? reply : { error: "unavailable" } });
    }
  } finally {
    session?.close();
  }
}
