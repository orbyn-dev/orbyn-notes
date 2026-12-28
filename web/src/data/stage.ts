import type { SyncEngine } from "./engine";

export const CLOCK_BEHIND =
  "The clock on this device is behind the last save. Nothing was changed. Check the date and time on this device.";

export class ClockBehindError extends Error {
  readonly code = "clock_behind";
  constructor() {
    super(CLOCK_BEHIND);
    this.name = "ClockBehindError";
  }
}

type Stamp = { millis: number; counter: number };

// The engine can silently retain a newer field. Reject the whole snapshot
// before it can commit a mix of old and new zones.
export function stageChecked(
  engine: SyncEngine,
  zone: string,
  type: string,
  id: string,
  fields: Record<string, { value: unknown; stamp: Stamp }>,
  encoded = JSON.stringify(fields),
): void {
  engine.stage(zone, type, id, encoded);
  const raw = engine.record(zone, id);
  const stored = raw && JSON.parse(raw).fields;
  for (const [name, { stamp }] of Object.entries(fields)) {
    const actual = stored?.[name]?.stamp;
    if (!actual || actual.millis !== stamp.millis || actual.counter !== stamp.counter)
      throw new ClockBehindError();
  }
}
