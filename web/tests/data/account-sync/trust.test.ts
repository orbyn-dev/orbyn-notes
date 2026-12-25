// @vitest-environment node
import { IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { lock } from "../../../src/account/session";
import { withSync } from "../../../src/accountSync/record";
import {
  NotTrustedError,
  pinTrusted,
  verifyAccountDevices,
} from "../../../src/accountSync/trust";
import { contentZone } from "../../../src/accountSync/zones";
import { readRecord, type DeviceRecord } from "../../../src/data/database";
import type { NewKeyEnvelope } from "../../../src/generated/contracts/NewKeyEnvelope";
import { DeviceKeys } from "../../../src/generated/wasm/orbyn_wasm.js";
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
      // Notes closes right after the library's engine was saved.
      const put = IDBObjectStore.prototype.put;
      let saved = false;
      const spy = vi
        .spyOn(IDBObjectStore.prototype, "put")
        .mockImplementation(function (this: IDBObjectStore, value, key) {
          if (saved) throw new Error("Notes closed.");
          saved = key === a.session.email;
          return put.call(this, value, key);
        });
      await expect(
        verifyAccountDevices(a.session, structuredClone(rig.list)),
      ).rejects.toThrow("Notes closed.");
      spy.mockRestore();
      expect(saved).toBe(true);
    });
    expect((await verify(rig, a, before)).ids).toEqual(idsOf(a, b));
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
