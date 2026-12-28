// With Web Locks, opening a library starts a background PDF cleanup that can use up
// another test's one-time storage mock. Tests of the cleanup stub their own locks.
if (globalThis.navigator?.locks)
  Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
