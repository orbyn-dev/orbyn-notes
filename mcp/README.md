# Desktop Notes MCP (planned)

This local stdio server needs Node 24.15+ and a Windows or macOS desktop build with the
MCP bridge. It does not attach to an already running app. Use only with a
trusted client. Enabling it lets that client save up to 100 notes directly
in the local workspace without a prompt for each note. It also grants access
to subject names, colours, exam dates and live note counts, and allows the
client to create and edit subjects and file existing notes.

1. Open the intended local workspace in Notes and quit from the profile menu.
2. Configure the client to run `node` with the absolute path to
   `mcp/src/main.ts` as its argument. Set `ORBYN_NOTES_EXE` to the absolute
   path of the compatible executable in that server's environment.
3. Start the server. It opens Notes. Keep the workspace open and unchanged.
4. Stop the server to disconnect. The app and saved notes remain available.

## Local macOS test build

Use Node 24.15+, the Xcode Command Line Tools and Rust 1.90+ installed with
rustup. From the repository root run the following commands.

```sh
cd web
npm ci
npm run desktop:build -- --release
export ORBYN_NOTES_EXE="$HOME/.cache/orbyn-notes-native/target/release/orbyn-notes"
"$ORBYN_NOTES_EXE"
```

This builds an unbundled executable for local testing. Open the accountless
workspace and quit Notes completely. Configure the MCP client with the
expanded absolute executable path and the absolute path to `mcp/src/main.ts`.
Launch the executable directly through the server. Using `open` instead
would lose the private stdin and stdout pipes. For a debug build omit
`-- --release` and replace `release` with `debug` in the path.

## Example tool calls

| Tool | Arguments |
| --- | --- |
| notes_create | `{"requestId":"lake","title":"Mirror Lake","text":"Meet by the pier."}` |
| notes_create | `{"requestId":"walk","title":"Evening Walk","text":"Bring a torch.","links":["lake"]}` |
| notes_read | `{"requestId":"lake"}` |

The last response should include `walk` in `backlinks`. Graph shows the same
edge. Links accept up to 12 distinct earlier request IDs in this session.
`notes_read` returns only the title and link metadata for session-created notes.

| Tool | Arguments |
| --- | --- |
| subjects_list | `{}` |
| subjects_create | `{"name":"Biology","color":"green","examDate":"2032-02-29"}` |
| subjects_update | `{"subject":"Biology","color":"blue","examDate":null}` |
| subjects_file_note | `{"title":"Mirror Lake","subject":"Biology"}` |

Creating the first subject upgrades the stored library format. Updates keep
omitted fields. A null exam date clears it. Subject names are trimmed and
case-sensitive. `subjects_file_note` can confirm whether an exact title exists
among live notes across the whole local library, including pre-existing notes.
It matches case and whitespace exactly, rejects ambiguous titles and never
moves a note between subjects or changes an existing topic. No tool lists
notes, reads note text or deletes library content.

Retry an identical `notes_create` only within the same session. A changed payload
returns `request_conflict`. On `desktop_unavailable`, check the library before
starting over. A disconnected session loses its request IDs, and an in-flight
write might already have committed. Run `npm test` in this folder for protocol tests.
