# Changelog

## 5.0.0

**AI providers and running prompts**
- Provider architecture: Gemini, OpenAI, Anthropic Claude, Groq and OpenRouter behind one adapter interface. A provider without a key is shown as "key missing" and its models can't be selected. Model lists and base URLs are configurable in `server/.env`.
- `POST /api/generate` (the old Gemini route still works) with system instructions, provider-aware validation, timeouts, cancellation when you press Stop, per-IP rate limits, safe error codes, and logs that never contain prompt text.
- Playground: system instructions and a "Settings used" view showing what was actually sent, including anything a provider changed. Failed runs are now recorded and counted.
- Compare Lab rebuilt: two approaches on one prompt or two separate prompts, per-side model, settings and system instructions, a metrics table (time, words, characters, tokens), a line-by-line difference, your own verdict and ratings, and saved comparison sessions. No automatic winner.
- New Prompt Optimizer: nine improvement goals, side-by-side original and improved prompt, explained changes, variable-change warnings, and a review step before anything is applied.

**Library, editor and history**
- Prompts gain a description, pin, archive, collections, per-variable descriptions and a run count. Search covers descriptions; new sorts for most used and recently used; 100-row paging.
- Editor: variable validation, optional structure helper, copy, duplicate, pin and archive from a menu, `Ctrl/Cmd+Enter` to open in Playground.
- Versions: named versions with notes, line-by-line comparison of any two versions, no duplicate snapshots, restore always keeps the current text as a version.
- Templates: 39 templates across 11 categories with descriptions, example uses and variable descriptions; search; customize before saving.

**Analytics and data**
- Analytics: date ranges (presets and custom), adaptive chart, failed executions, history span, and an explanation of what is recorded, calculated or unavailable.
- Data format 5 with a migration framework. Existing data is upgraded in place after a raw copy is kept; a workspace from a newer version opens read-only.
- Import validates every item, previews the result, detects duplicates and can be repeated safely. New "restore" mode replaces the workspace after downloading a copy and keeps an undo point. New Data & backup dialog with storage usage and backup age.

**Interface**
- Light, dark and match-system themes; command palette entries for theme and data tools.
- Fixed: the Flight Deck's active-tab underline was misplaced for every tab inside a group; the skip link changed the route instead of moving focus.
- Accessibility pass against axe-core in both themes (contrast, landmarks, heading order, names). No horizontal overflow on phone or tablet widths.

**Security and quality**
- The API now listens on `127.0.0.1` by default (`HOST` to change) and the client dev server is no longer exposed to the network. Added a general API rate limit, security headers and clean shutdown. Dependency advisory in `ws` resolved.
- Test suites: Vitest for client and server, Playwright browser tests (including axe-core accessibility, keyboard and responsive checks). `npm run test:all`.
- README, architecture notes and `.env.example` rewritten to match the code. Added `.gitignore` (the repository had none).

## 4.0.0

**Interface**
- New design system and component library (buttons, inputs, selects, dialogs, tooltips, tabs, badges, tables, empty states, skeletons, toasts, menus, context menus).
- Flight Deck rebuilt as a two-tier horizontal system: command bar plus grouped deck with a sliding active indicator; scrolls horizontally on small screens.
- Workspace switcher (rename workspace, backup actions), provider status popover driven by the server, profile menu, shortcuts dialog.
- Command palette now searches prompts and templates and supports keyboard navigation. Single-key shortcuts: `n`, `g` then `o/l/v/t/p/c/a`, `?`.

**Pages**
- Overview: real counts, recent activity built from actual edits and runs, recently edited and favorite prompts.
- Library: table and compact list views, search, category/tag/favorites filters, sorting, preview pane, row context menus, duplicate, confirmation before delete.
- Editor: full page (was a modal) with variable highlighting, word and character counts, tags, save status, `Ctrl/Cmd+S`, unsaved-changes guard.
- Playground: generation parameters, token usage, execution time, stop button, cancel-safe history, save experiment, draft persistence, run history.
- Compare Lab: independent A/B execution, per-side model and parameters, load instructions from any library prompt or version, one side can fail without losing the other, comparison summary and history.
- Versions: numbered versions per prompt, change summary (+/− lines), preview, in-place restore.
- Templates: 14 templates in 7 categories with preview.
- Analytics: only real data; timeline appears once activity spans two days.

**Server**
- `GET /api/status`, generation parameters, token usage in generate responses.

**Data changes and fixes**
- Prompts now store real timestamps (3.0 stored text like "Just now"); existing data is migrated automatically on first load. The category "Development" is renamed "Programming".
- Backup import re-links imported versions and runs to the imported prompts (3.0 left them orphaned). Backups are written as version 4 and 3.0 backups still import.
- Versions are only created when the title, text or category actually changes.
- Variables are validated before running; Playground no longer sends `[name]` placeholders.
- Experiment history keeps the latest 100 runs (was 50) plus any runs you save.
- The 3.0 seed prompts contained a literal `\n`; this is corrected.
