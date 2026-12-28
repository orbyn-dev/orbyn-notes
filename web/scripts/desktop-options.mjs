import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";

export function cargoPath(cargo, home, env, exists = existsSync) {
  const windows = cargo === "cargo.exe";
  const path = windows ? win32 : posix;
  const root = (!windows && env.CARGO_HOME) || path.join(home, ".cargo");
  const bin = path.join(root, "bin");
  if (exists(path.join(bin, cargo))) return [bin, env.PATH].filter(Boolean).join(path.delimiter);
  if (windows) throw new Error("Install Rust with rustup before building.");
  // Tauri can also use Cargo installed by the runner or Homebrew on PATH.
  return env.PATH ?? "";
}

export function desktopBuild(platform, args) {
  if (platform !== "win32" && platform !== "darwin") {
    throw new Error("Desktop builds require Windows or macOS.");
  }
  if (args.some((arg) => arg !== "--release")) throw new Error("Supported option: --release");
  const flags = args.includes("--release") ? [] : ["--debug"];
  // The configured NSIS bundle is Windows-only. MCP starts the binary directly.
  if (platform === "darwin") flags.push("--no-bundle");
  return { cargo: platform === "win32" ? "cargo.exe" : "cargo", flags };
}
