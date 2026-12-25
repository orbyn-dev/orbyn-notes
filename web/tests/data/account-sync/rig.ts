import { readFile } from "node:fs/promises";
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import { establish, lock } from "../../../src/account/session";
import {
  mutateRecord,
  newWrappingKey,
  wrappingSecret,
  type DeviceRecord,
} from "../../../src/data/database";
import type { AccountSession } from "../../../src/domain/contracts";
import type { Device } from "../../../src/generated/contracts/Device";
import type { DeviceList } from "../../../src/generated/contracts/DeviceList";
import {
  DeviceKeys,
  initSync,
  SyncEngine,
} from "../../../src/generated/wasm/orbyn_wasm.js";

export async function loadWasm(): Promise<void> {
  initSync({
    module: await readFile(
      new URL(
        "../../../src/generated/wasm/orbyn_wasm_bg.wasm",
        import.meta.url,
      ),
    ),
  });
}

export type RigDevice = {
  session: AccountSession;
  device: Device;
  storage: IDBFactory;
};
export type Rig = {
  devices: RigDevice[];
  /** What the server answers to `GET /v1/devices`; tests may change it. */
  list: DeviceList;
  /** Runs as one device: its own storage and its own signed-in session. */
  as<T>(device: RigDevice, run: () => Promise<T>): Promise<T>;
  /** Changes a device's own library engine, the only one that knows approvals. */
  home<T>(device: RigDevice, run: (engine: SyncEngine) => T): Promise<T>;
  /** `by` signs the removal and the server applies it. */
  remove(by: RigDevice, device: RigDevice): Promise<void>;
};

/** Devices of one account that compared codes with each other. */
export async function createRig(count: number): Promise<Rig> {
  const accountId = crypto.randomUUID();
  const devices: RigDevice[] = [];
  const secrets = new Map<RigDevice, Uint8Array>();
  const as: Rig["as"] = async (device, run) => {
    vi.stubGlobal("indexedDB", device.storage);
    establish(device.session);
    try {
      return await run();
    } finally {
      lock();
    }
  };
  const home: Rig["home"] = (device, run) =>
    as(device, async () => {
      let result!: ReturnType<typeof run>;
      const secret = secrets.get(device)!;
      await mutateRecord<DeviceRecord>("devices", device.session.email, (r) => {
        const keys = DeviceKeys.import(r!.sealedKeys, secret);
        const engine = r!.snapshot
          ? SyncEngine.restore(keys, r!.snapshot, secret, Date.now())
          : SyncEngine.create(keys, r!.accountId, r!.deviceId);
        result = run(engine);
        const snapshot = engine.snapshot(secret);
        engine.free();
        keys.free();
        return { ...r!, snapshot, generation: r!.generation + 1 };
      });
      return result;
    });
  for (let index = 0; index < count; index++) {
    const wrapKey = await newWrappingKey();
    const secret = await wrappingSecret(wrapKey);
    const keys = DeviceKeys.create();
    const session: AccountSession = {
      accountId,
      deviceId: crypto.randomUUID(),
      email: "person@example.test",
      deviceState: "trusted",
    };
    const device: RigDevice = {
      session,
      storage: new IDBFactory(),
      device: {
        id: session.deviceId,
        name: `Device ${index}`,
        platform: "web",
        state: "trusted",
        signing_key: keys.signingKey(),
        agreement_key: keys.agreementKey(),
        created_at: "2026-12-25T00:00:00Z",
        approved_by: null,
        approval_signature: null,
        current: false,
      },
    };
    secrets.set(device, secret);
    await as(device, () =>
      mutateRecord<DeviceRecord>("devices", session.email, () => ({
        email: session.email,
        accountId,
        deviceId: session.deviceId,
        wrapKey,
        sealedKeys: keys.export(secret),
        generation: 0,
        verifiedTrust: true,
      })),
    );
    keys.free();
    devices.push(device);
  }
  for (const device of devices)
    await home(device, (engine) => {
      for (const { device: other } of devices)
        if (other.id !== device.device.id)
          engine.pinDevice(other.id, other.signing_key, other.agreement_key);
    });
  const list: DeviceList = {
    devices: devices.map(({ device }) => device),
    removals: [],
  };
  return {
    devices,
    list,
    as,
    home,
    remove: async (by, { device }) => {
      const signed = JSON.parse(
        await home(by, (engine) => engine.signRemoval(JSON.stringify(device))),
      ) as { sequence: number; signature: string };
      list.devices = list.devices.filter(({ id }) => id !== device.id);
      list.removals = [
        ...list.removals,
        {
          device_id: device.id,
          signing_key: device.signing_key,
          agreement_key: device.agreement_key,
          removed_by: by.device.id,
          ...signed,
        },
      ];
    },
  };
}
