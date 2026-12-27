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
