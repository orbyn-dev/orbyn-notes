# Desktop Notes MCP (planned)

This local stdio server needs Node 24 and a Windows desktop build with the
MCP bridge. It does not attach to an already running app. Use only with a
trusted client. Enabling it lets that client save up to 100 notes directly
in the local workspace without a prompt for each note.

1. Open the intended local workspace in Notes and quit from the profile menu.
2. Configure the client to run `node` with the absolute path to
   `mcp/src/main.ts` as its argument. Set `ORBYN_NOTES_EXE` to the absolute
   path of the compatible executable in that server's environment.
3. Start the server. It opens Notes. Keep the workspace open and unchanged.
4. Stop the server to disconnect. The app and saved notes remain available.

## Example tool calls

| Tool | Arguments |
| --- | --- |
| notes_create | `{"requestId":"lake","title":"Mirror Lake","text":"Meet by the pier."}` |
| notes_create | `{"requestId":"walk","title":"Evening Walk","text":"Bring a torch.","links":["lake"]}` |
| notes_read | `{"requestId":"lake"}` |

The last response should include `walk` in `backlinks`. Graph shows the same
edge. Links accept up to 12 distinct earlier request IDs in this session.
Reads return the title and link metadata only. No tools list, edit or delete
existing library notes.

Retry an identical create only within the same session. A changed payload
returns `request_conflict`. On `desktop_unavailable`, check the library before
starting over. A disconnected session loses its request IDs, and an in-flight
write might already have committed. Run `npm test` in this folder for protocol tests.
