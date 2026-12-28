const limit = 25 * 1024 * 1024;
const day = 86_400_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Code = "too_large" | "not_pdf" | "storage_full" | "missing" | "unreadable" | "storage_blocked";
export class FileStoreError extends Error {
  constructor(readonly code: Code, cause?: unknown) {
    super(code, { cause });
    this.name = "FileStoreError";
  }
}

// Keep this reference only inside the sealed library.
export type FileReference = { fileId: string; key: string; size: number };
type Row = {
  owner: string;
  fileId: string;
  size: number;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
  createdAt: number;
};

function checkSize(size: number) {
  if (size > limit) throw new FileStoreError("too_large");
  if (!size) throw new FileStoreError("not_pdf");
}

function checkHeader(bytes: Uint8Array) {
  const header = [37, 80, 68, 70, 45]; // %PDF-
  for (let i = 0; i <= Math.min(1024, bytes.length) - header.length; i++)
    if (header.every((byte, j) => bytes[i + j] === byte)) return;
  throw new FileStoreError("not_pdf");
}

export async function checkPdf(blob: Blob) {
  checkSize(blob.size);
  const prefix = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
  try { checkHeader(prefix); }
  finally { prefix.fill(0); }
}

function quota(error: unknown) {
  return (error as DOMException | null)?.name === "QuotaExceededError";
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("orbyn-notes-files-v1", 1);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new FileStoreError("storage_blocked"));
    };
    request.onupgradeneeded = () => {
      if (blocked) return request.transaction?.abort();
      const store = request.result.createObjectStore("files", { keyPath: "fileId" });
      store.createIndex("owner", "owner");
      store.createIndex("ownedFile", ["owner", "fileId"]);
      store.createIndex("age", ["owner", "createdAt"]);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
  });
}

async function run(
  mode: IDBTransactionMode, start: (store: IDBObjectStore) => void, signal?: AbortSignal,
  options?: IDBTransactionOptions,
) {
  let db: IDBDatabase | undefined;
  let cancel: (() => void) | undefined;
  try {
    signal?.throwIfAborted();
    db = await open();
    signal?.throwIfAborted();
    const tx = db.transaction("files", mode, options);
    await new Promise<void>((resolve, reject) => {
      let failure: unknown;
      cancel = () => {
        try { tx.abort(); } catch { /* Commit already started. Wait for completion. */ }
      };
      signal?.addEventListener("abort", cancel, { once: true });
      tx.onerror = event => { failure ??= (event.target as IDBRequest).error; };
      tx.onabort = () => reject(failure ?? tx.error);
      tx.oncomplete = () => resolve();
      try { start(tx.objectStore("files")); }
      catch (error) { failure = error; cancel(); }
    });
  } catch (error) {
    signal?.throwIfAborted();
    if (quota(error)) throw new FileStoreError("storage_full", error);
    if (["SecurityError", "NotAllowedError", "UnknownError", "AbortError"].includes((error as DOMException)?.name))
      throw new FileStoreError("storage_blocked", error);
    throw error;
  } finally {
    if (cancel) signal?.removeEventListener("abort", cancel);
    db?.close();
  }
}

function algorithm({ owner, fileId, size, iv }: Omit<Row, "ciphertext" | "createdAt">) {
  const additionalData = new TextEncoder().encode(JSON.stringify(["orbyn-notes-files-v1", owner, fileId, size]));
  return { name: "AES-GCM", iv, additionalData };
}

export async function putFile(owner: string, bytes: Uint8Array, signal?: AbortSignal): Promise<FileReference> {
  signal?.throwIfAborted();
  checkSize(bytes.length);
  if (!owner || typeof owner !== "string") throw new FileStoreError("unreadable");
  const fileId = crypto.randomUUID();
  const size = bytes.length;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const raw = crypto.getRandomValues(new Uint8Array(32));
  try {
    const meta = { owner, fileId, size, iv };
    // The caller can wipe its input as soon as putFile returns a promise.
    const snapshot = new Uint8Array(bytes);
    let ciphertext: ArrayBuffer;
    try {
      checkHeader(snapshot);
      const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
      signal?.throwIfAborted();
      ciphertext = await crypto.subtle.encrypt(algorithm(meta), key, snapshot);
    } finally { snapshot.fill(0); }
    await run("readwrite", store => store.add({ ...meta, ciphertext, createdAt: Date.now() }), signal, { durability: "strict" });
    if (signal?.aborted) {
      await removeFile(owner, fileId).catch(() => {}); // Sweep retries orphan cleanup.
      signal.throwIfAborted();
    }
    return { fileId, size, key: btoa(String.fromCharCode(...raw)) };
  } finally { raw.fill(0); }
}

export async function readFile(owner: string, reference: FileReference, signal?: AbortSignal) {
  const { fileId, size, key } = reference;
  if (typeof fileId !== "string" || !uuid.test(fileId) || typeof key !== "string" ||
      key.length !== 44 || !Number.isSafeInteger(size) || size < 5 || size > limit)
    throw new FileStoreError("unreadable");
  let request!: IDBRequest<Row | undefined>;
  await run("readonly", store => { request = store.get(fileId); }, signal);
  signal?.throwIfAborted();
  const row = request.result;
  if (row === undefined) throw new FileStoreError("missing");
  let raw: Uint8Array<ArrayBuffer> | undefined;
  try {
    if (!row || typeof owner !== "string" || !owner || row.owner !== owner ||
        row.fileId !== fileId || row.size !== size || Object.keys(row).length !== 6 ||
        !Number.isSafeInteger(row.createdAt) || row.createdAt < 0 ||
        Object.prototype.toString.call(row.iv) !== "[object Uint8Array]" || row.iv.length !== 12 ||
        Object.prototype.toString.call(row.ciphertext) !== "[object ArrayBuffer]" || row.ciphertext.byteLength !== size + 16)
      throw new FileStoreError("unreadable");
    const binary = atob(key);
    if (binary.length !== 32 || btoa(binary) !== key) throw new FileStoreError("unreadable");
    raw = Uint8Array.from(binary, c => c.charCodeAt(0));
    const secret = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    const bytes = new Uint8Array(await crypto.subtle.decrypt(algorithm(row), secret, row.ciphertext).catch(error => {
      if (error?.name === "OperationError") throw new FileStoreError("unreadable", error);
      throw error;
    }));
    if (signal?.aborted) {
      bytes.fill(0);
      signal.throwIfAborted();
    }
    return bytes;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof FileStoreError && error.code !== "unreadable") throw new FileStoreError("unreadable", error);
    throw error;
  } finally { raw?.fill(0); }
}

function erase(owner: string, index: string, range: IDBValidKey | IDBKeyRange, keep?: ReadonlySet<string>) {
  return run("readwrite", store => {
    const scan = store.index(index).openKeyCursor(range);
    scan.onsuccess = () => {
      const cursor = scan.result;
      if (!cursor) return;
      const { key, primaryKey } = cursor;
      const [workspace, value] = Array.isArray(key) ? key : [key];
      if (workspace === owner && typeof primaryKey === "string" && uuid.test(primaryKey) &&
          (index !== "age" || Number.isSafeInteger(value)) && !keep?.has(primaryKey))
        store.delete(primaryKey);
      cursor.continue();
    };
  });
}

export function removeFile(owner: string, fileId: string) {
  return erase(owner, "ownedFile", [owner, fileId]);
}

export function removeOwnerFiles(owner: string) {
  return erase(owner, "owner", owner);
}

export async function sweepFiles(owner: string, keepIds: ReadonlySet<string>, now = Date.now()) {
  if (!Number.isSafeInteger(now) || now <= day) return;
  // Missing dates are unindexed. Only positive, strictly old timestamps qualify.
  await erase(owner, "age", IDBKeyRange.bound([owner, 0], [owner, now - day], true, true), keepIds);
}

// Capture before erase so a later epoch's files are never deleted without Web Locks.
export async function ownerFileIds(owner: string) {
  let keys!: IDBRequest<IDBValidKey[]>;
  await run("readonly", store => { keys = store.index("owner").getAllKeys(owner); });
  return keys.result.filter((id): id is string => typeof id === "string" && uuid.test(id));
}
