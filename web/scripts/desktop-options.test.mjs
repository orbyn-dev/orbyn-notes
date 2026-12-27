import assert from "node:assert/strict";
import test from "node:test";
import { cargoPath, desktopBuild } from "./desktop-options.mjs";

test("macOS uses rustup cargo and skips the Windows installer", () => {
  assert.deepEqual(desktopBuild("darwin", []), { cargo: "cargo", flags: ["--debug", "--no-bundle"] });
  assert.deepEqual(desktopBuild("darwin", ["--release"]), { cargo: "cargo", flags: ["--no-bundle"] });
});

test("Windows still bundles and unsupported inputs fail closed", () => {
  assert.deepEqual(desktopBuild("win32", []), { cargo: "cargo.exe", flags: ["--debug"] });
  assert.deepEqual(desktopBuild("win32", ["--release"]), { cargo: "cargo.exe", flags: [] });
  assert.throws(() => desktopBuild("linux", []), /Windows or macOS/);
  assert.throws(() => desktopBuild("darwin", ["--config"]), /Supported option/);
});

test("macOS respects CARGO_HOME and preserves PATH when Cargo is installed elsewhere", () => {
  const env = { CARGO_HOME: "/custom", PATH: "/opt/homebrew/bin:/usr/bin" };
  const installed = (file) => file === "/custom/bin/cargo";
  assert.equal(cargoPath("cargo", "/home", env, installed), "/custom/bin:" + env.PATH);
  assert.equal(cargoPath("cargo", "/home", env, () => false), env.PATH);
  assert.throws(() => cargoPath("cargo.exe", "C:/home", env, () => false), /rustup/);
});
