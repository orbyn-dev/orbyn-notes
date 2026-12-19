import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { CollectionsStore } from "../../src/collections/contracts";
import { useStudyDue } from "../../src/ui/useStudyDue";
vi.mock("../../src/study/model", () => ({ reviewQueue: (study: { count: number }) => Array.from({ length: study.count }) }));
it("reads after subscribing, refreshes on focus and unsubscribes", async () => {
  let count = 1; const unsubscribe = vi.fn();
  const read = vi.fn(async () => ({ study: { count } }));
  const subscribe = vi.fn(() => unsubscribe);
  const store = { read, subscribe } as unknown as CollectionsStore;
  const { result, unmount } = renderHook(() => useStudyDue(store));
  expect(subscribe).toHaveBeenCalledOnce(); expect(read).not.toHaveBeenCalled();
  await waitFor(() => expect(result.current).toBe(1));
  count = 3; act(() => window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(result.current).toBe(3)); unmount(); expect(unsubscribe).toHaveBeenCalledOnce();
});
it("handles subscription failure without throwing", () => {
  const store = { subscribe: () => { throw Error("unavailable"); }, read: vi.fn() } as unknown as CollectionsStore;
  const { result } = renderHook(() => useStudyDue(store)); expect(result.current).toBeNull();
});
