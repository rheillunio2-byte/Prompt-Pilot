# PromptPilot API

Express + TypeScript service that holds provider API keys and forwards generation requests. It stores no user data.

- Configure with `server/.env` (copy `server/.env.example`). Every setting is documented there.
- Run from `PromptPilot/` with `npm run dev` (development) or `npm run build && npm start`.
- Listens on `127.0.0.1:3001` by default. **The API has no authentication**, so keep it on localhost, or put authentication in front of it before setting `HOST` to anything else.
- `GET /api/health`, `GET /api/status` (providers and whether each has a key), `POST /api/generate`. See `docs/ARCHITECTURE.md` for the request, response and error shapes.
- Tests: `npm test --workspace server`.
