// @vitest-environment node
import { IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { establish, lock } from "../../../src/account/session";
import { syncRecordKey, withSync, type SyncRecord } from "../../../src/accountSync/record";
import { contentZone, parseZone, SPACES_ZONE } from "../../../src/accountSync/zones";
import { openNotesStore } from "../../../src/data";
import {
  mutateRecord,
  newWrappingKey,
  readRecord,
  wrappingSecret,
  type DeviceRecord,
} from "../../../src/data/database";
import { openLocalSession } from "../../../src/data/local";
import { DeviceKeys, SyncEngine } from "../../../src/generated/wasm/orbyn_wasm.js";
import { createRig, loadWasm, type RigDevice } from "./rig";

const WORKSPACE = "33333333-3333-4333-8333-333333333333";
const put = (id: string, value: string) => (engine: SyncEngine) => {
  engine.createZoneKey(SPACES_ZONE);
  engine.stage(
    SPACES_ZONE,
    "item",
    id,
    JSON.stringify({ name: { value, stamp: JSON.parse(engine.tick(Date.now())) } }),
  );
};
const get = (id: string) => (engine: SyncEngine) => {
  const raw = engine.record(SPACES_ZONE, id);
  return raw ? (JSON.parse(raw).fields.name.value as string) : null;
};
const stored = ({ session }: RigDevice, scope = "account") =>
  readRecord<SyncRecord>("devices", syncRecordKey(session.accountId, scope));

beforeAll(loadWasm);
afterEach(() => {
  lock();
  vi.unstubAllGlobals();
});

describe("zone names", () => {
  it("round-trip and stay within the server's limit", () => {
    for (const kind of ["w", "s", "c", "j"] as const) {
      const zone = contentZone(kind, WORKSPACE);
      expect(parseZone(zone)).toEqual({ kind, workspaceId: WORKSPACE });
      expect(zone.length).toBeLessThanOrEqual(64);
    }
    expect(parseZone(SPACES_ZONE)).toEqual({ kind: "spaces" });
  });
  it("reject other zones and malformed IDs", () => {
    for (const zone of [
      "list:inbox",
      `notes-sync:${WORKSPACE}`,
      "notes-w:not-an-id",
      `notes-x:${WORKSPACE}`,
      `notes-w:${WORKSPACE}x`,
      "notes-w:",
      "",
    ])
      expect(parseZone(zone)).toBeNull();
    expect(() => contentZone("w", "not-an-id")).toThrow();
  });
});

describe("sync records", () => {
  it("keep written values, apart for each workspace, and never touch the library", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      const store = await openNotesStore(a.session);
      store.close();
      const library = await readRecord("devices", a.session.email);
      await withSync(a.session, "account", put("one", "Work"), "write");
      await withSync(a.session, WORKSPACE, put("one", "Other"), "write");
      expect(await readRecord("devices", a.session.email)).toEqual(library);
    });
    await rig.as(a, async () => {
      expect(await withSync(a.session, "account", get("one"), "read")).toBe("Work");
      expect(await withSync(a.session, WORKSPACE, get("one"), "read")).toBe("Other");
    });
  });

  it("save nothing when only reading", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      await withSync(a.session, "account", put("one", "Work"), "read");
      expect(await stored(a)).toBeUndefined();
      await withSync(a.session, "account", put("one", "Work"), "write");
      const before = await stored(a);
      await withSync(a.session, "account", put("one", "Changed"), "read");
      expect(await stored(a)).toEqual(before);
    });
  });

  it("keep both of two writes started together", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      await Promise.all([
        withSync(a.session, "account", put("one", "Work"), "write"),
        withSync(a.session, "account", put("two", "Home"), "write"),
      ]);
      expect(await withSync(a.session, "account", get("one"), "read")).toBe("Work");
      expect(await withSync(a.session, "account", get("two"), "read")).toBe("Home");
    });
  });

  it("save nothing when the change fails", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      await withSync(a.session, "account", put("one", "Work"), "write");
      const before = await stored(a);
      await expect(
        withSync(
          a.session,
          "account",
          (engine) => {
            put("one", "Half done")(engine);
            throw new Error("stopped");
          },
          "write",
        ),
      ).rejects.toThrow("stopped");
      expect(await stored(a)).toEqual(before);
    });
  });

  it("start again when the snapshot is damaged, leaving the library alone", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      await withSync(a.session, "account", put("one", "Work"), "write");
      const library = await readRecord("devices", a.session.email);
      await mutateRecord<SyncRecord>("devices", syncRecordKey(a.session.accountId, "account"), (r) => {
        const snapshot = r!.snapshot.slice();
        snapshot[40]! ^= 1;
        return { ...r!, snapshot };
      });
      expect(await withSync(a.session, "account", get("one"), "read")).toBeNull();
      await withSync(a.session, "account", put("two", "New"), "write");
      expect(await withSync(a.session, "account", get("two"), "read")).toBe("New");
      expect(await readRecord("devices", a.session.email)).toEqual(library);
    });
  });

  it("start again after this device signed in afresh with new keys", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, () => withSync(a.session, "account", put("one", "Work"), "write"));
    const wrapKey = await newWrappingKey();
    const secret = await wrappingSecret(wrapKey);
    const keys = DeviceKeys.create();
    const session = { ...a.session, deviceId: crypto.randomUUID() };
    await rig.as({ ...a, session }, async () => {
      await mutateRecord<DeviceRecord>("devices", session.email, (r) => ({
        ...r!,
        deviceId: session.deviceId,
        wrapKey,
        sealedKeys: keys.export(secret),
      }));
      expect(await withSync(session, "account", get("one"), "read")).toBeNull();
      await withSync(session, "account", put("two", "New"), "write");
      expect(await stored(a)).toMatchObject({
        deviceId: session.deviceId,
        signingKey: keys.signingKey(),
      });
    });
  });

  it("keep a record that names another owner", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      await withSync(a.session, "account", put("one", "Work"), "write");
      const key = syncRecordKey(a.session.accountId, "account");
      await mutateRecord<SyncRecord>("devices", key, (r) => ({ ...r!, owner: crypto.randomUUID() }));
      const before = await readRecord("devices", key);
      await expect(
        withSync(a.session, "account", put("two", "New"), "write"),
      ).rejects.toMatchObject({ code: "sync_unavailable" });
      expect(await readRecord("devices", key)).toEqual(before);
    });
  });

  it("keep a record the engine refuses for a reason other than damage", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      await withSync(a.session, "account", put("one", "Work"), "write");
      const before = await stored(a);
      const spy = vi.spyOn(SyncEngine, "restore").mockImplementation(() => {
        throw new Error("unsupported: saved by a newer version");
      });
      await expect(
        withSync(a.session, "account", put("two", "New"), "write"),
      ).rejects.toThrow("unsupported");
      spy.mockRestore();
      expect(await stored(a)).toEqual(before);
    });
  });

  it("save nothing when Notes locks just before the save", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      const key = syncRecordKey(a.session.accountId, "account");
      const get = IDBObjectStore.prototype.get;
      const spy = vi
        .spyOn(IDBObjectStore.prototype, "get")
        .mockImplementation(function (this: IDBObjectStore, wanted) {
          if (wanted === key) lock();
          return get.call(this, wanted);
        });
      await expect(
        withSync(a.session, "account", put("one", "Work"), "write"),
      ).rejects.toMatchObject({ code: "locked" });
      spy.mockRestore();
      expect(await stored(a)).toBeUndefined();
    });
  });

  it("reject and save nothing when Notes locks meanwhile", async () => {
    const rig = await createRig(1);
    const [a] = rig.devices as [RigDevice];
    await rig.as(a, async () => {
      const writing = withSync(a.session, "account", put("one", "Work"), "write");
      lock();
      await expect(writing).rejects.toMatchObject({ code: "locked" });
      expect(await stored(a)).toBeUndefined();
    });
  });

  it("belong to one account", async () => {
    const [mine, theirs] = [await createRig(1), await createRig(1)];
    const [a] = mine.devices as [RigDevice];
    const [b] = theirs.devices as [RigDevice];
    await mine.as(a, async () => {
      await withSync(a.session, "account", put("one", "Work"), "write");
      await expect(
        withSync(b.session, "account", get("one"), "read"),
      ).rejects.toMatchObject({ code: "locked" });
      // The same browser, after signing in to the other account.
      const theirHome = await theirs.as(b, () => readRecord<DeviceRecord>("devices", b.session.email));
      vi.stubGlobal("indexedDB", a.storage);
      await mutateRecord("devices", b.session.email, () => theirHome);
      establish(b.session);
      expect(await withSync(b.session, "account", get("one"), "read")).toBeNull();
    });
  });

  it("are refused for a library without an account", async () => {
    const rig = await createRig(1);
    vi.stubGlobal("indexedDB", rig.devices[0]!.storage);
    const local = await openLocalSession();
    await expect(
      withSync(local, "account", get("one"), "read"),
    ).rejects.toMatchObject({ code: "sync_unavailable" });
  });
});
