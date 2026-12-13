export type ErrorCode =
  | "invalid_request" | "payload_too_large" | "unknown_model" | "unknown_provider"
  | "provider_not_configured" | "provider_auth" | "provider_rate_limited" | "provider_timeout"
  | "provider_unavailable" | "provider_error" | "rate_limited" | "not_found" | "cancelled" | "internal";

/** An error that is safe to show to the client: the message never contains secrets or upstream payloads. */
export class ApiError extends Error {
  constructor(public status: number, public code: ErrorCode, message: string, public retryAfterSec?: number) {
    super(message);
    this.name = "ApiError";
  }
}

/** Every error response has this shape. `error` is kept as a plain string for older clients. */
export type ErrorBody = { error: string; code: ErrorCode; retryAfterSec?: number };
export const toBody = (e: ApiError): ErrorBody => ({ error: e.message, code: e.code, ...(e.retryAfterSec ? { retryAfterSec: e.retryAfterSec } : {}) });

/** Maps an upstream HTTP status (or a thrown transport error) to a client-safe ApiError. Raw provider messages are never forwarded. */
export function fromUpstream(providerName: string, err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const e = err as { name?: string; status?: unknown; code?: unknown } | null;
  const name = e?.name ?? "";
  if (name === "TimeoutError") return new ApiError(504, "provider_timeout", `${providerName} did not respond in time. Try again or choose a faster model.`);
  if (name === "AbortError") return new ApiError(499, "cancelled", "The request was cancelled.");
  // fetch() rejects with a TypeError when the host can't be reached (DNS failure, refused connection, TLS error).
  if (err instanceof TypeError) return new ApiError(502, "provider_unavailable", `Could not reach ${providerName}. Check the server's network connection and base URL.`);
  const status = typeof e?.status === "number" ? e.status : undefined;
  if (status === 401 || status === 403) return new ApiError(502, "provider_auth", `${providerName} rejected the API key or this model isn't available to it. Check the key and its permissions on the server.`);
  if (status === 429) return new ApiError(429, "provider_rate_limited", `${providerName} rate limit or quota reached. Wait a moment or check your plan.`, 30);
  if (status === 408 || status === 504) return new ApiError(504, "provider_timeout", `${providerName} did not respond in time. Try again or choose a faster model.`);
  if (status !== undefined && status >= 500) return new ApiError(502, "provider_unavailable", `${providerName} is temporarily unavailable. Try again shortly.`);
  if (status === 400 || status === 404 || status === 422) return new ApiError(502, "provider_error", `${providerName} could not process this request. Check the model name and settings.`);
  return new ApiError(502, "provider_error", `${providerName} request failed.`);
}
