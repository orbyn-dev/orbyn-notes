import type { LibraryToken, Material, StoredMaterial, MaterialAction, MaterialInput, NotesLibrary, NoteSubject, Subject } from "./contracts";
import { LibraryCapacityError } from "./contracts";
import { activeSubject, findTopic, isExamDate, type Command, type SubjectContext } from "./subjects";
import { array, integer, invalid, LIBRARY_LIMITS, noteId, object, text, timestamp, token, uuid } from "./validation";

export const MATERIAL_ACTIONS: MaterialAction[] = [
  "material-create", "material-update", "material-delete", "homework-done",
];

// Hash before entering the snapshot transaction. Receipts outlive deleted materials.
export async function digest(args: unknown[], limit: number = LIBRARY_LIMITS.materialArguments) {
  const json = JSON.stringify(args);
  if (json.length > limit) throw new LibraryCapacityError();
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(json));
  return [Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("")];
}

export function checkTarget(ctx: SubjectContext, input: MaterialInput) {
  const { state, subject } = activeSubject(ctx, input.subjectId);
  if (input.topicId !== null) findTopic(subject, input.topicId);
  if (input.kind === "homework" && input.noteIds.length) {
    const filed = new Set(state.memberships.filter(m => m.subjectId === subject.id).map(m => m.noteId));
    if (input.noteIds.some(id => !filed.has(id)))
      throw new Error("note_missing: This note is unavailable in this subject.");
  }
  return state;
}

export function checked(value: unknown, stored = false): MaterialInput {
  const kind = (value as { kind?: unknown } | null)?.kind;
  const link = kind === "link", pdf = kind === "pdf";
  const row = object(value, [
    "kind", "subjectId", "topicId", "title", "note",
    ...(pdf ? (stored ? ["fileId", "key", "size"] : []) : link ? ["url"] : ["dueDate", "noteIds"]),
    ...(stored ? ["id", "createdAt", "updatedAt", "revision"] : []),
    ...(stored && !link && !pdf ? ["doneAt"] : []),
  ]);
  const { subjectId, topicId, title, note, dueDate, noteIds } = row;
  uuid(subjectId);
  if (topicId !== null) uuid(topicId);
  text(title, LIBRARY_LIMITS.materialTitle);
  text(note, LIBRARY_LIMITS.materialNote);
  if (!title.trim() || (stored && title !== title.trim())) invalid();
  const fields = { subjectId, topicId, title: title.trim(), note };
  if (pdf) return { ...fields, kind: "pdf" };
  if (link) {
    text(row.url, LIBRARY_LIMITS.materialUrl);
    const url = row.url.trim();
    if ((stored && url !== row.url) || !/^https?:\/\/[^/?#]+/i.test(url) ||
        /[\s\\\x00-\x1f\x7f]/.test(url) || url.split(/[/?#]/)[2]?.includes("@")) invalid();
    if (!stored) try {
      const parsed = new URL(url);
      if (parsed.username || parsed.password) invalid();
    } catch { invalid(); }
    return { ...fields, kind: "link", url };
  }
  if (row.kind !== "homework" || (dueDate !== null && !isExamDate(dueDate))) invalid();
  array(noteIds, LIBRARY_LIMITS.homeworkNotes);
  const ids = new Set<string>();
  for (const id of noteIds) {
    noteId(id);
    if (ids.has(id)) invalid();
    ids.add(id);
  }
  return { ...fields, kind: "homework", dueDate, noteIds: [...ids] };
}

// Called only after subjects and memberships pass validation.
export function validateMaterials(value: unknown, subjects: Subject[], memberships: NoteSubject[], allowPdf = false) {
  const files = new Set<string>();
  array(value, LIBRARY_LIMITS.materials);
  const active = new Map(subjects.filter(s => s.state === "active")
    .map(s => [s.id, new Set(s.topics.map(t => t.id))]));
  const owners = new Map(memberships.map(m => [m.noteId, m.subjectId]));
  const ids = new Set<string>();
  for (const item of value) {
    const input = checked(item, true);
    const row = item as Record<string, unknown>;
    uuid(row.id);
    integer(row.revision, 1);
    timestamp(row.createdAt);
    timestamp(row.updatedAt);
    const topics = active.get(input.subjectId);
    if (!topics || (input.topicId !== null && !topics.has(input.topicId)) ||
        ids.has(row.id) || Date.parse(row.updatedAt) < Date.parse(row.createdAt)) invalid();
    ids.add(row.id);
    if (input.kind === "pdf") {
      const { fileId, size, key } = row;
      integer(size, 5);
      if (!allowPdf || size > 25 * 1024 * 1024 || typeof fileId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(fileId) ||
          files.has(fileId) || typeof key !== "string" || key.length !== 44 ||
          !/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/.test(key)) invalid();
      files.add(fileId);
      if (files.size > LIBRARY_LIMITS.pdfs) throw new LibraryCapacityError();
    }
    if (input.kind === "homework") {
      if (row.doneAt !== null) timestamp(row.doneAt);
      if (input.noteIds.some(id => owners.get(id) !== input.subjectId)) invalid();
    }
  }
}

export function touch(m: Pick<Material, "revision" | "updatedAt">) {
  m.revision++;
  m.updatedAt = new Date(Math.max(Date.now(), Date.parse(m.updatedAt))).toISOString();
}

export function detachNotes(materials: Material[], ids: Set<string>, keepSubject?: string) {
  for (const m of materials) {
    if (m.kind !== "homework" || m.subjectId === keepSubject) continue;
    const remaining = m.noteIds.filter(id => !ids.has(id));
    if (remaining.length !== m.noteIds.length) {
      m.noteIds = remaining;
      touch(m);
    }
  }
}

export function materialOperations(command: Command): Pick<NotesLibrary,
  "createMaterial" | "updateMaterial" | "deleteMaterial" | "setHomeworkDone"> {
  return {
    async createMaterial(input, expected, op) {
      const fields = checked(input), guard = token(expected);
      if (fields.kind === "pdf") invalid();
      return command("material-create", await digest([fields, guard]), op, guard, ctx => {
        const state = checkTarget(ctx, fields);
        if ("materials" in state && state.materials.length >= LIBRARY_LIMITS.materials)
          throw new LibraryCapacityError();
        const next = "materials" in state ? state : { ...state, version: 5 as const, materials: [] as StoredMaterial[] };
        ctx.library = next;
        const id = crypto.randomUUID(), now = new Date().toISOString();
        const base = { id, createdAt: now, updatedAt: now, revision: 1 };
        next.materials.push(fields.kind === "link" ? { ...base, ...fields }
          : { ...base, ...fields, doneAt: null });
        return { type: "material", materialId: id };
      });
    },
    async updateMaterial(id, input, expected, op) {
      const fields = checked(input);
      return change("material-update", id, fields, expected, op, (m, ctx) => {
        checkTarget(ctx, fields);
        if (fields.kind !== m.kind || fields.subjectId !== m.subjectId)
          throw new Error("material_missing: This material is unavailable.");
        touch(m);
        Object.assign(m, fields);
      });
    },
    async deleteMaterial(id, expected, op) {
      return change("material-delete", id, null, expected, op);
    },
    async setHomeworkDone(id, done, expected, op) {
      if (typeof done !== "boolean") invalid();
      return change("homework-done", id, done, expected, op, m => {
        if (m.kind !== "homework") invalid();
        touch(m);
        m.doneAt = done ? m.doneAt ?? m.updatedAt : null;
      });
    },
  };

  async function change(kind: MaterialAction, id: string, value: unknown, expected: LibraryToken,
    op: string, edit?: (m: Material, ctx: SubjectContext) => void) {
    uuid(id);
    const guard = token(expected);
    const args = [id, value, guard];
    return command(kind, kind === "material-update" ? await digest(args) : args, op, guard, ctx => {
      const state = ctx.library!;
      const rows = "materials" in state ? state.materials : [];
      const m = rows.find(row => row.id === id);
      if (!m) throw new Error("material_missing: This material is unavailable.");
      if (edit) edit(m, ctx);
      else rows.splice(rows.indexOf(m), 1);
      return { type: "material", materialId: id };
    });
  }
}
