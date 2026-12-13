# PromptPilot: AI Prompt Engineering Workspace

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20.3%2B-339933?logo=nodedotjs&logoColor=white)
![Providers](https://img.shields.io/badge/AI%20providers-Gemini%20%7C%20OpenAI%20%7C%20Claude%20%7C%20Groq%20%7C%20OpenRouter-4285F4)
![Tests](https://img.shields.io/badge/tests-unit%20%2B%20API%20%2B%20browser-success)
![License](https://img.shields.io/badge/License-MIT-green)

PromptPilot is a workspace for people who write prompts seriously. Keep a library of reusable prompts with `{{variables}}`, run them against real AI models, compare two approaches side by side, let a model suggest improvements you can review line by line, keep a version history, and look at analytics built only from what you actually ran.

Your prompts, versions and experiment history are stored **in your browser**. API keys live on a small local server and never reach the browser.

<table>
  <tr>
    <td align="center" colspan="2"><img src="images/overview.png" width="640" alt="Workspace overview"><br><b>Workspace Overview</b></td>
  </tr>
  <tr>
    <td align="center"><img src="images/library.png" width="440" alt="Prompt library with pinned prompt, collections and preview"><br><b>Prompt Library</b></td>
    <td align="center"><img src="images/compare-lab.png" width="440" alt="Compare Lab with metrics table and verdict"><br><b>Compare Lab</b></td>
  </tr>
  <tr>
    <td align="center"><img src="images/optimizer.png" width="440" alt="Prompt Optimizer with original and improved prompt"><br><b>Prompt Optimizer</b></td>
    <td align="center"><img src="images/playground.png" width="440" alt="Playground showing settings used"><br><b>Playground</b></td>
  </tr>
  <tr>
    <td align="center"><img src="images/editor.png" width="440" alt="Editor with variables and notes"><br><b>Editor</b></td>
    <td align="center"><img src="images/analytics.png" width="440" alt="Analytics with date range"><br><b>Analytics</b></td>
  </tr>
  <tr>
    <td align="center"><img src="images/versions.png" width="440" alt="Version history with a named version"><br><b>Versions</b></td>
    <td align="center"><img src="images/templates.png" width="440" alt="Template library"><br><b>Templates</b></td>
  </tr>
  <tr>
    <td align="center"><img src="images/dark-theme.png" width="440" alt="Dark theme"><br><b>Dark theme</b></td>
    <td align="center"><img src="images/mobile.png" width="150" alt="Phone layout"><br><b>Phone layout</b></td>
  </tr>
</table>

> The screenshots use **sample prompts, sample history and canned demo responses** (see `PromptPilot/e2e/screenshots.spec.ts`). Nothing in them came from a real model. In the app, every answer comes from the provider you configure, and a failed request is shown as a failure, never replaced by a made-up reply.

---

## Features

**Library and editor**
- Create, edit, duplicate, pin, favorite, archive and delete prompts. Search titles, descriptions, text and tags. Filter by category, tag and collection; sort by recent, title, category, most used or recently used. Long lists load 100 rows at a time.
- Collections (a prompt can be in several), a description, tags, and a run count per prompt.
- `{{variable}}` placeholders are detected as you type. Empty, malformed, unclosed or case-clashing variables are flagged, and each variable can carry a short description that appears as a hint when you fill it in.
- Live preview with values filled in, word and character counts, unsaved-changes protection, and an optional **structure helper** (Role, Context, Instructions, Constraints, Output format, Examples) that you can ignore completely.

**Running prompts**
- **Playground:** choose a model, set temperature, top-p, max tokens and system instructions, and run. Every result shows the settings that were *actually* used, including anything a provider changed (for example Claude doesn't accept temperature and top-p together, and says so). Failed runs are recorded as failures.
- **Compare Lab:** compare one prompt with two approaches, or two completely separate prompts (including two versions of the same prompt), each with its own model, settings and system instructions. See time, words, characters and token counts side by side, plus a line-by-line difference. Record your own verdict and 1–5 ratings and save the comparison to revisit later. PromptPilot never declares a winner from speed or length.
- **Prompt Optimizer:** pick what to improve (clarity, structure, ambiguity, constraints, consistency, formatting, shorter, more detailed, or adapt to a task) and a model improves the prompt. You see the original and the improved prompt side by side with the changes explained, warnings if variables were dropped or added, and a line comparison. Nothing is applied until you choose: replace the original (the old text is kept as a version), save as new, or discard.

**Organization and history**
- **Versions:** automatic version on every text change, plus named versions you save yourself. Compare any two versions line by line. Restoring never destroys the current text, which is saved as a version first.
- **Templates:** 39 templates across 11 categories (software development, code review, debugging, research, academic writing, learning, data analysis, content creation, business communication, productivity, AI image prompts), each with a description, example uses and a description for every variable. Customize one before saving it to your library.
- **Analytics:** executions, success and failure counts, model usage, average time, token counts (only where the provider reported them), top prompts and activity over time, filterable by date range. The page separates recorded values from calculated ones and lists what isn't available. Cost is never shown because PromptPilot has no verified pricing data.

**Workspace**
- Data & backup: export a JSON backup, import and merge (with a preview and duplicate detection), or restore a backup over the whole workspace. Restoring first downloads your current workspace and keeps an undo copy in the browser.
- Light, dark and match-system themes, a command palette (`Ctrl/Cmd+K`), keyboard shortcuts, and a responsive layout from phone to desktop.

---

## Quick start

> **Working directory:** the application lives in the **`PromptPilot/`** folder inside this repository. Run every `npm` command from there.

**Requirements:** [Node.js](https://nodejs.org/) **20.3 or newer** and npm. An API key for at least one AI provider is needed to run prompts. Everything else (library, editor, versions, templates, backups) works without one.

```bash
git clone https://github.com/rheillunio2-byte/Prompt-Pilot.git
cd Prompt-Pilot/PromptPilot
npm install
```

On Windows PowerShell, if scripts are blocked, use `npm.cmd` in place of `npm`.

### Configure a provider

```bash
cp server/.env.example server/.env      # Windows: copy server\.env.example server\.env
```

Open `server/.env` and set the key for the provider(s) you want. You don't need all of them:

```env
GEMINI_API_KEY=your_key_here
```

### Run

```bash
npm run dev
```

Open **http://localhost:5173**. The API runs on `http://localhost:3001` and is only reachable from your own computer.

To run the built app instead of the development servers:

```bash
npm run build
npm start          # client on http://localhost:4173, API on http://localhost:3001
```

Check the status pill in the top bar: it shows whether a provider is configured. A model whose provider has no key is listed as **"(key missing)"** and can't be selected.

---

## AI providers

PromptPilot talks to providers through a small adapter interface, so a provider is either properly connected or clearly shown as not configured. Keys are read only by the server from `server/.env`.

| Provider | Key variable | Built-in models |
| --- | --- | --- |
| Google Gemini | `GEMINI_API_KEY` | `gemini-2.5-flash`, `gemini-2.5-pro` |
| OpenAI | `OPENAI_API_KEY` | `gpt-4o-mini`, `gpt-4o` |
| Anthropic Claude | `ANTHROPIC_API_KEY` | `claude-sonnet-5-5`, `claude-haiku-5-5` |
| Groq | `GROQ_API_KEY` | `llama-3.3-70b-versatile`, `llama-3.1-8b-instant` |
| OpenRouter | `OPENROUTER_API_KEY` | `openai/gpt-4o-mini`, `meta-llama/llama-3.3-70b-instruct` |

Provider model catalogues change often, so the built-in lists are only a starting point. Replace any list without touching code, for example `OPENAI_MODELS=gpt-4o-mini|GPT-4o mini,gpt-4o` or `GEMINI_MODELS=...`. `GEMINI_MODEL=<id>` still works and makes one Gemini model the default. Use `<PROVIDER>_BASE_URL` to route a provider through a proxy or a compatible gateway. See [`server/.env.example`](PromptPilot/server/.env.example) for every setting.

---

## Using PromptPilot

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd` + `K` | Command palette (pages, prompts, templates, theme, data and backup) |
| `N` | New prompt |
| `?` | List all shortcuts |
| `Ctrl/Cmd` + `S` | Save the prompt you're editing |
| `Ctrl/Cmd` + `Enter` | Run in Playground or Compare Lab, or open the prompt you're editing in Playground |
| `G` then `O` `L` `V` `T` `I` `P` `C` `A` | Go to Overview, Library, Versions, Templates, Optimizer, Playground, Compare Lab, Analytics |

Variables use double braces and are filled in before running:

```text
Write a {{content_type}} about {{topic}} for {{audience}}, in a {{tone}} tone.
```

---

## Your data and privacy

- Prompts, versions, experiments, comparisons and collections are stored in your browser's `localStorage`. **There is no cloud sync and no account.** Clearing site data or switching browsers loses the workspace unless you have exported a backup. The **Data & backup** dialog shows what's stored, how much space it uses, and when you last exported.
- Nothing is uploaded automatically. A prompt leaves your computer only when you run it (Playground, Compare Lab, Optimizer): it goes to your PromptPilot server, which forwards it to the provider you selected.
- Browser storage is limited (roughly 5 MB). The latest 100 executions plus any you save are kept.
- Formats are versioned. Older data is upgraded in place the first time a newer version opens it, and a raw copy of what was there is kept first. A workspace saved by a *newer* version opens read-only so it can't be overwritten.

---

## Architecture

```text
Browser (React, TypeScript, Vite)               Local API (Express, TypeScript)
  pages, components, lib/                         POST /api/generate   GET /api/status
  localStorage workspace  ───────────────►        validation, rate limits, timeouts
  never sees an API key       /api (proxy)        provider adapters ──► Gemini · OpenAI · Claude · Groq · OpenRouter
```

```text
Prompt-Pilot/
├── images/                         README screenshots
├── CONTRIBUTING.md  LICENSE  README.md
└── PromptPilot/                    the application: run npm commands here
    ├── client/src/
    │   ├── pages/                  Overview, Library, Editor, Playground, CompareLab,
    │   │                           Optimizer, Versions, Templates, Analytics
    │   ├── components/             ui kit, FlightDeck, CommandPalette, DataDialog, Collections, ...
    │   └── lib/                    workspace state, storage, migrations, backup/import, analytics,
    │                               optimizer, variables, diff, theme, templates (pure logic is unit tested)
    ├── server/src/
    │   ├── providers/              adapter interface, Gemini, OpenAI-compatible, Anthropic, registry
    │   ├── routes/ lib/            generate and status routes, validation, errors, rate limiting
    ├── e2e/                        Playwright browser tests and a fake AI provider
    ├── docs/ARCHITECTURE.md        details: data model, schema upgrades, API, how to add a provider
    └── CHANGELOG.md
```

More detail is in [`PromptPilot/docs/ARCHITECTURE.md`](PromptPilot/docs/ARCHITECTURE.md).

---

## Testing

Run from `PromptPilot/`:

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Strict TypeScript check of client and server |
| `npm test` | Unit and API tests (Vitest): variables, storage and upgrades, import/export and duplicate detection, analytics, versions, optimizer parsing, validation, provider error handling and request building, rate limiting |
| `npm run test:e2e` | Browser tests (Playwright) of the real built app against a fake AI provider: workspace upgrade, import/restore/undo, Playground, Compare Lab, Optimizer, versions, templates, analytics ranges, themes, accessibility scans (axe-core, light and dark), keyboard behavior, and phone/tablet layouts |
| `npm run test:all` | Both of the above |
| `npm run screenshots` | Regenerates the README images |

Before the first browser run: `npm run build` and `npx playwright install chromium`. The browser tests use private ports, fake credentials and a fake provider, so they never reach a real provider or touch a running dev server.

---

## Security notes

- **Keys stay on the server.** They're read from `server/.env` (which `.gitignore` excludes) and never appear in client code, responses, or logs. Request logging records only provider, model, status and duration, never prompt text.
- **The API has no login.** It listens on `127.0.0.1` only, and the client dev server isn't exposed to your network either. Anyone who can reach the API can spend your provider quota, so if you set `HOST=0.0.0.0` or deploy it anywhere shared, put authentication in front of it. The server warns when it's reachable from other machines.
- Requests are size-limited and validated, provider calls time out, upstream error text is never forwarded to the browser, and `/api` is rate limited (`RATE_LIMIT_PER_MINUTE`, `API_RATE_LIMIT_PER_MINUTE`).
- Imported files are validated item by item, size-limited, and never executed or rendered as HTML.

---

## Current limitations

- **Local storage only.** No sync, accounts or sharing. Heavy use can reach the browser's storage limit.
- **Provider adapters are not verified against live services.** The Gemini, OpenAI, Anthropic, Groq and OpenRouter adapters are tested against simulated servers that follow each provider's documented API (and the Gemini one only through the shared route and registry tests, not a dedicated one). A model name that has changed or a provider-specific restriction can still surface as an error on your first real call. The built-in model lists may be out of date; override them in `server/.env`.
- **Some models reject some settings** (for example temperature on certain reasoning models). That is reported as a provider error, not silently changed.
- **No cost estimates.** PromptPilot has no verified pricing data. Token counts appear only when a provider reports them.
- **Text generation only.** The AI-image templates write prompts for image tools; PromptPilot doesn't generate images.
- **Optimizer quality depends on the model you choose.** Always review the result; the changes it lists are the model's own description of its edits.
- **Accessibility** has been checked with automated scans and keyboard tests, not with a screen reader.
- Browser tests run on Chromium only.

---

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md) for setup, coding standards and the pull request checklist.

## License

MIT. See [LICENSE](./LICENSE).

## Developer

**Rheil Evans T. Lunio** · GitHub: [@rheillunio2-byte](https://github.com/rheillunio2-byte) · [Repository](https://github.com/rheillunio2-byte/Prompt-Pilot)

**PromptPilot: write better prompts, test them on real models, and find what works.**
