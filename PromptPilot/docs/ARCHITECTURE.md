# PromptPilot architecture (5.0)

PromptPilot is two small TypeScript programs in one npm workspace:

- **`client/`**: a React 18 single-page app (Vite). It owns all user data, kept in `localStorage`.
- **`server/`**: an Express API whose only jobs are to hold provider API keys and forward generation requests safely.

```text
Browser                                           Server (127.0.0.1:3001)
  pages ─► lib/workspace (state + persistence)      /api/status    which providers are configured
        ─► lib/useRun ─► api.ts ── /api/generate ─► validate ─► rate limit ─► provider adapter ─► provider API
```

The browser never receives a key, and the server stores no user data.

## Client (`client/src`)

| Path | Purpose |
| --- | --- |
| `App.tsx` | Shell: hash routing, unsaved-changes guard, global shortcuts, provider status polling, handoffs between pages |
| `pages/` | Overview, Library, Editor, Playground, CompareLab, Optimizer, Versions, Templates, Analytics |
| `components/ui.tsx` | Component kit: Button, Input, Select, Dialog, Menu, Popover, Tabs, Panel, EmptyState, toasts, confirm |
| `components/FlightDeck.tsx` | Top bar and the horizontal deck navigation |
| `components/CommandPalette.tsx`, `DataDialog.tsx`, `Collections.tsx` | Palette, Data & backup dialog, collection dialogs |
| `components/PromptField.tsx`, `RunParts.tsx` | Variable-highlighting textarea; model picker, parameters, output and "settings used" views shared by run pages |
| `lib/workspace.tsx` | The workspace store (React context): prompts, versions, runs, collections, comparisons; every mutation; backup/restore |
| `lib/storage.ts` | Storage keys, entity normalizers (the only code that reads stored data), storage usage |
| `lib/migrations.ts` | Schema version, upgrade steps, startup safety copy, read-only guard |
| `lib/backup.ts` | Parse and validate backup files, plan an import (duplicate detection), build exports |
| `lib/importer.tsx` | Import/restore UI flow (preview, merge or replace) |
| `lib/analytics.ts` | Pure analytics and date-range logic |
| `lib/optimizer.ts`, `variables.ts`, `structure.ts`, `diff.ts`, `models.ts`, `theme.ts`, `format.ts` | Pure helpers: optimizer prompt and reply parsing, variable validation, structure helper, line diff, model selection, theme, text and variable utilities |
| `lib/templates.ts` | Template content and variable descriptions (static) |
| `lib/useRun.ts` | Cancellable generation with elapsed timer and persistent draft state |
| `api.ts` | Calls to the API; `GenerateError` carries the server's error code |

Anything that can be a pure function lives in `lib/` and is unit tested; pages stay thin. Routing uses `location.hash` (`#/library`, `#/editor/<id>`, `#/versions/<promptId>`, `#/optimize/<promptId>`), with no router dependency.

### Data model (schema 5)

Defined in `types.ts`. All records are plain JSON.

| Entity | Key fields |
| --- | --- |
| `Prompt` | `id, title, body, category, tags, favorite, createdAt, updatedAt, description, pinned, archived, collectionIds, variableNotes, usageCount, lastUsedAt?` |
| `Snapshot` (a version) | `id, promptId, title, body, category, createdAt, note?, manual?` |
| `RunRecord` (an execution) | `id, kind (playground / compare / optimize), prompt, model, provider?, system?, params?, output, createdAt, durationMs, usage?, status? (ok / error), error?, errorCode?, notes?, compareId?, side?, pinned?` |
| `Collection` | `id, name, createdAt` |
| `ComparisonSession` | setup (mode, prompts, models, settings, variable values), both results, `preference?`, `ratingA?`, `ratingB?`, `note?` |

Versions: a snapshot of the *previous* text is created whenever title, text or category changes on save. Named versions (`manual: true`) are snapshots of the current text; saving afterwards doesn't duplicate one that already holds that text. Version numbers are derived (oldest is 1, the live prompt is the highest), never stored. Restoring goes through the normal save, so the text being replaced becomes a version first.

### Storage keys

`pp-prompts`, `pp-snapshots`, `pp-runs`, `pp-collections`, `pp-comparisons`, `pp-workspace-name`, `pp-draft-play`, `pp-draft-compare`, `pp-library-prefs`, `pp-schema`, `pp-last-export`, `pp-restore-point` and `pp-restore-meta` (undo for a restore), `pp-backup-pre-v5` (raw copy made before the first upgrade), and `pp-theme`. Writes that fail (storage full or unavailable) show a warning once.

### Schema upgrades

`lib/migrations.ts` holds `SCHEMA_VERSION` and an ordered list of steps; each upgrades raw data one version. All stored and imported data passes through the entity normalizers in `storage.ts`, which accept every historical shape, repair what they can, and drop what they can't (imports report how many items were skipped). At startup, before the first write under a new schema, `bootstrapStorage` keeps a raw copy of the old data. If the stored schema is *newer* than the app, the workspace opens read-only.

To change the data model: add the field to `types.ts`, default it in the normalizer, add a step to `STEPS` if existing data needs rewriting, bump `SCHEMA_VERSION`, and extend the migration and backup tests.

### Backup, import and restore

- **Export** writes `{ app, version, exportedAt, workspaceName, prompts, snapshots, runs, collections, comparisons }`.
- **Import (merge)** is planned by `planImport` before anything changes. A prompt is a duplicate if it has the same id and content, or the same title and text under another id. A prompt with a clashing id but different content is added with a fresh id. Versions and runs follow their prompts; collections match by name. The preview shows the result; confirming applies it.
- **Restore (replace)** downloads the current workspace, keeps an undo copy in the browser when there is room (less than about 60% of the storage estimate), then replaces everything.

## Server (`server/src`)

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Liveness |
| `GET /api/status` | Providers, whether each has a key (never the key), and their models |
| `POST /api/generate` | Run a prompt |
| `POST /api/generate/gemini` | Backwards-compatible alias that forces the Gemini provider |

`POST /api/generate` takes `{ prompt, model?, provider?, system?, params? }` with `params` = `{ temperature (0–2), topP (0–1), maxOutputTokens (1–65536) }`. The provider is inferred from the model when omitted. It returns `{ text, model, provider, usage?, applied?, notes? }`, where `applied` is what was actually sent to the provider and `notes` explains differences from what was requested.

Errors are always `{ error: string, code: string, retryAfterSec? }`. Codes: `invalid_request`, `payload_too_large`, `unknown_model`, `unknown_provider`, `provider_not_configured`, `provider_auth`, `provider_rate_limited`, `provider_timeout`, `provider_unavailable`, `provider_error`, `rate_limited`, `not_found`, `cancelled`, `internal`. Messages are written by PromptPilot; upstream error bodies are discarded.

Request handling: JSON body limit 256 KB; prompt ≤ 30,000 characters and system instructions ≤ 10,000; provider calls time out after `PROVIDER_TIMEOUT_MS` and are cancelled if the browser disconnects; `/api/generate` and `/api` have separate per-IP rate limits; logs contain provider, model, status and duration only.

### Providers (`server/src/providers`)

```ts
interface AIProvider {
  id: string; name: string; envVar: string; models: ModelInfo[];
  isConfigured(): boolean;
  generate(req: { prompt; model; system?; params?; signal? }): Promise<{ text; model; usage?; applied?; notes? }>;
}
```

- `GeminiProvider` uses the Google Gen AI SDK.
- `OpenAICompatibleProvider` serves any `/chat/completions` API (OpenAI, Groq, OpenRouter, many gateways); a provider is just a config object.
- `AnthropicProvider` uses the Messages API (applies the required max-token default and drops top-p when temperature is set, reporting both).
- `http.ts` maps upstream failures to safe `ApiError`s; `modelList.ts` parses `*_MODELS` overrides.

**Adding a provider:** implement `AIProvider` (or add a config in `providers/index.ts` if it speaks `/chat/completions`), append it to `providers`, and add its key and model variables to `.env.example`. The status route, validation, model picker and error handling pick it up automatically. Add adapter tests against a fake server as in `server/test/providers.test.ts`.

## Testing

| Layer | Location | Tooling |
| --- | --- | --- |
| Client logic | `client/test/` | Vitest |
| API, validation, providers | `server/test/` | Vitest, real HTTP against fake upstream servers |
| Whole app in a browser | `e2e/` | Playwright against the built app, a fake provider (`e2e/fake-provider.mjs`), private ports and fake keys; includes axe-core accessibility scans |

## Design

Tokenised CSS (`styles.css`): neutral surfaces, one indigo accent for interaction, violet reserved for `{{variables}}`, teal only for Approach B. Light and dark themes are token sets selected by `data-theme` on `<html>` (set before first paint from `index.html`). Dark-mode text colors go through tokens (`--on-accent`, `--danger-text`, and so on) so contrast holds in both themes, which the accessibility tests verify.
