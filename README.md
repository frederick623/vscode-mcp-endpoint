# VSCode MCP Endpoint

## Why use it?

An agent in one VS Code window doesn't automatically see what's open in another. VSCode MCP Endpoint turns each window into an [MCP](https://modelcontextprotocol.io) server, so VS Code chat and external MCP clients can inspect files (including unsaved edits), diagnostics, and symbols across workspaces.

For example, keep your frontend open locally and your backend open over SSH. From the frontend chat, ask the backend window to check the API schema or report its current diagnostics without switching windows.

## Get started

1. With VS Code 1.101 or newer, run `npm install` and `npm run package` in this repository. In VS Code, run **Extensions: Install from VSIX...** and select the generated `.vsix`. The endpoint starts automatically.
2. Open two workspaces. In the backend window, run **VSCode MCP Endpoint: Set Window Role** and enter `backend`. You can also use its workspace name instead of setting a role.
3. In the frontend's agent chat, use `#listInstances` to find windows, then try:

   ```text
   #callInstance backend : show the current diagnostics
   ```

No `mcp.json` is needed for VS Code chat. Click the **MCP** status bar item to see running windows. Read-only calls through `#callInstance` don't ask for confirmation; other calls do.

## Call a Remote SSH window through the relay

1. Open the backend with **Remote - SSH** and install VSCode MCP Endpoint on the SSH host from that window.
2. Accept the prompt to install **VSCode MCP Endpoint Relay** on your desktop and reload if prompted. If automatic installation fails, copy the endpoint extension's bundled `out/mcp-endpoint-relay.vsix` to your desktop and install it from a local VS Code window.
3. VS Code forwards the remote MCP port to desktop loopback, and the relay registers the SSH window there. From a local window, run `#listInstances`, then `#callInstance backend : show the current diagnostics`. For HTTP clients, connect to the **local** window and use the `call_instance` request below with the SSH window's role or ID.

In the other direction, the SSH window lists desktop windows as `relayed`. Reach them with `#callInstance` or the MCP `call_instance` tool; they don't appear as separate MCP servers in the SSH window's chat. The same relay setup applies to WSL and dev containers.

## Connect an external MCP client

In the window you want to connect to, run **VSCode MCP Endpoint: Copy Connection Config**:

| Transport | When to use it |
| --- | --- |
| **stdio proxy** | Recommended for clients that can launch a command. Run the generated `node .../out/stdioProxy.js` command on the machine with the window's registry. A `--workspace` selector survives window restarts. For an SSH window reached through the relay, use the proxy from a local installation. |
| **HTTP** | Use the copied `http://127.0.0.1:<port>/mcp` URL and `Authorization: Bearer <token>` header. Copy fresh config after reopening the window; `mcpEndpoint.port` can request a fixed port but does not fix the token. |

## HTTP API

The endpoint accepts JSON-RPC 2.0 over Streamable HTTP: `POST /mcp` with a bearer token. It is stateless and returns JSON, not an SSE stream. Use `tools/list` for tool names and `inputSchema`, and `tools/call` with `params.name` and an `arguments` object.

The following shell example uses the **HTTP** config of the entry window. Replace `PORT` and `TOKEN` with the copied values without sharing the token.

```sh
MCP_URL='http://127.0.0.1:PORT/mcp'
MCP_TOKEN='TOKEN'

mcp() {
  curl -sS "$MCP_URL" \
    -H "Authorization: Bearer $MCP_TOKEN" \
    -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    --data "$1"
  printf '\n'
}

# Initialize and discover tools on the connected window.
mcp '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'
mcp '{"jsonrpc":"2.0","method":"notifications/initialized"}'
mcp '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'

# Read a file in the connected window.
mcp '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"read_file","arguments":{"path":"README.md"}}}'

# Find peer windows, then call a tool in the backend window (local or SSH).
mcp '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"list_instances","arguments":{}}}'
mcp '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"call_instance","arguments":{"instance":"backend","tool":"get_diagnostics","arguments":{}}}}'
```

- **Targeting:** `call_instance.instance` accepts a role, ID, workspace name, or workspace folder path. Pass only `instance` to list the target's tool names and descriptions. Use `calls: [{"tool":"get_diagnostics"},{"tool":"read_file","arguments":{"path":"README.md"}}]` instead of `tool` and `arguments` to run up to 20 independent calls in parallel. Results are returned in input order; chaining `call_instance` is not supported.
- **Results:** Tool output is in `result.content`, typically as text. `list_instances` returns a JSON array encoded in that text. Check both the JSON-RPC `error` field and `result.isError`; in a `calls` batch, failures are marked in each entry's text. An accepted notification returns `202` with no body; a missing or invalid token returns `401`.
- **Tool access:** File paths are relative to the target workspace unless absolute, and must stay inside it. Write tools are on by default; terminal commands, VS Code commands, agent tasks, and Windows Outlook/Teams tools are opt-in. The bearer token grants access to the window's enabled tools, so keep it private and keep the listener on loopback.
