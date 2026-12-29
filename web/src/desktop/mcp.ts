import { invoke } from "@tauri-apps/api/core";
import { NOTE_TITLE_LIMIT } from "../domain/validation";
import { isExamDate, SUBJECT_COLORS } from "../library/subjects";
import {
  LibraryConflictError, type LibraryMutationResult, type LibrarySnapshot,
  type NotesLibraryStore, type Subject, type SubjectInput,
} from "../library/contracts";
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

type SubjectRequest =
  | { op: "subjects_list" }
  | ({ op: "subjects_create" } & Omit<SubjectInput, "examDate"> & { examDate?: string | null })
  | ({ op: "subjects_update"; subject: string } & Partial<SubjectInput>)
  | { op: "subjects_file_note"; title: string; subject: string };

function validName(value: unknown) {
  return typeof value === "string" && value.length <= 100 && !!value.trim();
}
function validSubject(value: unknown): value is SubjectRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as SubjectRequest;
  const keys = Object.keys(r);
  if (r.op === "subjects_list") return keys.length === 1;
  if (r.op === "subjects_file_note")
    return keys.length === 3 && validName(r.subject) &&
      typeof r.title === "string" && r.title.length <= NOTE_TITLE_LIMIT;
  if (r.op !== "subjects_create" && r.op !== "subjects_update") return false;
  const update = r.op === "subjects_update";
  return keys.every(k => ["op", "name", "color", "examDate"].includes(k) || (update && k === "subject")) &&
    (!update || (validName(r.subject) && keys.length >= 3)) &&
    ((update && !("name" in r)) || validName(r.name)) &&
    ((update && !("color" in r)) || (!!r.color && SUBJECT_COLORS.includes(r.color))) &&
    (!("examDate" in r) || r.examDate === null || isExamDate(r.examDate));
}

function summaries(snapshot: LibrarySnapshot) {
  const live = new Set(snapshot.notes.filter(n => !n.trashedAt).map(n => n.id));
  const counts = new Map<string, number>();
  for (const { noteId, subjectId } of snapshot.memberships) {
    if (live.has(noteId)) counts.set(subjectId, (counts.get(subjectId) ?? 0) + 1);
  }
  return ({ id, name, color, examDate }: Subject) =>
    ({ name, color, examDate, noteCount: counts.get(id) ?? 0 });
}

// The caller serializes requests. Never accept a library ID from the client.
export function desktopNoteSession(store: NotesLibraryStore) {
  const receipts = new Map<string, { id: string; input: string }>();
  const saved = new Map<string, string>();
  const service = createNoteLinkService(store);
  let revoked = false;
  service.onInvalidate(() => { revoked = true; });
  const unavailable = { error: "unavailable" };
  let epoch: string | undefined;
  async function subjects(r: SubjectRequest, retry?: { subjectId: string | undefined; noteId: string | undefined }): Promise<object> {
    const { library } = store;
    const read = await library.read();
    if (revoked || read.mode !== "ready") return unavailable;
    const { snapshot } = read;
    const { token } = snapshot;
    epoch ??= token.epoch;
    if (epoch !== token.epoch) {
      revoked = true;
      return unavailable;
    }
    const active = snapshot.subjects.filter(s => s.state === "active");
    if (r.op === "subjects_list")
      return { subjects: active.sort((a, b) => a.order - b.order).map(summaries(snapshot)) };

    const operation = crypto.randomUUID();
    const current = r.op === "subjects_create" ? undefined : active.find(s => s.name === r.subject.trim());
    if (retry && current?.id !== retry.subjectId) return { error: "save_failed" };
    if (!current && r.op !== "subjects_create") return { error: "subject_not_found" };
    let selectedNoteId: string | undefined;
    let write: () => Promise<LibraryMutationResult>;
    if (r.op === "subjects_file_note") {
      const matches = snapshot.notes.filter(n => !n.trashedAt && n.title === r.title);
      if (retry && !matches.some(n => n.id === retry.noteId)) return { error: "save_failed" };
      if (!matches.length) return { error: "note_not_found" };
      if (matches.length > 1) return { error: "note_ambiguous" };
      const noteId = matches[0]!.id;
      selectedNoteId = noteId;
      const membership = snapshot.memberships.find(m => m.noteId === noteId);
      if (membership) return membership.subjectId === current!.id
        ? { title: r.title, subject: current!.name, changed: false }
        : { error: "note_in_other_subject" };
      const target = { subjectId: current!.id, topicId: null };
      write = () => library.setNoteSubject(noteId, target, token, operation);
    } else {
      const input: SubjectInput = {
        name: r.name?.trim() ?? current!.name,
        color: r.color ?? current!.color,
        examDate: r.examDate === undefined ? current?.examDate ?? null : r.examDate,
      };
      if (active.some(s => s.id !== current?.id && s.name === input.name))
        return { error: "subject_name_taken" };
      write = current
        ? () => library.updateSubject(current.id, input, token, operation)
        : () => library.createSubject(input, token, operation);
    }

    let result;
    try {
      result = await write();
    } catch (error) {
      if (revoked) return unavailable;
      if (error instanceof LibraryConflictError) {
        if (retry) throw error;
        return subjects(r, { subjectId: current?.id, noteId: selectedNoteId });
      }
      // An uncertain commit can only be replayed with the same inputs, token and ID.
      result = await write();
    }
    if (revoked) return unavailable;
    if (r.op === "subjects_file_note") return { title: r.title, subject: current!.name, changed: true };
    return result.subject ? summaries(result.snapshot)(result.subject) : unavailable;
  }

  async function handle(r: unknown) {
    if (revoked) return unavailable;
    if (validSubject(r)) {
      try {
        return await subjects(r);
      } catch {
        return revoked ? unavailable : { error: "save_failed" };
      }
    }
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
