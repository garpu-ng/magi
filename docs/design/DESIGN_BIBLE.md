# MAGI SYSTEM — Design Bible

> Version 0.1 · 2026-12-14
> Scope: visual and interaction language for a modern, AI-driven recreation of the MAGI tri-computer interface, delivered as a web app and a desktop app (macOS, Linux, Windows).

This bible is distilled from a review of every file in `References/` (271 stills in `mvW7g`, 104 clips in `uDeBs`) plus research on the show's typography and lore. Reference numbers below like **[072]** mean `imgur_mvW7g_072_*.png`; **[clip 029]** means `imgur_uDeBs_029_*.mp4`. A curated board of the 20 most important stills is in [`moodboard.png`](moodboard.png).

---

## 0. The one-paragraph brief

The MAGI interface is **light emitted on darkness**. Everything is a glowing line, a glowing slab or glowing type on near-black glass. It speaks in **two voices at once**: a calm, technical, almost bureaucratic voice (thin orange rules, tiny condensed labels, codes, file names, priority levels) and a **screaming voice** (full-bleed red, giant compressed type, hazard chevrons) that takes over the entire screen when something goes wrong. There are no rounded corners, no soft shadows, no gradients for decoration, no icons in the modern sense. Shapes are **chamfered polygons, hexagons and rules**. Information is dense, labelled in English *and* Japanese, numbered, coded and timestamped. The UI never explains itself to the user; it reports.

---

## 1. Design principles

1. **Darkness is the canvas.** Backgrounds are black or blue-black. Colour exists only where something is *alive*. An empty region is honest; never fill it with decoration. [072] [119] [133]
2. **Line first, fill second.** Default state is outlined (1–2 px rule in amber). Filled slabs mean *state*: a filled MAGI unit has voted, a filled bar is active, a full-bleed red field is an emergency. Fill is a signal, not styling. [071] vs [072] vs [084]
3. **Everything is labelled.** Every panel has a title plate, a code, a unit number, a scale. Tiny meta-text (FILE, EXTENTION, EX_MODE, PRIORITY) frames big content. [043] [072] [171]
4. **Two scales only: whisper and shout.** Labels are tiny (9–13 px). Status words are enormous (fill the panel or the screen). Almost nothing lives in between. [089] [140] [167]
5. **Bilingual by default.** Japanese kanji headers (often in heavy Mincho) sit beside condensed English. Japanese carries emotional weight; English carries the technical detail. [043] [055] [116]
6. **Geometry is chamfered.** 45° cut corners, trapezoids, hexagons, parallelograms, hazard stripes. Never `border-radius`. [043] [111] [151]
7. **Motion is mechanical.** Things snap, blink, scroll, count and fill in steps. There is no easing "bounce". Alerts strobe; lists type themselves in; numbers tick. [clip 004] [clip 031] [clip 059]
8. **Escalation is total.** At rest the UI is 90 % black. In crisis it becomes 90 % red. The transition between those two is the drama of the product.

---

## 2. Colour system

Colours were sampled directly from the reference stills (median-cut quantisation) and then rounded into a usable token set. The show has a clear **semantic colour logic**, which we keep.

### 2.1 Core palette

| Token | Hex | Sampled from | Role |
|---|---|---|---|
| `--void` | `#000000` | almost every frame | Base background |
| `--abyss` | `#07070D` | [018] [096] | Raised panel background, slightly blue-black |
| `--glass` | `#14141D` | [018] | Panel fill behind dense data, hex-grid ground |
| `--amber` | `#F78E05` | [182] [116] | **Primary line + text colour.** Frames, rules, labels, counters |
| `--amber-hot` | `#FFB23A` | highlight of [167] | Hover, focus, brightest readouts |
| `--amber-dim` | `#B37C41` | [119] [145] | Secondary labels, inactive frames, scales |
| `--amber-deep` | `#6B4025` | [119] | Gridlines, tick marks, disabled |
| `--magi-green` | `#52F29A` | [072] [043] [053] | **Healthy / approve / nominal.** MAGI unit fill, OK phases |
| `--phosphor` | `#58E886` | [001] [251] | Terrain/topographic lines, terminal text, live maps |
| `--mint` | `#69E6B6` | [226] [111] | Data bars, alternative "OK" teal |
| `--terrain` | `#3C8D48` | [001] [251] | Dim green linework, backgrounds of maps |
| `--alert` | `#E3290F` | [255] [140] | **Alert / reject / danger.** Full-bleed alert fields |
| `--alert-core` | `#D80605` | [012] | Pure red emergency fill |
| `--blood` | `#8E0101` | [012] [084] | Dark red, rejected unit fill, alert gradients |
| `--ember` | `#4F0001` | [012] | Darkest red, alert background vignette |
| `--sky` | `#43A8E7` | [171] [082] | **Third state / under attack / foreign.** Balthasar-blue, "condition blue" |
| `--sky-dim` | `#549AD4` | [082] | Secondary blue |
| `--violet` | `#A25F7E` → `#BA87A4` | [131] [148] | Waveform / harmonic overlays (additive) |
| `--bone` | `#E7E2E4` | [196] [222] | Rare "paper" panels (light-mode briefing slides) |
| `--ink` | `#2C2020` | [196] | Text on bone |

### 2.2 Semantic mapping (keep this strict)

| Meaning | Colour | Evidence |
|---|---|---|
| Neutral system chrome, labels, frames | `--amber` | All MAGI frames [071] [072], timers [116], hex nets [145] |
| Approve / nominal / alive / OPEN | `--magi-green` | MAGI units green when agreeing [072]; PHASE bars green when OK [053]; "OPEN" [097] |
| Reject / failure / alert / LOCKED | `--alert`, `--blood` | Melchior red when rejected/hacked [082] [084]; PHASE 14–17 red [053]; ALERT/DANGER/REFUSED [012] [140] |
| Contested / compromised / third party | `--sky` | Units turning blue when overrun [082] [171]; "DAMAGED CONDITION: BLUE" [175]; pattern blue |
| Live external feeds, maps, terrain | `--phosphor` on black | Topo maps [001] [010] [251], tactical maps [257] |
| Biological / harmonic signals | additive violet/magenta + blue | Sync-ratio waves [131] [148] |

**Rule:** amber is never used to mean "good" or "bad". It is the voice of the machine. Green, red and blue are the only *opinions*.

### 2.3 Light and glow

- All emissive elements carry a glow: `text-shadow`/`box-shadow` in the same hue, 0 0 2px at ~90 % and 0 0 12px at ~35 %. Glow should look like **CRT bloom**, not like a neon sign. [043] [116]
- Fills are never flat at full saturation over large areas *except* in alert takeovers. Large MAGI slabs get a very subtle vertical luminance falloff (top 100 %, bottom ~88 %) to read as backlit plastic. [072]
- Alert full-bleeds have a **radial vignette**: `--alert` at centre to `--blood`/`--ember` at edges. [012] [255]
- Optional additive blending (`mix-blend-mode: screen`) for overlaid waveforms and holographic panels [005] [060] [131].

### 2.4 Contrast and accessibility

`--amber` on `--void` ≈ 9.6:1, `--magi-green` on `--void` ≈ 14:1, `--alert` on `--void` ≈ 5:1 (OK for large text, use `--amber-hot` or white for small text on red). Black text on `--magi-green`, `--sky` and `--alert` slabs is how the show labels units [072] [082], and it passes AA.

---

## 3. Typography

### 3.1 What the show uses (research)

- **Matisse EB** (Fontworks, heavy Mincho with brush-like contrast) for Japanese title cards and many HUD headers; picked by Hideaki Anno himself. Often **mechanically compressed**. ([Fonts In Use](https://www.fontsinuse.com/uses/28760/neon-genesis-evangelion), [Fontworks interview](https://route2015.otakumode.com/interview/01/2/))
- **Helvetica**, all caps, frequently **compressed/condensed**, for English HUD text, "SOUND ONLY" monoliths, alerts. Rebuild films use Neue Helvetica Condensed.
- **Times**, horizontally squeezed, for some English episode titles.
- **Eurostile / Futura** on NERV signage and Tokyo-3 objects.
- **Chicago** outlined numerals on the SEELE monoliths.
- Plus: dot-matrix/monospace terminal text [262] [020-clip], and **seven-segment digits** for every countdown [116] [182] [222].

Matisse EB and Helvetica are commercial and Matisse is now sold as an official Evangelion product, so the project should **not ship them**. Use the open-licence stand-ins below; they get ~90 % of the feel.

### 3.2 Our type stack (all SIL OFL, self-hosted)

| Role | Font | Settings | Show analogue |
|---|---|---|---|
| **Display EN** (status words, unit names, big alerts) | **Archivo** variable | `font-stretch: 62%` (narrowest), weight 800–900, uppercase | Compressed Helvetica Black [012] [089] [140] |
| **UI EN** (labels, panel titles, meta) | **Archivo** variable | stretch 62–75 %, weight 600–700, uppercase, `letter-spacing: 0.02em` | Helvetica Condensed Bold [043] [133] |
| **Display JP** (kanji headers) | **Shippori Mincho B1** ExtraBold, fallback **Noto Serif JP** Black | `transform: scaleX(.82)` for compression | Matisse EB [043] [055] [116] |
| **UI JP** (small kanji labels) | **Noto Sans JP** Bold | condensed via `scaleX(.88)` | Gothic labels [166] |
| **Mono** (code, logs, file meta, AI reasoning stream) | **JetBrains Mono** or **IBM Plex Mono** | 11–13 px, weight 500 | Terminal/boot screens [262] [036] [067] |
| **Segment** (timers, counters) | **DSEG7 Classic** (bold, italic variant for slant) | tabular, `--alert` or `--amber` | Countdown clocks [116] [182] [222] |

### 3.3 Typographic rules

1. **Uppercase English, always**, except mono log text.
2. **Compression is the signature.** Display English is set as narrow as the font allows, then optionally squeezed further with `transform: scaleX()` to fit its slab exactly. Words *fill* their containers edge to edge [089] [140] [255].
3. **Scale jumps, not steps.** Use only these sizes: 10, 12, 14, 18, 28, 48, 96, viewport-fill. Labels at 10–14; slab names at 28–48; alerts at 96+ or fit-to-container.
4. **Codes are part of the type.** Unit names carry a numeral with a centred dot: `MELCHIOR·1`, `BALTHASAR·2`, `CASPER·3` [072]. Meta blocks are stacked key/values: `CODE : 239 / FILE : MAGI_SYS / EXTENTION : 4088 / EX_MODE : OFF / PRIORITY : AAA` (note the show's own misspelling "EXTENTION"; keep it as an Easter egg).
5. **Rotated text is allowed** for vertical rails and side labels ("UNIDENTIFIED INTRUDER" [052], vertical "MAIN" [079]).
6. **Kanji headers in boxed tags**: the Japanese word sits in a slab or a bracketed plate, often with an English gloss beneath: 内部 / INTERNAL [116]; 非常事態 / EMERGENCY [055]; 危険 / DANGER [228].

### 3.4 Core vocabulary (UI copy)

| JP | Reading | EN | Use |
|---|---|---|---|
| 提訴 | teiso | PROPOSAL / APPEAL | A query submitted to the MAGI [072] |
| 決議 | ketsugi | RESOLUTION | Result header [072] |
| 審議中 | shingi-chū | DELIBERATING | Vote in progress [071] [084] |
| 承認 | shōnin | APPROVED | A unit votes yes [170] |
| 否決 | hiketsu | REJECTED | A unit votes no [082] [170] |
| 定期検診 | teiki kenshin | ROUTINE CHECK | Health-check mode [043] |
| 点検中 | tenken-chū | INSPECTING | Self-test running [043] |
| 非常事態 | hijō jitai | EMERGENCY | Emergency takeover [055] |
| 危険 | kiken | DANGER | Danger takeover [228] |
| 内部 | naibu | INTERNAL | Internal power/source tag [116] |
| 予想図 | yosōzu | PROJECTION | Forecast/predicted view [010] [232] |
| 侵入検知 | shinnyū kenchi | INTRUSION DETECTED | Security panel [171] |

---

## 4. Shape language and layout

### 4.1 Primitives

- **Rule**: 1 px (data) or 2 px (frames) amber line. Double rules for important frames [043].
- **Chamfered slab**: rectangle with one or more 45° cut corners. The MAGI units are irregular pentagons/hexagons that interlock around a central "MAGI" label like a three-blade fan [072] [084]. Use `clip-path: polygon()`.
- **Plate**: a small outlined rectangle holding a label (`SIGMA UNIT D-17`, `LIVE`, `CHECK O.K.`). Often double-outlined [018] [033] [030].
- **Hexagon field**: honeycomb fill used for structural maps, security sectors, fuel bundles, network graphs [018] [042] [145] [166] [225].
- **Chevron band / hazard stripe**: black/red diagonal stripes or stacked `▼▼▼` chevrons framing alerts [012] [128] [255].
- **Parallelogram bars**: skewed (~30–35°) bars arranged in columns; green = OK, red = fail [001] [101] [111] [237].
- **Crosshair field**: grid of `+` or `×` marks over a feed; a reticle in the centre [004] [015] [141] [153].
- **Scales**: tick rulers along edges with signed numbering `-3 -2 -1 0 +1 +2 +3` [051] [056] [119].
- **Brackets**: corner brackets framing a target [090] [113].

### 4.2 Layout grammar

- **Full-bleed, no chrome.** No window frame look, no nav bar, no cards with margins. Panels butt against the screen edges or float on black.
- **Asymmetric technical composition.** Meta-text top-left, big status centre, counters/stamps bottom-right. Common pattern seen in dozens of frames: `title plate ↖`, `subject ↘`, `LIVE` badge `↗`. [004] [013] [068] [153]
- **Stacks and columns.** Repeated rows (PHASE 08…17 [053], DIRECT LINK 126…147 [123], CENTRAL DOGMA levels [173]) are a core motif. Use repetition to create texture.
- **Tilted views.** Many panels are shot in perspective (rotated 10–30°, `perspective` + `rotateX/Y`). Use sparingly for the hero view and for alert takeovers [075] [128] [167] [183].
- **Layered transparency.** Data panels overlay video/feeds at 40–70 % with additive blending [005] [060] [208].

### 4.3 Grid

8 px base unit; panel gutters 0 or 2 px (panels touch, separated by a rule). Viewport is assumed 16:9 and designed at 1920×1080, scaling down to 1280×720 for desktop windows and a stacked single-column mode for narrow browser widths.

---

## 5. Motion and sound

### 5.1 Motion rules

| Pattern | Behaviour | Reference |
|---|---|---|
| **Snap-in** | Panels appear in 1–3 frames, no fade. Optionally draw their outline first (stroke-dashoffset, 150–250 ms, linear), then fill. | [clip 038] |
| **Type-on** | Mono text appears line by line, ~12–20 ms/char, with a block cursor. | [clip 020] [clip 076] |
| **Step fill** | Bars and gauges fill in discrete segments, not smoothly. | [053] [clip 028] [clip 017] |
| **Count** | Numbers tick continuously (timers to 1/100 s), segment font. | [clip 045] [clip 047] |
| **Strobe** | Alert words blink at 2 Hz (on 250 ms / off 250 ms), *never faster than 3 Hz*. | [clip 004] [clip 050] |
| **Marquee** | Giant warnings scroll horizontally (EMERGENCY …), banners slide. | [034] [055] [clip 054] |
| **Glitch / takeover** | Under intrusion, a colour (blue or red) eats a MAGI slab in pixel blocks, irregular staircases spreading over 2–4 s. | [084] [clip 031] [clip 041] |
| **Scan / noise** | Feed panels have scanlines, chroma noise, occasional rolling static. | [051] [058] [clip 001] |
| **Reticle lock** | Crosshairs converge, bracket corners close on a target. | [090] [113] [256] |

Timing: linear or `steps()` easing only. Durations 0–300 ms for UI, seconds for dramatic sequences. Respect `prefers-reduced-motion`: replace strobe with solid, type-on with instant, glitch with a hard cut.

### 5.2 Photosensitivity (hard requirement)

The source material contains full-screen red strobing. We will not reproduce unsafe flashing. Follow WCAG 2.3.1: **no more than 3 flashes per second**, and full-screen red alternation limited to ≤ 25 % of viewport changing luminance at once, or a ≤ 2 Hz rate. Provide a global "calm mode" switch.

### 5.3 Sound (optional, off by default)

Short synthetic beeps on vote cast; a two-tone klaxon loop on alert; dry relay clicks on panel snap. All generated (Web Audio), no samples from the show.

---

## 6. Component catalogue

Each entry: purpose → anatomy → states → reference.

### 6.1 MAGI Tri-Core (the hero component)

The defining screen. Three interlocking chamfered slabs around a central hub label **MAGI**, on black, framed by a double amber rule. [071] [072] [082] [084] [171] [clip 038]

- **Anatomy:** frame with 提訴 (top-left) and 決議 (top-right) kanji headers on amber-bar plates; meta block under 提訴 (CODE, FILE, EXTENTION, EX_MODE, PRIORITY); three slabs `MELCHIOR·1` (bottom-right), `BALTHASAR·2` (top-centre), `CASPER·3` (bottom-left); short amber connector bars between slabs and hub; a status stamp under 決議 (審議中 / 承認 / 否決) in a red/amber outlined plate.
- **States per unit:**
  - *Idle*: outline only, black fill [074].
  - *Thinking*: outline pulses, fill shows a faint scan pattern; the unit's own reasoning streams in its detail panel.
  - *Approve*: `--magi-green` fill, black label [072].
  - *Reject*: `--alert`/`--blood` fill, darker label [082].
  - *Compromised/abstain*: `--sky` fill, optionally with glitch blocks eating in [084] [171].
- **Result**: 2-of-3 majority. Stamp shows 承認 APPROVED (green) or 否決 REJECTED (red). Optional "unanimous required" mode for high-risk queries.
- **Alternate layout:** the "spinning cards" variant where the three units are square tiles rotating around a circle with big numerals 1/2/3 [071] [075] [clip 037]. Use for loading/boot.

### 6.2 Unit Detail / Reasoning Panel

Per-unit panel showing the AI's chain of reasoning as a technical log. Mono text, type-on, amber with green/red keywords. Header plate `MELCHIOR·1 / SCIENTIST`, sub-meta (model, temperature, latency, tokens). Inspired by the code walls and LOGIC/CI/IO-sys trees [036] [067] [070] [079].

### 6.3 Phase Stack

Vertical columns of labelled bars (`PHASE 08 … PHASE 17`) that flip green→red one by one, ending in an orange "result" block. Use for pipeline progress (retrieval → reasoning → critique → vote). [053] [064] [clip 028]

### 6.4 Parallelogram Matrix

Columns of skewed bars with tiny serial codes; green/red ratio shows health of many sub-processes. Diagonal "BORDER-LINE" tag in hazard frame marks a threshold. [001] [101] [111] [237]

### 6.5 Hex Net

Honeycomb network graph for connections between MAGI units, tools, external APIs. Edges in mint, nodes as tiny amber ovals with numbers, status plates (`DIRECT CONNECTION / DISCONNECTED / SUSPENDED`) on the rails. [145] [147]. Sector variant with labelled hex cells for security/permissions [166] [178].

### 6.6 Defence Rings / Firewall

Concentric green arc segments around a core, with a rotating triangular "attack" wedge and corner counters (`TIME REMAINING TO COLLAPSE 223,229 sec.`). Use for rate-limit / safety-filter visualisation. [180] [clip 083]

### 6.7 Countdown Clock

Seven-segment digits, huge, slanted (perspective), in `--alert` or `--amber`, with a kanji tag (内部 / INTERNAL), a sub-caption and a speed selector row (`STOP / SLOW / NORMAL / RACING`). [022] [116] [150] [165]

### 6.8 Telemetry Graphs

- **Harmonic waves**: braided sine bundles in violet/magenta/blue with a ± scale beneath and a timer top-right [056] [131] [148]. Use for agreement/divergence between the three units over time.
- **Psychograph**: amber line chaos inside a grid with a ±scale [156] [176]. Use for token entropy or confidence.
- **Brainwave strips**: vertical lanes with green traces and labelled channels (01…05) [110] [158] [243]. Use for per-unit activity.
- **Field contour**: warped grid lines between ± limits with big signed counters in the corners [124] [199].
- **Toxicity bars**: horizontal gradient bars with CAUTION/DANGER markers [032] [146]. Use for risk scores.

### 6.9 Takeover Alerts

Full-screen states that replace the UI.

| Variant | Look | Reference |
|---|---|---|
| ALERT | Black compressed type on red, black hazard chevrons top/bottom | [012] [255] |
| DANGER | Red type on black band across red field, 危険 plates | [228] [242] |
| EMERGENCY | Orange compressed type, scrolling, 非常事態 plates on red chevron fields | [034] [055] [106] |
| REFUSED | Giant red word in outlined plate, small "from/to" routing text above | [089] [122] [140] |
| LOST / SIGNAL LOST | Red-on-red giant word | [057] [193] |
| KEEP OUT | Red on black, legal small print beneath | [105] [155] |
| IDENTIFIED | Amber diagonal type over binary rain, red outlined stamp | [167] [183] |

### 6.10 Plates, Badges and Stamps

`LIVE` badge (white or green outline) [004] [020]; `CHECK O.K.` [030]; `REC` [214]; `×50` zoom [214]; `COUNTDOWN +6 sec` [078]; subject/object plates (`OBJECT : …`, `SUBJECT : …`) [090] [153]; status stamps (DAMAGED, CONDITION BLUE [175]).

### 6.11 Feed Viewer

A live content panel (camera, document, web page, image) with crosshair grid, `LIVE` badge, magnification label, scale ticks and a source line (`from SURVEILLANCE SATELLITE #17`). [004] [013] [141] [153]

### 6.12 Terminal / Boot

Amber-on-black or green-on-black mono terminal with system check table (`CO-CPU ... Check ... OK`) and a memory map; this is the app's boot screen. [262] [clip 020]

### 6.13 Topographic Map

Green phosphor contour linework with red/orange overlays, projection tag 予想図 in a plate bottom-right. [001] [010] [037] [251] [095]. Use for knowledge-graph or embedding-space maps.

### 6.14 Authentication

`PASSWORD` in amber condensed caps with a kanji word beneath [clip 026]; `RECOGNIZING SYSTEM / LOCKED / WAITING FOR PERMISSION KEY` → `OPEN` (green) [096] [097].

---

## 7. Screen inventory (first build)

1. **Boot** — terminal self-check → MAGI spinning-card loader → "ALL SYSTEMS NOMINAL".
2. **Deliberation (home)** — Tri-Core centre; prompt entry as a `提訴` plate at bottom; three reasoning panels on sides or as overlays; Phase Stack in a rail; harmonic agreement graph at the bottom.
3. **Unit Inspector** — full-screen single unit: persona, config, reasoning history, brainwave strip.
4. **Network** — Hex Net of units, tools and models, with connection plates.
5. **Archive** — past resolutions as a scrolling stack of coded rows (`CODE : 263 … 否決`).
6. **Alert layer** — global takeover component invoked by any error/safety event.
7. **Settings** — models per unit, API keys, calm mode, sound, language (JP/EN emphasis).

---

## 8. Mapping the fiction to "today's AI"

| In the show | In our system |
|---|---|
| Three computers with one mind split into three personas: **Melchior** = Naoko Akagi *as a scientist*, **Balthasar** = *as a mother*, **Casper** = *as a woman* ([EvaWiki](https://wiki.evageeks.org/MAGI)) | Three LLM agents (can be different models or one model with three system prompts): **MELCHIOR·1 — Scientist** (evidence, logic, correctness), **BALTHASAR·2 — Mother** (care, safety, long-term wellbeing of people affected), **CASPER·3 — Woman/Self** (intuition, desire, personal values, the human gut check) |
| Majority vote of three runs NERV and Tokyo-3 | 2-of-3 vote produces the resolution; each unit must output a vote + rationale + confidence |
| MAGI 02–06 copies in Matsushiro, Berlin, Massachusetts, Hamburg, Beijing [151] | Optional remote "MAGI nodes" (other machines or models) shown on the Network screen |
| Intrusion turning units blue [084] [171] | Prompt-injection / tool failure state, shown as blue takeover on a unit |
| Casper overruling self-destruct | Any unit can raise a veto on safety-critical actions |

Keep persona names as labels; never use character likenesses in the product.

---

## 9. Originality and IP guardrails

The goal is an **original interface in the spirit of** the show, not a copy:

- Do **not** ship screenshots, the NERV fig-leaf logo, SEELE monoliths, character art, names of characters (other than in this design doc), or Matisse/Helvetica font files.
- MAGI, Melchior, Balthasar and Casper are names from Christian tradition (the three Magi), fine as unit names.
- Recreate *patterns* (chamfered slabs, hex fields, compressed type, semantic colours), not specific frames.
- `References/` stays local and should be excluded (`.gitignore`) when the GitHub repo is created.

---

## 10. Platform notes (web + desktop)

These choices affect implementation and should be locked before building:

1. **Single web codebase.** Build the UI as a web app (TypeScript + a component framework; Svelte or React both work). The desktop app wraps the same bundle.
2. **Desktop shell: Tauri 2** is recommended (small binaries, macOS/Linux/Windows, Rust backend can hold API keys and call models). Trade-off: it uses each OS's webview (WebKit on macOS, WebKitGTK on Linux, WebView2/Chromium on Windows), so CSS must be tested on all three. **Electron** is the fallback if rendering parity matters more than size.
3. **Rendering split.** Static chrome, text and panels in **HTML/CSS + SVG** (crisp, accessible, selectable). High-frequency effects (waves, hex nets, glitch, noise, scanlines) in **Canvas 2D or WebGL** layers. Avoid heavy `filter: blur()` glow stacks on large areas; WebKitGTK on Linux is slow with them. Prefer pre-rendered glow via layered `text-shadow`, or a single WebGL bloom pass.
4. **Fonts bundled locally** (woff2 in the app); no CDN, so the desktop app works offline and looks identical everywhere. Subset the JP fonts to the vocabulary used to keep size down.
5. **Window chrome.** Frameless/transparent window with a custom amber title strip and drag region; native traffic lights kept on macOS.
6. **Resolution independence.** Design at 1920×1080, scale with CSS `clamp()`/container queries; render canvases at `devicePixelRatio`.
7. **Design tokens** live in one `tokens.css` (and JSON export) generated from section 2 and 3, so web and desktop share them.
8. **Secrets.** In the browser build, API calls go via a small backend; in the desktop build, via the Tauri Rust side. Never put keys in the front-end bundle.

---

## 11. Starter tokens

```css
:root {
  /* colour */
  --void:#000; --abyss:#07070D; --glass:#14141D;
  --amber:#F78E05; --amber-hot:#FFB23A; --amber-dim:#B37C41; --amber-deep:#6B4025;
  --magi-green:#52F29A; --phosphor:#58E886; --mint:#69E6B6; --terrain:#3C8D48;
  --alert:#E3290F; --alert-core:#D80605; --blood:#8E0101; --ember:#4F0001;
  --sky:#43A8E7; --sky-dim:#549AD4; --violet:#A25F7E; --violet-hot:#BA87A4;
  --bone:#E7E2E4; --ink:#2C2020;

  /* type */
  --font-display: "Archivo", "Arial Narrow", sans-serif;     /* use font-stretch: 62% */
  --font-jp-display: "Shippori Mincho B1", "Noto Serif JP", serif;
  --font-jp-ui: "Noto Sans JP", sans-serif;
  --font-mono: "JetBrains Mono", "IBM Plex Mono", monospace;
  --font-seg: "DSEG7 Classic", monospace;
  --fs-10:10px; --fs-12:12px; --fs-14:14px; --fs-18:18px; --fs-28:28px; --fs-48:48px; --fs-96:96px;

  /* line + glow */
  --rule:1px; --frame:2px;
  --glow-amber: 0 0 2px rgb(247 142 5 / .9), 0 0 12px rgb(247 142 5 / .35);
  --glow-green: 0 0 2px rgb(82 242 154 / .9), 0 0 14px rgb(82 242 154 / .35);
  --glow-red:   0 0 2px rgb(227 41 15 / .9),  0 0 16px rgb(227 41 15 / .4);

  /* motion */
  --snap: 0ms; --draw: 200ms; --blink: 500ms; /* 2 Hz */
  --ease: linear;

  /* geometry */
  --chamfer: 14px;  /* clip-path corner cut */
  --skew: -32deg;   /* parallelogram bars */
}
```

---

## 12. Review checklist for any new screen

- [ ] Is the background black and at least ~70 % empty at rest?
- [ ] Is amber used only as chrome, and green/red/blue only as meaning?
- [ ] Are all English labels uppercase and condensed? Is there a JP header where it adds weight?
- [ ] Does every panel have a title plate and some meta (code, unit, scale, timestamp)?
- [ ] Any `border-radius`, soft drop shadow, decorative gradient or modern icon? Remove it.
- [ ] Does motion snap/step instead of ease? Is flashing ≤ 3 Hz and disabled in calm mode?
- [ ] Is the big word *really* big, filling its container?
- [ ] Does it render the same in Safari/WebKit, WebKitGTK and Chromium?

---

## Appendix A — Reference index by theme

| Theme | Stills (`mvW7g`) | Clips (`uDeBs`) |
|---|---|---|
| MAGI tri-core | 043 071 072 074 075 082 084 170 171 178 | 027 029 031 032 038 041 081 091 |
| MAGI network / copies | 145 147 151 166 180 | 078 079 080 083 |
| Alerts / takeovers | 012 034 055 057 089 105 106 122 140 155 157 162 167 183 189 193 228 242 247 255 260 | 004 021 024 030 043 050 054 070 090 094 097 098 102 |
| Countdown / clocks | 022 026 116 150 165 182 188 197 209 222 248 | 045 047 088 093 |
| Bars / phases / matrices | 001 053 064 101 111 128 146 173 175 185 217 237 241 | 014 028 049 060 061 066 069 075 095 101 |
| Waves / graphs | 032 056 077 110 124 131 148 156 158 176 195 199 243 | 005 010 044 065 085 086 100 103 |
| Maps / terrain | 001 003 006 009 010 037 044 061 095 239 251 257 258 263 267 269 | 001 007 008 034 035 |
| Hex fields / structure | 018 027 033 042 166 225 234 | 040 056 |
| Code / terminal / logic | 036 063 067 070 079 262 265 | 020 033 063 067 068 084 |
| Feeds / reticles | 004 013 015 048 068 078 090 113 115 136 141 153 186 214 256 264 | 018 022 057 |
| Bio / pilot telemetry | 030 065 073 076 099 100 114 119 123 127 152 156 163 229 | 009 016 036 037 042 072 077 |
| Physical signage / devices | 017 023 025 028 029 054 096 097 102 104 142 192 210 224 | 003 039 051 053 062 071 092 |

## Appendix B — Sources

- [Fonts In Use: Neon Genesis Evangelion](https://www.fontsinuse.com/uses/28760/neon-genesis-evangelion)
- [Fontworks: Evangelion Official Font Matisse EB](https://en.fontworks.co.jp/products/evamatisse/)
- [Route 2015 interview: The Power of Fonts, as Shown by Evangelion](https://route2015.otakumode.com/interview/01/2/)
- [HKU Art History: Typography and cultural intersections in Evangelion](https://arthistory.hku.hk/index.php/typography-and-cultural-intersections-a-case-study-on-neon-genesis-evangelion-part-one/)
- [EvaWiki: MAGI](https://wiki.evageeks.org/MAGI)
- [Wikipedia: Lilliputian Hitcher (episode 13)](https://en.wikipedia.org/wiki/Lilliputian_Hitcher)
- [W3C WCAG 2.2, SC 2.3.1 Three Flashes or Below Threshold](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)
