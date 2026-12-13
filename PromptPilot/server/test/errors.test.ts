import { describe, expect, it } from "vitest";
import { ApiError, fromUpstream } from "../src/lib/errors.js";

describe("fromUpstream", () => {
  const map = (e: unknown) => fromUpstream("Prov", e);
  it("maps auth failures", () => { expect(map({ status: 401 }).code).toBe("provider_auth"); expect(map({ status: 403 }).code).toBe("provider_auth"); });
  it("maps rate limits to 429 with a retry hint", () => { const e = map({ status: 429 }); expect(e.status).toBe(429); expect(e.retryAfterSec).toBeGreaterThan(0); });
  it("maps timeouts", () => { expect(map({ name: "TimeoutError" }).code).toBe("provider_timeout"); expect(map({ status: 504 }).status).toBe(504); });
  it("maps abort to cancelled", () => { expect(map({ name: "AbortError" }).code).toBe("cancelled"); });
  it("maps 5xx and 4xx", () => { expect(map({ status: 503 }).code).toBe("provider_unavailable"); expect(map({ status: 404 }).code).toBe("provider_error"); });
  it("never leaks the raw upstream message", () => {
    const e = map(Object.assign(new Error("secret sk-123 in payload"), { status: 400 }));
    expect(e.message).not.toContain("sk-123");
  });
  it("passes ApiError through and handles junk", () => {
    const own = new ApiError(400, "invalid_request", "x"); expect(map(own)).toBe(own);
    expect(map(null).code).toBe("provider_error"); expect(map("str").code).toBe("provider_error");
  });
});
