# MAGI System

One web UI that runs in any browser (laptop, phone, TV) and as a desktop app on macOS, Linux and Windows.
The look follows the [design bible](docs/design/DESIGN_BIBLE.md). This is an original interface in the spirit of the
MAGI from Neon Genesis Evangelion; it ships no show assets.

**Download:** [latest release](https://github.com/garpu-ng/magi/releases/latest) (Windows `-setup.exe`, macOS `.dmg`, Linux `.AppImage` / `.deb`).
The desktop app updates itself: it checks for a new release on start, and the version plate top-right opens the update panel.

## Connect your own AI

Open the **接続 CONNECTIONS** tab, add a link, then pick a link and model for each unit. Three ways to connect:

| Kind | Providers | How you pay |
|---|---|---|
| API key | Anthropic, OpenAI, Google Gemini, OpenRouter (hundreds of models), xAI, Mistral, Groq, DeepSeek | Your own API account |
| Local model | Ollama, LM Studio, or any OpenAI-compatible URL (LiteLLM, vLLM, Azure, Together…) | Free / your server |
| Subscription (desktop only) | ChatGPT plan via **Codex CLI**, Claude plan via **Claude Code**, Google account via **Gemini CLI** | Your existing plan |

Subscriptions work the way T3 Code does it: you install the official CLI and sign in once yourself
(`codex login`, `claude`, `gemini`). MAGI then runs that unmodified tool on your computer, in an empty temp folder,
and never touches your login. Using a plan this way is governed by that provider's terms; for Claude,
Anthropic recommends an API key for apps like this one.

**Where keys live:** desktop app → your OS keychain (Windows Credential Manager, macOS Keychain, Linux Secret Service);
the key is attached on the Rust side, so it never enters the web view. Browser build → this browser's localStorage.

## How a deliberation works

A **council** sets who the three units are (personas) and how they decide. Six presets ship with the app
(General, Code review, Legal & compliance, Strategy decision, Medical second opinion, Writing editor);
duplicate one in **評議会 COUNCILS** to make your own, and share it as a JSON file.

| Stage | What happens |
|---|---|
| ANSWER | Each unit answers on its own, in its persona, with reasoning steps and a confidence. |
| CRITIQUE | *(debate, deep)* Each unit reviews the other answers, anonymised by letter. |
| REVISE | *(debate, deep)* Each unit reads the critiques of its own answer and revises it. Deep runs two rounds. |
| VOTE | Each unit endorses one anonymised answer (its own allowed). With veto on, any unit can block a harmful answer. |
| SYNTHESIS | The author of the adopted answer writes the final resolution, folding in valid objections. |

Decision rules: **majority** (2 of 3), **unanimous** (3 of 3) or **confidence-weighted**. No winner → **DEADLOCK**;
a veto → **REFUSED**. Dissent is kept as a **minority report** under the answer.

Everything streams: click a unit at any time to watch it think, round by round. Calls are cancellable (Esc),
time out after a limit you set, and retry rate limits and overloads with backoff. Tokens and an estimated cost
are tracked per call (built-in prices for Anthropic, $0 for local models, your own price for anything else),
and a council can carry a budget cap per question.

Every turn is saved in **記録 ARCHIVE** on this machine only: search it, pin sessions, export a Markdown report
or the full JSON record, or continue a session with a follow-up (the council remembers the earlier resolutions).
With no unit linked, the app runs the scripted demo through the same engine.

## Why Tauri 2 (not Electron)

- **Size:** Tauri uses the OS webview, so installers are ~19 MB (mostly bundled fonts) instead of 100 MB+ with a bundled Chromium.
- **Secrets:** API keys sit in the OS keychain and model calls are made from Rust, so keys never enter the web view (bible 10.8).
- **Same code everywhere:** the browser build and the desktop build are the same `dist/` output.
- **Trade-off:** each OS renders with its own engine (WebKit on macOS, WebKitGTK on Linux, WebView2 on Windows), so check visuals on all three. Electron stays the fallback if pixel parity ever matters more than size.

## Code map

```
src/
  lib/engine.ts          the deliberation engine: stages, prompts, parsing, voting rules, veto, synthesis, budget (pure, tested)
  lib/llm.ts             one streamed, cancellable model call per wire format, with timeouts and retries
  lib/sse.ts             server-sent-event parser and per-provider stream decoders (pure, tested)
  lib/json.ts            tolerant JSON extraction from model output (pure, tested)
  lib/pricing.ts         cost estimates
  lib/deliberation.svelte.ts  runs the engine for the UI; live or demo; saves each turn
  lib/demo.ts            scripted units for demo mode, run through the real engine
  lib/councils.svelte.ts council presets, custom councils, import/export
  lib/sessions.svelte.ts archive: sessions, turns, search
  lib/report.ts          Markdown and JSON exports
  lib/store.ts           local document store (desktop: app data folder, browser: localStorage)
  lib/connections.svelte.ts  connections + transport (desktop: Rust/keychain, browser: fetch)
  lib/providers.ts       provider presets
  components/            TriCore, StageBar, UnitDetail, Markdown, Takeover, IterationClock, SettingsPanel, ...
  screens/               Deliberation, Archive, Councils, Connections, Status, AlertTest, Boot
src-tauri/src/           desktop shell (Rust): http.rs (streaming model calls), cancel.rs, cli.rs (subscription CLIs),
                         connections.rs (keychain), store.rs (sessions on disk), files.rs (save/open dialogs)
tests/unit/              Vitest: engine, streaming decoders, JSON, pricing
tests/e2e/               Playwright: whole deliberations against tests/mock-llm.mjs (a fake model server)
.github/workflows/       ci.yml (typecheck, tests, Rust check on every push), release.yml (tag v* -> installers)
```

Run the tests: `npm test` (unit + end-to-end). `node tests/mock-llm.mjs ok` starts the fake model server on
port 8787 for manual testing: add a custom OpenAI-compatible link to `http://localhost:8787/v1`.

Stack: Svelte 5 + TypeScript + Vite 8, Tauri 2.13. Fonts (all OFL, bundled, no CDN): Archivo (condensed), Shippori Mincho B1, Noto Sans JP, JetBrains Mono, DSEG7 Classic.

## Releasing an update

1. Bump the version in `package.json` (the desktop app reads it from there).
2. Commit, then tag and push: `git tag v0.3.1 && git push origin v0.3.1`.
3. The `release` workflow builds every OS, signs the update bundles and publishes the release with `latest.json`.
   Installed apps see it on next start (or via the version plate → CHECK AGAIN).

Updates are signed with a private key that is **not in this repo**; it lives in the repo secret
`TAURI_SIGNING_PRIVATE_KEY` and in the owner's offline backup. Lose it and existing installs can no longer update.

## Windows installer without a Windows machine

The installer can be cross-built on Linux (Rust target `x86_64-pc-windows-gnu` + mingw-w64 + NSIS):

```bash
rustup target add x86_64-pc-windows-gnu   # plus: apt install mingw-w64 nsis
npx tauri build --target x86_64-pc-windows-gnu --bundles nsis
```

It is unsigned, so Windows SmartScreen asks "Run anyway" on first launch.

## Not yet done

- Attachments (files, images), a local OpenAI-compatible MAGI API for other tools, command palette, audit log.
- Windows and macOS builds are unsigned: SmartScreen "Run anyway" / right-click → Open the first time.
- Frameless window with a custom title strip (bible 10.5), sound.
- Subset the Japanese fonts to shrink the bundle.
