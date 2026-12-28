import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IDBFactory, IDBKeyRange, IDBObjectStore } from "fake-indexeddb";
import {
  checkPdf, putFile, readFile, removeFile, removeOwnerFiles, sweepFiles,
} from "../../src/files/store";

const pdf = new TextEncoder().encode("%PDF-1.7 private demo content");
const day = 86_400_000;
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Row = { owner: string; fileId: string; size: number; iv: Uint8Array;
  ciphertext: ArrayBuffer; createdAt?: number };
function rows(edit?: (row: Row, store: IDBObjectStore) => void) {
  return new Promise<Row[]>((resolve, reject) => {
    const open = indexedDB.open("orbyn-notes-files-v1");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("files", "readwrite");
      db.close();
      const store = tx.objectStore("files");
      const all = store.getAll();
      all.onsuccess = () => all.result.forEach(row => edit?.(row, store));
      tx.oncomplete = () => resolve(all.result);
      tx.onabort = () => reject(tx.error);
    };
  });
}

it("checks the exact byte and header boundaries regardless of MIME type", async () => {
  const max = 25 * 1024 * 1024;
  const limit = new Blob(["%PDF-", new Uint8Array(max - 5)]);
  await checkPdf(limit);
  const large = new Blob([limit, "x"]);
  const slice = vi.spyOn(large, "slice");
  await expect(checkPdf(large)).rejects.toMatchObject({ code: "too_large" });
  expect(slice).not.toHaveBeenCalled();
  await checkPdf(new Blob([" ".repeat(1019), "%PDF-"]));
  for (const content of ["", " ".repeat(1020) + "%PDF-", "fake"])
    await expect(checkPdf(new Blob([content], { type: "application/pdf" })))
      .rejects.toMatchObject({ code: "not_pdf" });
});

it("round trips with fresh keys and IVs, storing only encrypted bytes and metadata", async () => {
  const a = await putFile("one", pdf);
  const b = await putFile("one", pdf);
  expect([...await readFile("one", a)]).toEqual([...pdf]);
  expect(a.key).not.toBe(b.key);
  expect(atob(a.key)).toHaveLength(32);
  const saved = await rows();
  expect(saved).toHaveLength(2);
  expect(saved[0]!.iv).not.toEqual(saved[1]!.iv);
  for (const row of saved) {
    expect(Object.keys(row).sort()).toEqual(["ciphertext","createdAt","fileId","iv","owner","size"]);
    expect(row.iv).toHaveLength(12);
    expect(row.ciphertext.byteLength).toBe(pdf.length + 16);
    expect(new TextDecoder().decode(row.ciphertext)).not.toContain("%PDF-");
  }
});

it.each(["owner", "fileId", "size", "key", "iv", "ciphertext", "shape"])(
  "rejects changed %s even if the reference matches the edited metadata", async field => {
    const ref = await putFile("one", pdf);
    const owner = field === "owner" ? "two" : "one";
    await rows((row, store) => {
      store.delete(row.fileId);
      row.owner = owner;
      if (field === "fileId") ref.fileId = row.fileId = crypto.randomUUID();
      if (field === "size") ref.size = ++row.size;
      if (field === "key") ref.key = btoa("x".repeat(32));
      if (field === "iv") row.iv[0] = row.iv[0]! ^ 1;
      if (field === "ciphertext") {
        const bytes = new Uint8Array(row.ciphertext);
        bytes[0] = bytes[0]! ^ 1;
      }
      if (field === "shape") Object.assign(row, { iv: [...row.iv] });
      store.put(row);
    });
    await expect(readFile(owner, ref)).rejects.toMatchObject({ code: "unreadable" });
  },
);

it("keeps live, recent, undated, future and foreign files and scopes erasure", async () => {
  const now = Date.now();
  const refs = [];
  for (let i = 0; i < 6; i++) refs.push(await putFile(i === 5 ? "two" : "one", pdf));
  const ids = refs.map(r => r.fileId);
  await rows((row, store) => {
    row.createdAt = [now-day-1, now-day, now-day-1, undefined, now+1, now-day-1][ids.indexOf(row.fileId)];
    store.put(row);
  });
  await expect(readFile("one", refs[5]!)).rejects.toMatchObject({ code: "unreadable" });
  await removeFile("one", ids[5]!);
  await sweepFiles("one", new Set([ids[2]!]), now);
  expect((await rows()).map(r => r.fileId).sort()).toEqual(ids.slice(1).sort());
  await expect(readFile("one", refs[0]!)).rejects.toMatchObject({ code: "missing" });
  await removeOwnerFiles("one");
  expect([...await readFile("two", refs[5]!)]).toEqual([...pdf]);
  await removeFile("two", ids[5]!);
  expect(await rows()).toEqual([]);
});

it("rolls back an in-flight insert when cancelled", async () => {
  const controller = new AbortController();
  const add = IDBObjectStore.prototype.add;
  vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(function (this: IDBObjectStore, value) {
    const request = add.call(this, value);
    request.onsuccess = () => controller.abort();
    return request;
  });
  await expect(putFile("one", pdf, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(await rows()).toEqual([]);
});

it("maps quota failures at insert and at transaction abort", async () => {
  const quota = new DOMException("full", "QuotaExceededError");
  const add = IDBObjectStore.prototype.add;
  vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(function (this: IDBObjectStore, value) {
    add.call(this, value);
    const duplicate = add.call(this, value);
    duplicate.onerror = () => Object.defineProperty(duplicate, "error", { value: quota });
    return duplicate;
  });
  await expect(putFile("one", pdf)).rejects.toMatchObject({ code: "storage_full", cause: quota });
  vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(function (this: IDBObjectStore) {
    Object.defineProperty(this.transaction, "error", { get: () => quota });
    this.transaction.abort();
    return {} as IDBRequest<IDBValidKey>;
  });
  await expect(putFile("one", pdf)).rejects.toMatchObject({ code: "storage_full", cause: quota });
  expect(await rows()).toEqual([]);
});

it.each([false, true])("preserves late cancellation when cleanup fails=%s", async fails => {
  if (fails) vi.spyOn(IDBObjectStore.prototype, "index").mockImplementationOnce(() => { throw new Error(); });
  const controller = new AbortController();
  const add = IDBObjectStore.prototype.add;
  vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(function (this: IDBObjectStore, value) {
    this.transaction.addEventListener("complete", () => controller.abort());
    return add.call(this, value);
  });
  await expect(putFile("one", pdf, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(await rows()).toHaveLength(fails ? 1 : 0);
});

it("propagates resource failures during decryption", async () => {
  const ref = await putFile("one", pdf);
  const error = new RangeError("allocation failed");
  vi.spyOn(crypto.subtle, "decrypt").mockRejectedValueOnce(error);
  await expect(readFile("one", ref)).rejects.toBe(error);
});

it.each([new TypeError(), new DOMException("newer", "VersionError")])("propagates %s", async error => {
  vi.spyOn(indexedDB, "open").mockImplementationOnce(() => { throw error; });
  await expect(putFile("one", pdf)).rejects.toBe(error);
});

it("reports unavailable storage", async () => {
  vi.spyOn(indexedDB, "open").mockImplementationOnce(() => { throw new DOMException("denied", "SecurityError"); });
  await expect(putFile("one", pdf)).rejects.toMatchObject({ code: "storage_blocked", cause: { name: "SecurityError" } });
});

it("snapshots the checked input before yielding to the caller", async () => {
  const input = pdf.slice();
  const pending = putFile("one", input);
  input.fill(0);
  expect([...await readFile("one", await pending)]).toEqual([...pdf]);
});

it("returns the reference only after IndexedDB confirms the commit", async () => {
  let committed = false;
  const add = IDBObjectStore.prototype.add;
  vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(function (this: IDBObjectStore, value) {
    this.transaction.addEventListener("complete", () => { committed = true; });
    return add.call(this, value);
  });
  await putFile("one", pdf);
  expect(committed).toBe(true);
});
