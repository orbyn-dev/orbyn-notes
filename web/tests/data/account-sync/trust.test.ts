// @vitest-environment node
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { lock } from "../../../src/account/session";
import { withAccountEngine, withSync } from "../../../src/accountSync/record";
import {
  forgetTrustCheck,
  NotTrustedError,
  pinTrusted,
  verifyAccountDevices,
} from "../../../src/accountSync/trust";
import { contentZone } from "../../../src/accountSync/zones";
import { mutateRecord, readRecord, type DeviceRecord } from "../../../src/data/database";
import type { NewKeyEnvelope } from "../../../src/generated/contracts/NewKeyEnvelope";
import { DeviceKeys, SyncEngine } from "../../../src/generated/wasm/orbyn_wasm.js";
import { createRig, loadWasm, type Rig, type RigDevice } from "./rig";

const WORKSPACE = "33333333-3333-4333-8333-333333333333";
const ZONE = contentZone("w", WORKSPACE);
const verify = (rig: Rig, device: RigDevice, list = rig.list) =>
  rig.as(device, () => verifyAccountDevices(device.session, structuredClone(list)));
const generation = (rig: Rig, device: RigDevice) =>
  rig.as(device, async () =>
    (await readRecord<DeviceRecord>("devices", device.session.email))!.generation,
  );
const idsOf = (...devices: RigDevice[]) => devices.map(({ device }) => device.id).sort();

beforeAll(loadWasm);
afterEach(() => {
  lock();
  vi.unstubAllGlobals();
});

describe("account device trust", () => {
  it("accepts compared devices and not one the server only claims", async () => {
    const rig = await createRig(2);
    const [a, b] = rig.devices as [RigDevice, RigDevice];
    const keys = DeviceKeys.create();
    const claimed = {
      ...b.device,
      id: crypto.randomUUID(),
      signing_key: keys.signingKey(),
      agreement_key: keys.agreementKey(),
    };
    rig.list.devices = [...rig.list.devices, claimed];
    const trusted = await verify(rig, a);
    expect(trusted.ids).toEqual(idsOf(a, b));
    expect(trusted.list).toEqual({ devices: trusted.devices, removals: [] });
    expect(trusted.devices.map(({ id }) => id).sort()).toEqual(idsOf(a, b));
  });

  it("refuses a known device whose keys were swapped", async () => {
    const rig = await createRig(3);
    const [a, b, c] = rig.devices as [RigDevice, RigDevice, RigDevice];
    rig.list.devices = rig.list.devices.map((device) =>
      device.id === c.device.id
        ? { ...device, agreement_key: DeviceKeys.create().agreementKey() }
        : device,
    );
    expect((await verify(rig, a)).ids).toEqual(idsOf(a, b));
  });

  it("remembers a removal that the server later hides", async () => {
    const rig = await createRig(3);
    const [a, b, c] = rig.devices as [RigDevice, RigDevice, RigDevice];
    const before = structuredClone(rig.list);
    expect((await verify(rig, a)).ids).toEqual(idsOf(a, b, c));
    await rig.remove(b, c);
    expect((await verify(rig, a)).ids).toEqual(idsOf(a, b));
    expect((await verify(rig, a, before)).ids).toEqual(idsOf(a, b));
  });

  it("remembers a hidden removal even if the app stopped before noting the answer", async () => {
    const rig = await createRig(3);
    const [a, b, c] = rig.devices as [RigDevice, RigDevice, RigDevice];
    const before = structuredClone(rig.list);
    await verify(rig, a);
    await rig.remove(b, c);
    await rig.as(a, async () => {
      // Notes closes right after the library's engine was saved: nothing else may still need saving.
      const put = IDBObjectStore.prototype.put;
      let saved = false;
      const spy = vi
        .spyOn(IDBObjectStore.prototype, "put")
        .mockImplementation(function (this: IDBObjectStore, value, key) {
          if (saved) throw new Error("Notes closed.");
          saved = key === a.session.email;
          return put.call(this, value, key);
        });
      await verifyAccountDevices(a.session, structuredClone(rig.list));
      spy.mockRestore();
      expect(saved).toBe(true);
    });
    expect((await verify(rig, a, before)).ids).toEqual(idsOf(a, b));
  });

  it("does not trust a removed device again when two windows check at once", async () => {
    const rig = await createRig(3);
    const [a, b, c] = rig.devices as [RigDevice, RigDevice, RigDevice];
    const before = structuredClone(rig.list);
    await rig.remove(b, c);
    const after = structuredClone(rig.list);
    // The older check may finish its saves at any point around the newer one.
    for (let pause = 1; pause <= 4; pause++) {
      const storage = new IDBFactory();
      const window = { ...a, storage };
      const home = await rig.as(a, () =>
        readRecord<DeviceRecord>("devices", a.session.email),
      );
      await rig.as(window, async () => {
        await mutateRecord("devices", a.session.email, () => home);
        // Every step unlocks the account's keys first: let the newer check run there.
        const sign = crypto.subtle.sign.bind(crypto.subtle);
        let steps = 0;
        let nested = false;
        const spy = vi
          .spyOn(crypto.subtle, "sign")
          .mockImplementation(async (...args: Parameters<typeof sign>) => {
            if (!nested && ++steps === pause) {
              nested = true;
              await verifyAccountDevices(a.session, after);
              nested = false;
            }
            return sign(...args);
          });
        await verifyAccountDevices(a.session, before);
        spy.mockRestore();
        if (steps < pause) await verifyAccountDevices(a.session, after);
        const replayed = await verifyAccountDevices(a.session, before);
        expect(replayed.ids, `paused at step ${pause}`).toEqual(idsOf(a, b));
      });
    }
  });

  it("does not reuse an answer after the library engine was told to forget it", async () => {
    const rig = await createRig(3);
    const [a, b, c] = rig.devices as [RigDevice, RigDevice, RigDevice];
    const before = structuredClone(rig.list);
    await verify(rig, a);
    await rig.remove(b, c);
    // The older sync test learns of the removal without this function.
    await rig.as(a, () => forgetTrustCheck(a.session));
    await rig.home(a, (engine) => engine.verifyDevices(JSON.stringify(rig.list)));
    expect((await verify(rig, a, before)).ids).toEqual(idsOf(a, b));
  });

  it("saves a removal that only makes sense later", async () => {
    const rig = await createRig(3);
    const [a, b, c] = rig.devices as [RigDevice, RigDevice, RigDevice];
    const old = structuredClone(rig.list);
    // `late` removes C, but A does not know `late` yet.
    const late = (await createRig(1)).devices[0]!;
    const keys = DeviceKeys.create();
    const lateDevice = { ...late.device, signing_key: keys.signingKey(), agreement_key: keys.agreementKey() };
    const engine = SyncEngine.create(keys, a.session.accountId, lateDevice.id);
    const signed = JSON.parse(engine.signRemoval(JSON.stringify(c.device)));
    rig.list.devices = [a.device, b.device, lateDevice];
    rig.list.removals = [
      { device_id: c.device.id, signing_key: c.device.signing_key, agreement_key: c.device.agreement_key, removed_by: lateDevice.id, ...signed },
    ];
    await verify(rig, a);
    await rig.home(a, (e) =>
      e.pinDevice(lateDevice.id, lateDevice.signing_key, lateDevice.agreement_key),
    );
    expect((await verify(rig, a)).ids).toEqual([...idsOf(a, b), lateDevice.id].sort());
    expect((await verify(rig, a, old)).ids).toEqual(idsOf(a, b));
  });

  it("does not rewrite the library for an answer it already checked", async () => {
    const rig = await createRig(2);
    const [a] = rig.devices as [RigDevice];
    const first = await verify(rig, a);
    const saved = await generation(rig, a);
    expect(await verify(rig, a)).toEqual(first);
    expect(await generation(rig, a)).toBe(saved);
  });

  it("checks again while a listed device is not trusted yet", async () => {
    const rig = await createRig(3);
    const [a, b, c] = rig.devices as [RigDevice, RigDevice, RigDevice];
    const keys = DeviceKeys.create();
    const late = {
      ...b.device,
      id: crypto.randomUUID(),
      signing_key: keys.signingKey(),
      agreement_key: keys.agreementKey(),
    };
    rig.list.devices = [...rig.list.devices, late];
    expect((await verify(rig, a)).ids).toEqual(idsOf(a, b, c));
    await rig.home(a, (engine) =>
      engine.pinDevice(late.id, late.signing_key, late.agreement_key),
    );
    expect((await verify(rig, a)).ids).toEqual([...idsOf(a, b, c), late.id].sort());
  });

  it("stops when this device is no longer listed as trusted", async () => {
    const rig = await createRig(2);
    const [a, b] = rig.devices as [RigDevice, RigDevice];
    await verify(rig, b);
    await rig.remove(a, b);
    await expect(verify(rig, b)).rejects.toBeInstanceOf(NotTrustedError);
    await expect(verify(rig, b)).rejects.toBeInstanceOf(NotTrustedError);
  });

  it("stops when others are listed but this device can vouch for none of them", async () => {
    const rig = await createRig(2);
    const [a, b] = rig.devices as [RigDevice, RigDevice];
    const alone = await createRig(1);
    const [fresh] = alone.devices as [RigDevice];
    alone.list.devices = [fresh.device, a.device, b.device];
    await expect(verify(alone, fresh)).rejects.toBeInstanceOf(NotTrustedError);
    alone.list.devices = [fresh.device];
    expect((await verify(alone, fresh)).ids).toEqual(idsOf(fresh));
  });

  it("saves nothing when Notes locks just before the save", async () => {
    const rig = await createRig(2);
    const [a] = rig.devices as [RigDevice];
    const before = await generation(rig, a);
    await rig.as(a, async () => {
      let reads = 0;
      const get = IDBObjectStore.prototype.get;
      const spy = vi
        .spyOn(IDBObjectStore.prototype, "get")
        .mockImplementation(function (this: IDBObjectStore, key) {
          if (++reads === 2) lock();
          return get.call(this, key);
        });
      await expect(
        withAccountEngine(a.session, () => null, () => ({})),
      ).rejects.toMatchObject({ code: "locked" });
      expect(reads).toBe(2);
      spy.mockRestore();
    });
    expect(await generation(rig, a)).toBe(before);
  });

  it("saves nothing when Notes locks meanwhile", async () => {
    const rig = await createRig(2);
    const [a] = rig.devices as [RigDevice];
    const before = await generation(rig, a);
    await rig.as(a, async () => {
      const checking = verifyAccountDevices(a.session, rig.list);
      lock();
      await expect(checking).rejects.toMatchObject({ code: "locked" });
    });
    expect(await generation(rig, a)).toBe(before);
  });
});

describe("a workspace engine", () => {
  it("takes keys from trusted devices, and none from one since removed", async () => {
    const rig = await createRig(3);
    const [a, b, c] = rig.devices as [RigDevice, RigDevice, RigDevice];
    const send = async (from: RigDevice) => {
      const trusted = await verify(rig, from);
      return rig.as(from, () =>
        withSync(
          from.session,
          WORKSPACE,
          (engine) => {
            pinTrusted(engine, from.session, trusted);
            engine.createZoneKey(ZONE);
            const { envelopes } = JSON.parse(
              engine.envelopesFor(ZONE, JSON.stringify(trusted.list)),
            ) as { envelopes: NewKeyEnvelope[] };
            return envelopes
              .filter((e) => e.recipient_device_id === a.device.id)
              .map(({ recipient_device_id: _to, ...e }) => ({
                ...e,
                sender_device_id: from.device.id,
                created_at: "2026-12-25T00:00:00Z",
              }));
          },
          "write",
        ),
      );
    };
    const accept = async (envelopes: unknown[]) => {
      const trusted = await verify(rig, a);
      return rig.as(a, () =>
        withSync(
          a.session,
          WORKSPACE,
          (engine) => {
            pinTrusted(engine, a.session, trusted);
            return JSON.parse(
              engine.acceptEnvelopes(
                JSON.stringify({ envelopes }),
                JSON.stringify(trusted.list),
              ),
            ) as { zones: string[]; refused: { reason: string }[] };
          },
          "write",
        ),
      );
    };
    const [fromB, fromC] = [await send(b), await send(c)];
    expect(await accept(fromB)).toMatchObject({ zones: [ZONE], refused: [] });
    await rig.remove(b, c);
    const late = await accept(fromC);
    expect(late.zones).toEqual([]);
    expect(late.refused.map(({ reason }) => reason)).toEqual(["untrusted_sender"]);
  });
});
