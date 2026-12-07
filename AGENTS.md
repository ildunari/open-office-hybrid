# AGENTS.md

## Project Overview

**Office Agents** is a pnpm monorepo containing Microsoft Office Add-ins with integrated AI chat interfaces. Users can chat with LLM providers (OpenAI, Anthropic, Google, etc.) directly within Office apps using their own API keys (BYOK). The agent has Office read/write tools, a sandboxed bash shell, and a virtual filesystem for file uploads.

- **@office-agents/sdk** (`packages/sdk/`) — Headless SDK: agent runtime, tools (bash, read), storage, VFS, skills, OAuth, web search/fetch, provider config
- **@office-agents/core** (`packages/core/`) — Svelte chat UI layer: re-exports SDK + ChatInterface, settings panel, sessions, message rendering
- **@office-agents/bridge** (`packages/bridge/`) — Local HTTPS/WebSocket RPC bridge + CLI for talking to a live Office add-in runtime during development
- **@office-agents/excel** (`packages/excel/`) — Excel Add-in: spreadsheet tools, Office.js wrappers, system prompt, cell-range follow mode
- **@office-agents/powerpoint** (`packages/powerpoint/`) — PowerPoint Add-in: slide/OOXML tools, JSZip-based PPTX editing, system prompt
- **@office-agents/word** (`packages/word/`) — Word Add-in: document text/structure/OOXML tools, screenshots, Office.js escape hatch

### Key Paths

- `packages/sdk/src/runtime.ts` — `AgentRuntime` class (agent lifecycle, streaming, model resolution)
- `packages/sdk/src/tools/` — Shared tools (`bash.ts`, `read-file.ts`, `types.ts` with `defineTool`)
- `packages/sdk/src/vfs/` — Virtual filesystem + custom commands (`setCustomCommands`)
- `packages/sdk/src/storage/` — IndexedDB sessions, VFS file persistence, skills
- `packages/core/src/chat/` — Svelte chat components and controller (`chat-interface.svelte`, `chat-controller.ts`, `app-adapter.ts`, `settings-panel.svelte`)
- `packages/bridge/src/server.ts` — Local HTTPS/WebSocket bridge server and session registry
- `packages/bridge/src/client.ts` — Add-in bridge client that connects from the Office taskpane to the local bridge
- `packages/bridge/src/cli.ts` — `office-bridge` CLI (`list`, `inspect`, `metadata`, `tool`, `exec`, `events`)
- `packages/excel/src/lib/adapter.ts` — Excel `AppAdapter` (tools, prompt, metadata, follow mode)
- `packages/excel/src/lib/tools/` — Excel-specific tools (`set-cell-range`, `get-cell-ranges`, `eval-officejs`, etc.)
- `packages/powerpoint/src/lib/adapter.ts` — PowerPoint `AppAdapter` (tools, prompt, metadata)
- `packages/powerpoint/src/lib/tools/` — PPT tools (`edit-slide-xml`, `screenshot-slide`, `edit-slide-chart`, etc.)
- `packages/powerpoint/src/lib/pptx/` — OOXML/PPTX helpers (`slide-zip.ts`, `xml-utils.ts`)
- `packages/word/src/lib/adapter.ts` — Word `AppAdapter` (tools, prompt, metadata)
- `packages/word/src/lib/tools/` — Word tools (`get-document-text`, `get-document-structure`, `get-paragraph-ooxml`, `screenshot-document`, `execute-office-js`)

## Tech Stack

- **Framework**: Svelte 5
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4 + CSS variables for theming
- **Icons**: Lucide icons (`lucide-svelte`)
- **Build Tool**: Vite 6
- **Office Integration**: Office.js API (`@types/office-js`)
- **LLM Integration**: `@mariozechner/pi-ai` + `@mariozechner/pi-agent-core` (unified LLM & agent API)
- **Virtual Filesystem / Bash**: `just-bash` (in-memory VFS + shell)
- **Dev Server**: Vite dev server with HTTPS
- **Monorepo**: pnpm workspaces

## Key Architecture

### AppAdapter Pattern

Each Office app implements the `AppAdapter` interface from `@office-agents/core`:

```typescript
interface AppAdapter {
  tools: AgentTool[];                               // App-specific tools
  buildSystemPrompt: (skills) => string;            // System prompt
  getDocumentId: () => Promise<string>;             // Unique doc ID for sessions
  getDocumentMetadata?: () => Promise<...>;         // Injected into each prompt
  onToolResult?: (id, result, isError) => void;     // Follow-mode, navigation
  metadataTag?: string;                             // XML tag for metadata (default: "doc_context")
  handleLinkClick?: (context) => "handled" | "default" | Promise<...>;
  ToolExtras?: Component<ToolExtrasProps>;          // Extra UI in tool call blocks
  HeaderExtras?: Component;                         // Extra header controls
  SelectionIndicator?: Component;                   // App-specific selection status UI
  appName?: string;
  appVersion?: string;
  emptyStateMessage?: string;
}
```

The core `ChatInterface` component accepts an adapter and handles all generic chat UI, agent lifecycle, sessions, settings, file uploads, and skills.

### VFS Custom Commands

App-specific VFS commands are registered via `setCustomCommands()` from SDK. Excel registers: `csv-to-sheet`, `sheet-to-csv`, `pdf-to-text`, `docx-to-text`, `xlsx-to-csv`, `image-to-sheet`, `web-search`, `web-fetch`. PowerPoint registers: `pdf-to-text`, `pdf-to-images`, `docx-to-text`, `xlsx-to-csv`, `web-search`, `web-fetch`.

## Development Commands

```bash
pnpm install             # Install all dependencies
pnpm bridge:serve        # Start the local Office RPC bridge server (https://localhost:4017)
pnpm bridge:stop         # Stop the local Office RPC bridge server
pnpm exec office-bridge list  # List live Office bridge sessions
pnpm dev-server:excel    # Start Excel dev server (https://localhost:3000)
pnpm dev-server:ppt      # Start PowerPoint dev server (https://localhost:3001)
pnpm dev-server:word     # Start Word dev server (https://localhost:3002)
pnpm start:excel         # Launch Excel with add-in sideloaded
pnpm start:ppt           # Launch PowerPoint with add-in sideloaded
pnpm start:word          # Launch Word with add-in sideloaded
pnpm build               # Build all packages
pnpm lint                # Run Biome linter
pnpm format              # Format code with Biome
pnpm typecheck           # TypeScript type checking (all packages)
pnpm check               # Typecheck + lint
pnpm validate            # Validate Office manifests
```

### Office Bridge

During development, the Office taskpane auto-connects to the local bridge client on localhost. Use the bridge to inspect the real Office runtime and run tools against the live add-in:

```bash
pnpm bridge:serve
pnpm bridge:stop
pnpm exec office-bridge list
pnpm exec office-bridge inspect word
pnpm exec office-bridge metadata word
pnpm exec office-bridge tool word get_document_text
pnpm exec office-bridge exec word --code "return { href: window.location.href, title: document.title }"  # unsafe direct eval by default
pnpm exec office-bridge exec word --sandbox --code "const body = context.document.body; body.load('text'); await context.sync(); return body.text;"
pnpm exec office-bridge screenshot word --pages 1 --out page1.png
pnpm exec office-bridge vfs ls word /home/user
pnpm exec office-bridge vfs pull word /home/user/uploads/report.docx ./report.docx
pnpm exec office-bridge vfs push word ./local.txt /home/user/uploads/local.txt
pnpm exec office-bridge state word              # Dump runtime state as JSON
pnpm exec office-bridge summary word            # One-line status summary
pnpm exec office-bridge poll word               # Stream events as NDJSON
pnpm exec office-bridge assert word --mode discuss  # Assert runtime state (CI gates)
pnpm exec office-bridge bench word get_document_text --runs 5  # Tool latency benchmark
pnpm exec office-bridge diag word               # Dump diagnostics (hooks, patterns, threads)
pnpm exec office-bridge dom word visible-panels  # DOM inspection queries
pnpm exec office-bridge reset word              # Clear IndexedDB + localStorage for test isolation
pnpm exec office-bridge screenshot-diff before.png after.png --threshold 0.90  # Visual regression
```

`office-bridge exec` runs code with full taskpane/runtime access by default during development. Use `--sandbox` to route through the existing app escape-hatch tool instead.

Use `office-bridge screenshot ... --out file.png` for a simple screenshot-to-local-file workflow, or `office-bridge tool ... --out file.png` for image-returning tool calls. The CLI strips image base64 from printed JSON output to avoid blowing up model context windows.

`pnpm bridge:serve` reuses an already-running healthy bridge server on port `4017` instead of failing with `EADDRINUSE`.

Bridge defaults:

- HTTPS API: `https://localhost:4017`
- WebSocket: `wss://localhost:4017/ws`
- Package docs: `packages/bridge/README.md`

## Word Add-in Safety

Two add-ins are sideloaded in Word (in `~/Library/Containers/com.microsoft.Word/Data/Documents/wef/`):

| Add-in | ID | Port | Rule |
|--------|-----|------|------|
| **OpenWord Dev** ("Dave") | `a3f1c8e2-...09b3c` | 3002 | **NEVER touch this add-in or its manifest** |
| **OpenWord Hybrid** | `7b3a3c5d-...07e1` | 3003 | Active development target |

The Hybrid add-in has isolated storage (`OpenWordHybridDB_v1`, `openword-hybrid-*` localStorage prefix) so it won't interfere with Dev. Always verify you're modifying the Hybrid variant before making changes.

## Code Style

- Formatter/linter: Biome
- No JSDoc comments on functions
- Run `pnpm format` before committing

## Housekeeping

- Delete stale build output (`packages/*/dist/`, `*.tsbuildinfo`) and local scratch (`tmp/`, including `tmp/word-hybrid-review/` from `scripts/word-hybrid-review.sh`, `headless-test/`, `/tmp/openword-hybrid-*.log`, bridge `--out` screenshots) once verified. Releases are built by the `release-*.yml` workflows, so keep no local release bundles.
- Prune old Word benchmark runs in `packages/sdk/tests/word-benchmark/artifacts/`, keeping only the latest run you are comparing against; keep the tracked `artifacts/live-review/` baseline.
- Remove superseded handoffs, reports, and session prompts in `docs/plans/`, `docs/ai/`, `docs/testing/`, and `.factory/validation/`, and drop finished items from `TODO.md` and `hybrid-integration-ledger.md` instead of letting them go stale.
- When commands, ports, add-in IDs, paths, or setup change, update `README.md`, `packages/bridge/README.md`, the affected package `CHANGELOG.md` under `## [Unreleased]`, and this file in the same change.

## Release Workflow

Each app is released independently with its own version tag, changelog, and Cloudflare Pages project.

| Package    | Tag prefix    | Changelog                          | Deploy target    |
| ---------- | ------------- | ---------------------------------- | ---------------- |
| Excel      | `excel-v*`    | `packages/excel/CHANGELOG.md`      | CF Pages `openexcel` |
| PowerPoint | `ppt-v*`      | `packages/powerpoint/CHANGELOG.md` | CF Pages `openppt`   |
| Word       | `word-v*`     | `packages/word/CHANGELOG.md`       | CF Pages `openword`  |
| SDK        | `sdk-v*`      | `packages/sdk/CHANGELOG.md`        | npm `@office-agents/sdk` |
| Bridge     | `bridge-v*`   | `packages/bridge/CHANGELOG.md`     | npm `@office-agents/bridge` |

### Steps (per app)

1. Add changes under `## [Unreleased]` in the app's `CHANGELOG.md`
2. Run the release script:
   ```bash
   pnpm release:excel patch    # or minor/major
   pnpm release:ppt patch      # or minor/major
   pnpm release:word patch     # or minor/major
   pnpm release:sdk patch      # or minor/major
   pnpm release:bridge patch   # or minor/major
   ```
3. The script bumps the version, stamps the changelog, commits, tags (`excel-v*` / `ppt-v*` / `word-v*` / `sdk-v*` / `bridge-v*`), and pushes
4. CI builds, deploys to Cloudflare Pages, and creates a GitHub release

## Configuration Storage

User settings stored in browser localStorage (legacy `openexcel-` prefix):

| Key                            | Contents                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| `openexcel-provider-config`    | `{ provider, apiKey, model, useProxy, proxyUrl, thinking, followMode, apiType, customBaseUrl, authMethod }` |
| `openexcel-oauth-credentials`  | `{ [provider]: { refresh, access, expires } }`                                                   |
| `openexcel-web-config`         | `{ searchProvider, fetchProvider, apiKeys }` |
| `office-agents-theme`          | `"light"` or `"dark"` |

Session data (messages, VFS files, skills) stored in IndexedDB via `idb` (`OpenExcelDB_v3`).

## Excel API Usage

```typescript
await Excel.run(async (context) => {
  const sheet = context.workbook.worksheets.getActiveWorksheet();
  const range = sheet.getRange("A1");
  range.values = [["value"]];
  await context.sync();
});
```

## References

- `packages/bridge/README.md` — bridge usage and CLI docs

- [Office Add-ins Documentation](https://learn.microsoft.com/en-us/office/dev/add-ins/)
- [Excel JavaScript API](https://learn.microsoft.com/en-us/javascript/api/excel)
- [pi-ai / pi-agent-core](https://github.com/badlogic/pi-mono)
- [just-bash](https://github.com/nickvdyck/just-bash)
