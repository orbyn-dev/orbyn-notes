import { createLayout, type LayoutInput } from "./layout";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<LayoutInput>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};
scope.onmessage = ({ data }) => {
  const layout = createLayout(data);
  const run = () => {
    const until = performance.now() + 12;
    let done = false;
    do done = layout.step(1);
    while (!done && performance.now() < until);
    const positions = layout.positions();
    scope.postMessage({ positions, done }, [positions.buffer]);
    if (!done) setTimeout(run);
  };
  run();
};
