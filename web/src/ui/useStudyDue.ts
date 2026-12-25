import { useEffect, useState } from "react";
import type { CollectionsStore } from "../collections/contracts";
import { reviewQueue } from "../study/model";

export function useStudyDue(store: CollectionsStore | null | undefined): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    setCount(null);
    if (!store) return;
    let active = true;
    let generation = 0;
    const refresh = () => {
      const current = ++generation;
      void Promise.resolve().then(() => store.read()).then(state => {
        if (active && current === generation) setCount(reviewQueue(state.study, new Date()).length);
      }).catch(() => { if (active && current === generation) setCount(null); });
    };
    let unsubscribe: (() => void) | undefined;
    try { unsubscribe = store.subscribe(refresh); }
    catch { setCount(null); return; }
    window.addEventListener("focus", refresh);
    const timer = window.setTimeout(refresh, 0);
    return () => { active = false; window.clearTimeout(timer); unsubscribe?.(); window.removeEventListener("focus", refresh); };
  }, [store]);
  return count;
}
