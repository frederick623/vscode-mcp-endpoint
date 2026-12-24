# VSCode MCP Instance

## Why use it?

An agent in one VS Code window doesn't automatically see what's open in another. VSCode MCP Instance turns each window into an [MCP](https://modelcontextprotocol.io) server, so VS Code chat and external MCP clients can inspect files (including unsaved edits), diagnostics, and symbols across workspaces.

For example, keep your frontend open locally and your backend open over SSH. From the frontend chat, ask the backend window to check the API schema or report its current diagnostics without switching windows.

## Get started

1. With VS Code 1.101 or newer and Node.js 22 or newer, run `npm ci` and `npm run package` in this repository. In VS Code, run **Extensions: Install from VSIX...** and select the generated `.vsix`. The endpoint starts automatically.
2. Open two workspaces. In the backend window, run **VSCode MCP Instance: Set Window Role** and enter `backend`. You can also use its workspace name instead of setting a role.
3. In the frontend's agent chat, use `#listInstances` to find windows, then try:

   ```text
   #callInstance backend : show the current diagnostics
   ```

No `mcp.json` is needed for VS Code chat. Click the **MCP** status bar item to see running windows. Read-only calls through `#callInstance` don't ask for confirmation; other calls do.

To have the agents of several windows work on one prompt together, use `#discussion`:

```text
#discussion frontend backend : agree on the new order API and implement it on both sides
```

Each window's own agent works on the prompt in its workspace, and so does the agent of the window you ask from. The discussion runs round by round: after each round, your agent does its own part, then starts the next round with its contribution. In each round, every agent sees what all participants said since its last turn.

## Call a Remote SSH window through the relay

1. Open the backend with **Remote - SSH** and install VSCode MCP Instance on the SSH host from that window.
2. Accept the prompt to install **VSCode MCP Instance Relay** on your desktop and reload if prompted. If automatic installation fails, copy the instance extension's bundled `out/mcp-instance-relay.vsix` to your desktop and install it from a local VS Code window.
3. VS Code forwards the remote MCP port to desktop loopback, and the relay registers the SSH window there. From a local window, run `#listInstances`, then `#callInstance backend : show the current diagnostics`. For HTTP clients, connect to the **local** window and use the `call_instance` request below with the SSH window's role or ID.

In the other direction, the SSH window lists desktop windows as `relayed`. Reach them with `#callInstance` or the MCP `call_instance` tool; they don't appear as separate MCP servers in the SSH window's chat. The same relay setup applies to WSL and dev containers.

## Connect an external MCP client

In the window you want to connect to, run **VSCode MCP Instance: Copy Connection Config**:

| Transport | When to use it |
| --- | --- |
| **stdio proxy** | Recommended for clients that can launch a command. Run the generated `node .../out/stdioProxy.js` command on the machine with the window's registry. A `--workspace` selector survives window restarts. For an SSH window reached through the relay, use the proxy from a local installation. |
| **HTTP** | Use the copied `http://127.0.0.1:<port>/mcp` URL and `Authorization: Bearer <token>` header. Copy fresh config after reopening the window; `mcpEndpoint.port` can request a fixed port but does not fix the token. |

## Publish to Visual Studio Marketplace

The `.github/workflows/publish.yml` workflow uses [Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-with-github-actions-and-trusted-publishing) with GitHub OIDC. No PAT or repository secret is needed. The Marketplace policy for publisher `frederick623` must specify owner `frederick623`, repository `vscode-mcp-instance`, workflow `publish.yml`, and an empty Environment.

To publish the current version, push the workflow to `main`, then select **Actions > Publish extension > Run workflow** on `main`. For subsequent releases, update `package.json` and `package-lock.json` to an unpublished version, commit and push them, then push a matching tag (for example, `v1.1.0` for version `1.1.0`). Tag/version mismatches fail before publishing.

The workflow runs the tests and packages the extension, including the bundled relay VSIX, before publishing. It does not publish the relay as a separate Marketplace extension. Publishing an already-published version fails; increment the version before another release.
