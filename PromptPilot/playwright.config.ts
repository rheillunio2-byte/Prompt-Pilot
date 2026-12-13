import { defineConfig } from "@playwright/test";

// Everything runs on private ports with fake credentials and a fake AI provider, so these tests never reach a real provider
// and never collide with `npm run dev`. Build first: `npm run build` (the API server and the client are served from dist).
const API = 3101, WEB = 4273, FAKE = 4655;
const blank = { GEMINI_API_KEY: "", ANTHROPIC_API_KEY: "", GROQ_API_KEY: "", OPENROUTER_API_KEY: "" };

export default defineConfig({
  testDir: "e2e", timeout: 45_000, expect: { timeout: 8_000 }, fullyParallel: false, workers: 1, retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${WEB}`, acceptDownloads: true, viewport: { width: 1280, height: 900 }, trace: "retain-on-failure" },
  webServer: [
    { command: "node e2e/fake-provider.mjs", port: FAKE, env: { FAKE_PROVIDER_PORT: String(FAKE) }, reuseExistingServer: false },
    { command: "node server/dist/index.js", port: API, reuseExistingServer: false,
      env: { ...blank, PORT: String(API), OPENAI_API_KEY: "test-openai", OPENAI_BASE_URL: `http://127.0.0.1:${FAKE}`, CLIENT_ORIGIN: `http://localhost:${WEB}`, RATE_LIMIT_PER_MINUTE: "10000", API_RATE_LIMIT_PER_MINUTE: "10000" } },
    { command: `npm run preview --workspace client -- --port ${WEB} --strictPort`, port: WEB, reuseExistingServer: false, env: { PP_API_URL: `http://127.0.0.1:${API}` } }
  ]
});
