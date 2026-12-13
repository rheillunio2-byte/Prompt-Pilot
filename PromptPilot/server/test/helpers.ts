import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createApp, type AppOptions } from "../src/app.js";
import { createRegistry } from "../src/providers/index.js";
import type { AIProvider, GenerationRequest, GenerationResponse } from "../src/providers/types.js";

export function fakeProvider(over: Partial<AIProvider> & { generate?: (r: GenerationRequest) => Promise<GenerationResponse> } = {}): AIProvider {
  return {
    id: "fake", name: "Fake AI", envVar: "FAKE_KEY", models: [{ id: "fake-1", label: "Fake 1" }, { id: "fake-2", label: "Fake 2" }],
    isConfigured: () => true,
    generate: async r => ({ text: `echo:${r.prompt}`, model: r.model, usage: { totalTokens: 3 } }),
    ...over
  };
}

export async function start(providers: AIProvider[], opts: AppOptions = {}) {
  const logs: string[] = [];
  const app = createApp({ registry: createRegistry(providers), log: l => logs.push(l), rateLimit: { windowMs: 60_000, max: 1000 }, clientOrigins: ["http://localhost:5173"], ...opts });
  const server: Server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, raw = false) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: raw ? String(body) : JSON.stringify(body) });
  return { base, post, logs, close: () => new Promise<void>(r => server.close(() => r())) };
}
