# MAGI System

One web UI that runs in any browser (laptop, phone, TV) and as a desktop app on macOS, Linux and Windows.
The look follows the [design bible](docs/design/DESIGN_BIBLE.md). This is an original interface in the spirit of the
MAGI from Neon Genesis Evangelion; it ships no show assets.

**Download:** [latest release](https://github.com/garpu-ng/magi/releases/latest) (Windows `-setup.exe`, macOS `.dmg`, Linux `.AppImage` / `.deb`).
The desktop app updates itself: it checks for a new release on start, and the version plate top-right opens the update panel.

## Connect your own AI (v0.2)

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

**How a deliberation works (live):**
1. Round 1: each unit answers the proposal on its own, in its persona (scientist / mother / woman; editable).
2. Round 2: each unit that answered sees all answers, anonymised and shuffled, and votes for one (its own allowed).
3. Two or more votes for the same answer = the resolution (MAJORITY 2–1 or UNANIMOUS 3–0).
   Fewer than two answers, or a three-way split = **DEADLOCK** red alert.

Units are green if they voted with the majority, red if they dissented, blue if they gave no answer.
Click a unit to read its own answer, reasoning and vote. With no unit linked, the app runs the scripted demo.

The **ITERATION TIME** button (top right) shows or hides the seven-segment clock that counts how long the MAGI think.

## Why Tauri 2 (not Electron)

- **Size:** Tauri uses the OS webview, so installers are ~19 MB (mostly bundled fonts) instead of 100 MB+ with a bundled Chromium.
- **Secrets:** API keys sit in the OS keychain and model calls are made from Rust, so keys never enter the web view (bible 10.8).
- **Same code everywhere:** the browser build and the desktop build are the same `dist/` output.
- **Trade-off:** each OS renders with its own engine (WebKit on macOS, WebKitGTK on Linux, WebView2 on Windows), so check visuals on all three. Electron stays the fallback if pixel parity ever matters more than size.

## Code map

```
src/
  styles/tokens.css      design tokens from the bible (colours, type, glow, motion) — restyle here first
  styles/base.css        fonts, reset, shared primitives (plate, blink)
  lib/script.ts          the scripted units, logs, answers and resolution (v1 content)
  lib/providers.ts       provider presets (API keys, local, subscription CLIs)
  lib/connections.svelte.ts  connection store + transport (desktop: Rust/keychain, browser: localStorage)
  lib/llm.ts             one chat call per wire format (OpenAI-compatible, Anthropic, Gemini, CLI) + model lists
  lib/protocol.ts        the MAGI protocol: answer round + cross-vote round
  lib/units.svelte.ts    per-unit link, model and persona prompt
  lib/deliberation.svelte.ts  state machine: demo or live, 2-of-3 tally, deadlock
  lib/settings.svelte.ts calm mode + scenario, saved in localStorage
  lib/router.svelte.ts   hash router (#/deliberation etc.)
  lib/platform.ts        browser vs desktop detection, host info
  components/            TriCore, Takeover, UnitDetail, IterationClock, KanjiHead, Stamp, TypeOn, CrtOverlay
  screens/               Boot, Deliberation, Connections, Status, AlertTest
src-tauri/src/           desktop shell (Rust): connections.rs (keychain), http.rs (model calls), cli.rs (subscription CLIs)
.github/workflows/release.yml  tag v* -> signed installers for all OSes + latest.json for the updater
```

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

- Streaming answers token by token; follow-up questions in the same session; history (Archive screen).
- macOS builds are unsigned/unnotarised: right-click → Open the first time.
- Frameless window with a custom title strip (bible 10.5), sound, Network / Archive / Settings screens.
- Subset the Japanese fonts to shrink the bundle.
