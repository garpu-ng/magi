# MAGI System

One web UI that runs in any browser (laptop, phone, TV) and as a desktop app on macOS, Linux and Windows.
The look follows the [design bible](docs/design/DESIGN_BIBLE.md). This is an original interface in the spirit of the
MAGI from Neon Genesis Evangelion; it ships no show assets.

**Free and open source** under the [GNU AGPL v3 or later](LICENSE): use it, study it, change it and share it, at no cost.
If you run a modified version for others over a network, you must offer them its source too.

> **Unofficial fan work.** MAGI System is a free, non-commercial fan project. It is not affiliated with, endorsed by
> or connected to khara, Inc., GAINAX or any other rights holder of *Neon Genesis Evangelion*. "Evangelion"
> and related names are trademarks of their respective owners. No artwork, logos, footage, audio or fonts from the
> show are included; all visuals are drawn from scratch and all fonts are open-licensed.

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

Attach files to a question (button, drag and drop, or paste): images go to vision models, PDFs are read
locally (pdf.js), text and code files are inlined. **Ctrl/Cmd+K** opens the command palette (screens,
councils, past questions, settings); Ctrl+N starts a new question, Ctrl+1…5 switch screens. The **audit log**
(settings) keeps one line per model call (time, unit, provider, model, tokens, cost, duration, errors),
never the prompt or the answer, and exports to CSV.

## Local API: ask the council from any tool

The desktop app can serve the council as an **OpenAI-compatible endpoint** on `127.0.0.1` (settings,
LOCAL API). Anything that speaks the OpenAI chat API (scripts, editors, agent frameworks) can then use
MAGI as its model:

```python
from openai import OpenAI
magi = OpenAI(base_url="http://127.0.0.1:7377/v1", api_key="<token from settings>")
r = magi.chat.completions.create(
    model="magi",                       # the active council, or "magi:<council-id>" (GET /v1/models)
    messages=[{"role": "user", "content": "Should we migrate to Postgres 18 this quarter?"}],
    extra_body={"magi": {"protocol": "deep", "rule": "unanimous"}},  # optional rule overrides
)
print(r.choices[0].message.content)     # the agreed answer (or MAGI DEADLOCK / MAGI VETO)
print(r.model_extra["magi"]["verdict"], r.model_extra["magi"]["tally"])  # plus the full record
```

- `system` messages become context; earlier user/assistant pairs become the follow-up history;
  images can be sent as `data:` URLs. `stream: true` sends stage progress as SSE comments and the answer
  as content chunks.
- Optional `magi` fields: `protocol` (quick, debate, deep), `rule` (majority, unanimous, weighted),
  `veto`, `budget_usd`, `record: false` to leave out the full deliberation record.
- Security: listens on loopback only, checks the `Host` header (no DNS rebinding), refuses requests that
  carry a browser `Origin`, and needs the bearer token (regenerate it any time). Every API question is
  saved to the archive (tagged API) and written to the audit log.

## Organisation policy (for IT departments)

Deploy a `policy.json` to control what MAGI may do on managed machines. The machine-wide file wins and
needs admin rights to change:

| OS | Machine-wide path |
|---|---|
| Windows | `%ProgramData%\MAGI\policy.json` |
| macOS | `/Library/Application Support/MAGI/policy.json` |
| Linux | `/etc/magi/policy.json` |

(A `policy.json` in the app's config folder is used when there is no machine-wide file. In the browser
build, a `policy.json` served next to `index.html` applies.)

```json
{
  "name": "Acme Corp",
  "notice": "Do not paste customer personal data.",
  "providers": ["anthropic", "ollama", "custom"],
  "hosts": ["api.anthropic.com", "localhost", "*.openai.azure.com"],
  "protocols": ["debate", "deep"],
  "rules": ["majority", "unanimous"],
  "requireVeto": true,
  "maxBudgetUsd": 2,
  "customCouncils": false,
  "councils": ["general", "code-review", "legal"],
  "localApi": false,
  "retentionDays": 90
}
```

Every field is optional. Provider and host lists are also enforced in the Rust layer on every model call,
so they hold even if the UI is bypassed. Council rules are adjusted to the policy (marked POLICY on the
main screen), per-request API overrides can't escape it, and archive entries past `retentionDays` are
deleted at start-up. A policy file that exists but is invalid blocks all live runs until it is fixed, and
the app shows why.

## Sound

MAGI plays short sound cues (start-up, proposal sent, thinking, vote lock-in, resolution, veto, deadlock alarm). The 音響 SOUND button in the top bar mutes them; volume (default 20 %) is in Settings. Calm mode keeps only sent, result and alert cues.

The app ships a set of short clips (`src/assets/sounds/`) cut from the fan-made "Neon Genesis Evangelion - Sound Redesign - UI and Alerts" video (YouTube G29_YdqecHw); they belong to their creators and are included as part of this unofficial, non-commercial fan work, not under the AGPL. If you are a rights holder and want them removed, open an issue and they will be replaced. Any event without a clip falls back to tones synthesised live with Web Audio. On desktop you can use your own clips: open Settings → SOUND → OPEN FOLDER and add one file per event named `boot`, `ready`, `submit`, `think` (loops), `stage`, `unit`, `lock`, `approve`, `reject`, `cancel`, `alarm` (loops), `click`, as `.mp3`, `.wav` or `.ogg`, then press RELOAD. Only use clips you have the right to use.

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
  lib/attachments.ts     reading attached files (images, PDF text, text/code)
  lib/audit.ts           audit log (metadata only) and CSV export
  lib/policy.ts          organisation policy: validation and how it narrows rules, providers, councils (pure, tested)
  lib/apiproto.ts        local API: OpenAI request parsing and response shapes (pure, tested)
  lib/api.svelte.ts      local API: runs API questions headless, archives and audits them
  lib/store.ts           local document store (desktop: app data folder, browser: localStorage)
  lib/connections.svelte.ts  connections + transport (desktop: Rust/keychain, browser: fetch)
  lib/providers.ts       provider presets
  components/            TriCore, StageBar, UnitDetail, Markdown, Takeover, IterationClock, SettingsPanel, ...
  screens/               Deliberation, Archive, Councils, Connections, Status, AlertTest, Boot
src-tauri/src/           desktop shell (Rust): http.rs (streaming model calls), cancel.rs, cli.rs (subscription CLIs),
                         connections.rs (keychain), store.rs (sessions + audit log on disk), files.rs (save/open dialogs),
                         api.rs (local OpenAI-compatible server: loopback, token, Host/Origin checks),
                         policy.rs (organisation policy file, enforced on every model call)
tests/unit/              Vitest: engine, streaming decoders, JSON, audit, local API protocol
tests/e2e/               Playwright: whole deliberations against tests/mock-llm.mjs (a fake model server)
.github/workflows/       ci.yml (typecheck, tests, Rust check on every push), release.yml (tag v* -> installers)
```

Run the tests: `npm test` (unit + end-to-end). `node tests/mock-llm.mjs ok` starts the fake model server on
port 8787 for manual testing: add a custom OpenAI-compatible link to `http://localhost:8787/v1`.

Stack: Svelte 5 + TypeScript + Vite 8, Tauri 2.13. Fonts (all OFL, bundled, no CDN): Archivo (condensed), Shippori Mincho B1, Noto Sans JP, JetBrains Mono, DSEG7 Classic.
The Japanese display face is subset to the labels the app uses (`scripts/subset-display-font.py`, ~106 KB
instead of ~12 MB); a unit test fails if a new label needs a kanji the subset lacks.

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

## Licence

MAGI System is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; see [LICENSE](LICENSE).

Bundled fonts keep their own SIL Open Font License 1.1 (Archivo, Shippori Mincho B1, Noto Sans JP, JetBrains Mono,
DSEG7 Classic). You use your own AI accounts and keys: their providers' terms apply to what you send them.

## Not yet done

- Windows and macOS builds are unsigned: SmartScreen "Run anyway" / right-click → Open the first time.
- Sound (the bible keeps the app silent for now).
