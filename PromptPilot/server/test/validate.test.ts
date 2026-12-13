import { describe, expect, it } from "vitest";
import { createRegistry } from "../src/providers/index.js";
import { ApiError } from "../src/lib/errors.js";
import { parseGenerateBody, parseParams } from "../src/lib/validate.js";
import { fakeProvider } from "./helpers.js";

const reg = createRegistry([fakeProvider()]);
const fail = (fn: () => unknown) => { try { fn(); } catch (e) { return e as ApiError; } throw new Error("expected throw"); };

describe("parseParams", () => {
  it("accepts valid values and empty input", () => {
    expect(parseParams(undefined)).toEqual({});
    expect(parseParams({ temperature: 0, topP: 1, maxOutputTokens: 100 })).toEqual({ temperature: 0, topP: 1, maxOutputTokens: 100 });
  });
  it.each([
    [{ temperature: 3 }], [{ temperature: "hot" }], [{ topP: 1.5 }], [{ maxOutputTokens: 0 }], [{ maxOutputTokens: 1.5 }], [{ maxOutputTokens: 70000 }], ["x"], [[1]]
  ])("rejects %j", bad => { expect(fail(() => parseParams(bad)).code).toBe("invalid_request"); });
});

describe("parseGenerateBody", () => {
  it("resolves the provider from the model", () => {
    const v = parseGenerateBody({ prompt: "hi", model: "fake-2" }, reg);
    expect(v.provider.id).toBe("fake"); expect(v.model).toBe("fake-2");
  });
  it("defaults to the provider's first model", () => {
    expect(parseGenerateBody({ prompt: "hi" }, reg).model).toBe("fake-1");
  });
  it("trims blank system instructions to undefined and keeps real ones", () => {
    expect(parseGenerateBody({ prompt: "hi", system: "   " }, reg).system).toBeUndefined();
    expect(parseGenerateBody({ prompt: "hi", system: "Be brief." }, reg).system).toBe("Be brief.");
  });
  it("rejects missing, blank and non-string prompts", () => {
    for (const body of [{}, { prompt: "  " }, { prompt: 5 }, null, "x", []]) expect(fail(() => parseGenerateBody(body, reg)).status).toBe(400);
  });
  it("enforces size limits with 413", () => {
    expect(fail(() => parseGenerateBody({ prompt: "x".repeat(30_001) }, reg)).status).toBe(413);
    expect(fail(() => parseGenerateBody({ prompt: "x", system: "y".repeat(10_001) }, reg)).status).toBe(413);
  });
  it("rejects unknown models and providers", () => {
    expect(fail(() => parseGenerateBody({ prompt: "x", model: "nope" }, reg)).code).toBe("unknown_model");
    expect(fail(() => parseGenerateBody({ prompt: "x", provider: "nope" }, reg)).code).toBe("unknown_provider");
    expect(fail(() => parseGenerateBody({ prompt: "x", provider: "fake", model: "other" }, reg)).code).toBe("unknown_model");
  });
  it("refuses an unconfigured provider and names the env var", () => {
    const r = createRegistry([fakeProvider({ isConfigured: () => false })]);
    const e = fail(() => parseGenerateBody({ prompt: "x", model: "fake-1" }, r));
    expect(e.code).toBe("provider_not_configured"); expect(e.status).toBe(503); expect(e.message).toContain("FAKE_KEY");
  });
  it("a forced provider overrides the body", () => {
    expect(fail(() => parseGenerateBody({ prompt: "x", provider: "fake" }, reg, "other")).code).toBe("unknown_provider");
  });
});
