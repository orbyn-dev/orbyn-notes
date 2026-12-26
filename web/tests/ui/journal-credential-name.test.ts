import { expect, it } from "vitest";
import { journalCredentialName } from "../../src/ui/journalCredentialName";

const first = "0190c1a0-0000-7000-8000-00000000a1b2";
const second = "0190c1a0-0000-7000-8000-00000000c3d4";
const items = [
  { id: first, name: "Personal" },
  { id: second, name: "Work" },
];

it("gives each workspace its own login name", () => {
  expect(journalCredentialName(first, items)).toBe("Journal · Personal (a1b2)");
  expect(journalCredentialName(second, items)).toBe("Journal · Work (c3d4)");
});
it("still tells workspaces apart when their names are unavailable", () => {
  expect(journalCredentialName(first, undefined)).toBe("Journal (a1b2)");
  expect(journalCredentialName(second, [])).toBe("Journal (c3d4)");
});
