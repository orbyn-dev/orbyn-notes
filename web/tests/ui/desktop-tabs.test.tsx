import { useLayoutEffect } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { DesktopShell, useDesktop } from "../../src/desktop/DesktopShell";
import { connectWindow, isDesktop } from "../../src/desktop/window";
vi.mock("../../src/desktop/window", () => ({ isDesktop: vi.fn(), connectWindow: vi.fn() }));
beforeEach(() => {
  vi.mocked(isDesktop).mockReturnValue(true);
  vi.mocked(connectWindow).mockResolvedValue({ minimize: vi.fn(async () => {}), toggleMaximize: vi.fn(async () => {}), isMaximized: async () => false, close: vi.fn(async () => {}), startDragging: vi.fn(async () => {}), showSystemMenu: vi.fn(async () => {}), finishClose: vi.fn(async () => {}), dispose: vi.fn() });
});
it("exposes named areas, the selected page and the full due count", async () => {
  const openArea = vi.fn();
  function Content() {
    const desktop = useDesktop();
    useLayoutEffect(() => { desktop?.setChrome({ title: "Journal", area: "journal", studyDue: 120, openArea, profile: { kind: "local", label: "Local workspace", initial: "L", status: "Local", theme: "system", setTheme: vi.fn(), signOut: vi.fn() }, canBack: false, canForward: false, back: vi.fn(), forward: vi.fn(), openSettings: vi.fn(), newNote: vi.fn() }); return () => desktop?.setChrome(null); }, [desktop?.setChrome]);
    return <main>Ready</main>;
  }
  render(<DesktopShell><Content /></DesktopShell>); await screen.findByText("Ready");
  expect(screen.getByRole("navigation", { name: "Notes areas" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Journal" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("button", { name: "Study, 120 cards due" })).toHaveTextContent("99+");
  fireEvent.click(screen.getByRole("button", { name: "Clips" })); expect(openArea).toHaveBeenCalledWith("clips");
});
