import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createAccountService, subscribeLock } from "./account";
import type { AccountServiceHandle } from "./account";
import type { AccountService, AccountSession } from "./domain/contracts";
import { AccountError } from "./domain/contracts";
import type { NotesLibraryStore } from "./library/contracts";
import { AccountView, PendingDevice } from "./ui/AccountView";
import { usePreferences } from "./ui/primitives";
import { DesktopShell } from "./desktop/DesktopShell";
import { isDesktop } from "./desktop/window";
import { storageCopy } from "./ui/storageCopy";
import { checkClose, protectOperations } from "./desktop/closeGuard";
import { useIncomingNoteLink } from "./links/useIncomingNoteLink";
import { IncomingNoteLink } from "./ui/noteLinks/IncomingNoteLink";
import { localModeSelected, openLocalSession, selectLocalMode } from "./data/local";
import { lock, lockVersion } from "./account/session";
import type { WorkspaceEntry } from "./workspaces/catalog";
import { SwitchBlocked, type WorkspaceControls } from "./workspaces/controls";
import { lastWorkspace, rememberWorkspace } from "./workspaces/lastUsed";
import { EcosystemProvider } from "./sync/Provider";
import { isQuickWindow, requireQuickClosed, setCaptureScope } from "./desktop/capture";
const QuickNoteWindow = lazy(() => import("./ui/QuickNoteWindow").then(module => ({ default: module.QuickNoteWindow })));
const QuickNoteLocked = lazy(() => import("./ui/QuickNoteWindow").then(module => ({ default: module.QuickNoteLocked })));
const Workspace = lazy(() =>
  import("./ui/Workspace").then((module) => ({ default: module.Workspace })),
);
const SampleWorkspace = lazy(() => import("./demo/SampleWorkspace"));
type StoreHandles = {
  workspace: NotesLibraryStore;
  sync: NotesLibraryStore;
  /** The open workspace. The first one is the signed-in or local session itself. */
  library: AccountSession;
};
function storeHandlesFor(store: NotesLibraryStore, library: AccountSession): StoreHandles {
  return {
    library,
    sync: store,
    workspace: isDesktop()
      ? protectOperations(store, ["create", "update", "trash", "restore", "erase"])
      : store,
  };
}
async function openLibrary(owner: AccountSession, id: string): Promise<StoreHandles> {
  const { openNotesStore } = await import("./data");
  const library = id === owner.accountId
    ? owner
    : await (await import("./workspaces/catalog")).openWorkspace(owner, id);
  return storeHandlesFor(await openNotesStore(library), library);
}
/** Reopens the last workspace. Quick note never falls back: it would save elsewhere. */
async function openStartingLibrary(owner: AccountSession, quick: boolean): Promise<StoreHandles> {
  const last = isDesktop() ? lastWorkspace(owner.accountId) : null;
  if (last && last !== owner.accountId) {
    try {
      return await openLibrary(owner, last);
    } catch (error) {
      if (quick) throw error;
      const first = await openLibrary(owner, owner.accountId);
      // Quick note would still open the other workspace, so do not split the two windows.
      if (!rememberWorkspace(owner.accountId, owner.accountId)) {
        first.sync.close();
        throw error;
      }
      return first;
    }
  }
  return openLibrary(owner, owner.accountId);
}
export function App() {
  const [sample, setSample] = useState(false);
  if (isQuickWindow()) return <Suspense fallback={<Loading />}><AppContent quick /></Suspense>;
  return (
    <DesktopShell>
      {sample ? (
        <Suspense fallback={<Loading />}><SampleWorkspace onExit={() => setSample(false)} /></Suspense>
      ) : <AppContent onUseWithoutAccount={() => setSample(true)} />}
    </DesktopShell>
  );
}
function AppContent({ quick = false, onUseWithoutAccount }: { quick?: boolean; onUseWithoutAccount?: () => void }) {
  usePreferences();
  const [service, setService] = useState<AccountServiceHandle | null>(null);
  const [session, setSession] = useState<AccountSession | null>(null);
  const [storeHandles, setStoreHandles] = useState<StoreHandles | null>(null);
  const openStore = useRef<NotesLibraryStore | null>(null);
  const switching = useRef(false);
  const mcpStarted = useRef(false);
  const [workspaces, setWorkspaces] = useState<readonly WorkspaceEntry[] | null | undefined>(() => isDesktop() ? null : undefined);
  const store = storeHandles?.workspace ?? null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [local, setLocal] = useState(localModeSelected);
  const incoming = useIncomingNoteLink(quick ? null : store, isDesktop() && !quick);
  const activeSession = useRef(session);
  activeSession.current = session;
  useEffect(
    () =>
      subscribeLock(() => {
        // Initial account establishment also announces a lock. Preserve an
        // initial URL intent until the first session; revoke an active one.
        if (activeSession.current) incoming.revoke();
        setSession(null);
        setStoreHandles(null);
        setWorkspaces(null);
        setError("");
      }),
    [incoming.revoke],
  );
  useEffect(() => {
    let active = true;
    let created: AccountServiceHandle | null = null;
    setLoading(true);
    setError("");
    try {
      created = local ? null : createAccountService();
      const account = created && isDesktop()
        ? protectOperations(created, Object.keys(created).filter(key => key !== "syncRequest"))
        : created;
      setService(account);
      const reconnect = import.meta.env.VITE_ECOSYSTEM_SYNC === "1" && new URLSearchParams(location.search).get("connect") === "1";
      void (local ? openLocalSession(() => active) : reconnect ? Promise.resolve(null) : account!.current())
        .then((s) => {
          if (active) {
            setSession(s);
          }
        })
        .catch((failure) => {
          if (!active) return;
          if (
            !local &&
            failure instanceof AccountError &&
            failure.code === "local_access_invalid"
          ) {
            setSession(null);
            return;
          }
          setError(
            "The account or encryption service isn’t available. Your saved notes were not changed.",
          );
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } catch {
      setError(
        "The account or encryption service isn’t available. Your saved notes were not changed.",
      );
      setLoading(false);
    }
    return () => {
      active = false;
      created?.close();
    };
  }, [attempt, local]);
  useEffect(() => {
    if (!session || session.deviceState === "pending") return;
    let active = true;
    setLoading(true);
    void openStartingLibrary(session, quick)
      .then((handles) => {
        if (!active) {
          handles.sync.close();
          return;
        }
        openStore.current = handles.sync;
        setStoreHandles(handles);
        if (isDesktop() && !quick && local && !mcpStarted.current) {
          mcpStarted.current = true;
          void import("./desktop/mcp").then(({ serveDesktopNotes }) =>
            serveDesktopNotes(handles.workspace, () => active && openStore.current === handles.sync),
          ).catch(() => { /* A disconnected MCP client cannot block startup. */ });
        }
        if (isDesktop() && !quick)
          void import("./workspaces/catalog")
            .then((module) => module.listWorkspaces(session))
            .then((entries) => { if (active) setWorkspaces(entries); })
            .catch(() => { if (active) setWorkspaces(undefined); /* Notes stay usable without the list. */ });
      })
      .catch(() => {
        if (active)
          setError(
            storageCopy(isDesktop()).openingError,
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      openStore.current?.close();
      openStore.current = null;
      setStoreHandles(null);
      setWorkspaces(null);
    };
  }, [session, attempt]);
  const library = storeHandles?.library ?? null;
  useEffect(() => {
    if (!isDesktop()) return;
    void setCaptureScope(library?.accountId ?? null, library?.deviceId ?? null).catch(() => {});
    return () => { void setCaptureScope(null, null).catch(() => {}); };
  }, [library?.accountId, library?.deviceId]);
  async function switchWorkspace(owner: AccountSession, id: string) {
    if (id === library?.accountId) return;
    const requireFinished = () => {
      const state = checkClose();
      if (state !== "allowed")
        throw new SwitchBlocked(state === "working"
          ? "Notes is still working. Wait for it to finish before leaving."
          : "Finish or discard your unsaved changes before leaving.");
    };
    if (switching.current) throw new Error("Notes is already changing workspace.");
    requireFinished();
    switching.current = true;
    const version = lockVersion();
    let releaseOwner = async () => {};
    try {
      releaseOwner = await requireQuickClosed().catch((error) => {
        throw String(error).includes("Close Quick note")
          ? new SwitchBlocked("Close Quick note before changing workspace.")
          : error;
      });
      const next = await openLibrary(owner, id);
      try {
        if (lockVersion() !== version || activeSession.current !== owner)
          throw new Error("Notes was locked. Open it again before changing workspace.");
        requireFinished();
        // Quick note reads this ID, so an unsaved choice could split the two windows.
        if (!rememberWorkspace(owner.accountId, id))
          throw new Error("The workspace couldn’t be changed. Try again.");
      } catch (error) {
        next.sync.close();
        throw error;
      }
      const previous = openStore.current;
      incoming.revoke();
      openStore.current = next.sync;
      setStoreHandles(next);
      previous?.close();
    } finally {
      switching.current = false;
      await releaseOwner().catch(() => setActionError("Quick note is paused because workspace coordination failed. Reopen Notes before trying it again."));
    }
  }
  function workspaceControls(owner: AccountSession, current: AccountSession): WorkspaceControls | null | undefined {
    if (!workspaces) return workspaces;
    // The change is already saved here, so a failed read must not report it as failed.
    const refresh = async (saved: (entries: readonly WorkspaceEntry[]) => readonly WorkspaceEntry[]) => {
      const { listWorkspaces } = await import("./workspaces/catalog");
      const entries = await listWorkspaces(owner).catch(() => null);
      if (activeSession.current === owner) setWorkspaces((shown) => entries ?? (shown && saved(shown)));
    };
    return {
      currentId: current.accountId,
      items: workspaces,
      switchTo: (id) => switchWorkspace(owner, id),
      async create(name) {
        const { createWorkspace } = await import("./workspaces/catalog");
        const entry = await createWorkspace(owner, name);
        await refresh((entries) => [...entries, entry]);
        return entry;
      },
      async rename(id, name) {
        const { renameWorkspace } = await import("./workspaces/catalog");
        await renameWorkspace(owner, id, name);
        await refresh((entries) => entries.map((entry) => entry.id === id ? { id, name: name.trim() } : entry));
      },
    };
  }
  async function signOut(propagateFailure = false) {
    let releaseOwner = async () => {};
    try {
      if (isDesktop() && !quick) releaseOwner = await requireQuickClosed();
      if (local) {
        selectLocalMode(false);
        setLocal(false);
        lock();
      } else await service?.signOut();
      incoming.revoke();
      store?.close();
      setStoreHandles(null);
      setSession(null);
      setError("");
    } catch (error) {
      if (propagateFailure) throw error;
      setError("Couldn’t sign out. Try again.");
    } finally {
      await releaseOwner().catch(() => setActionError("Quick note is paused because workspace coordination failed. Reopen Notes before trying it again."));
    }
  }
  async function useLocal() {
    let releaseOwner = async () => {};
    if (isDesktop() && !quick) { try { releaseOwner = await requireQuickClosed(); } catch (error) { setActionError(String(error)); return; } }
    try {
    setActionError("");
    incoming.revoke();
    store?.close();
    setStoreHandles(null);
    setSession(null);
    setError("");
    selectLocalMode(true);
    setLocal(true);
    setAttempt((value) => value + 1);
    } catch (error) { setActionError(String(error)); } finally {
      await releaseOwner().catch(() => setActionError("Quick note is paused because workspace coordination failed. Reopen Notes before trying it again."));
    }
  }
  const incomingNotice = incoming.state ? (
    <IncomingNoteLink
      state={incoming.state}
      onRetry={incoming.retry}
      onDismiss={incoming.dismiss}
    />
  ) : null;
  // Generic syntax/transport notices are safe before authentication. Do not
  // project a target, title or navigation outcome into account entry.
  const publicNotice =
    incoming.state === "invalid" || incoming.state === "service-error"
      ? incomingNotice
      : null;
  if (loading)
    return (
      <>
        {publicNotice}
        <Loading />
      </>
    );
  if (quick && (!session || error)) return <QuickNoteLocked />;
  if (error)
    return (
      <>
        {publicNotice}
        <main className="account-page">
          <section className="account-card">
            <h1>Notes can’t open yet</h1>
            <p role="alert">{error}</p>
            <button
              className="primary"
              onClick={() => setAttempt((v) => v + 1)}
            >
              Try again
            </button>

            {session && (
              <button onClick={() => void signOut()}>Sign out</button>
            )}
            {!local && <button onClick={isDesktop() ? useLocal : onUseWithoutAccount}>Use without an account</button>}
          </section>
        </main>
      </>
    );
  if (!session && local) return (
    <main className="account-page"><section className="account-card">
      <h1>{isDesktop() ? "Local workspaces are closed" : "Local workspace is closed"}</h1>
      <p>Your saved local notes are still on this device.</p>
      <button className="primary" onClick={useLocal}>{isDesktop() ? "Open local workspaces" : "Open local workspace"}</button>
      <button onClick={() => { selectLocalMode(false); setLocal(false); }}>Back</button>
    </section></main>
  );
  if (!session)
    return (
      <>
        {publicNotice}
        {service && <AccountView service={service} onSession={setSession} onUseLocal={isDesktop() ? useLocal : undefined} onUseWithoutAccount={onUseWithoutAccount} />}
      </>
    );
  if (session.deviceState === "pending" && service)
    return (
      <>
        {publicNotice}
        <PendingDevice
          service={service}
          onSession={setSession}
          onSignOut={() => void signOut()}
        />
      </>
    );
  if (!store || !library) return publicNotice;
  if (quick) return <QuickNoteWindow key={library.accountId} store={store} />;
  const accountSyncTest = import.meta.env.VITE_ECOSYSTEM_SYNC === "1" &&
    !local && service !== null && library.accountId === session.accountId;
  const workspace = (
    <div className="notes-entry-layout">
      {incomingNotice}
      {actionError && <p role="alert" className="banner">{actionError}</p>}
      <Suspense fallback={<Loading />}>
        <Workspace
          key={library.accountId}
          store={store}
          library={store.library}
          sourceOwner={store}
          onNoteLinkNavigatorReady={incoming.register}
          onNoteLinkScopeRevoked={incoming.revoke}
          incomingNoteIntentActive={incoming.hasPending || incoming.state !== null}
          formatNoteLink={incoming.format}
          session={library}
          owner={session}
          workspaces={workspaceControls(session, library)}
          accountSyncTest={accountSyncTest}
          onSignOut={() => signOut(true)}
          onUseLocal={useLocal}
        />
      </Suspense>
    </div>
  );
  return accountSyncTest && service
    ? <EcosystemProvider store={storeHandles?.sync ?? store} service={service} identity={session}>{workspace}</EcosystemProvider>
    : workspace;
}
function Loading() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), 400);
    return () => clearTimeout(timer);
  }, []);
  return (
    <main className="loading" aria-label="Opening Notes" aria-busy="true">
      {show && <div className="skeleton" />}
    </main>
  );
}
