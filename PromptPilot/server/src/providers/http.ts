import { ApiError, fromUpstream } from "../lib/errors.js";

/** POSTs JSON and returns the parsed body. Upstream failures become client-safe ApiErrors; response bodies of failures are discarded, never forwarded. */
export async function postJson(providerName: string, url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal });
  } catch (err) {
    throw fromUpstream(providerName, err);
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    const err = fromUpstream(providerName, { status: res.status });
    const retry = Number(res.headers.get("retry-after"));
    if (err.code === "provider_rate_limited" && Number.isFinite(retry) && retry > 0) err.retryAfterSec = Math.min(Math.ceil(retry), 3600);
    throw err;
  }
  try {
    return await res.json();
  } catch {
    throw new ApiError(502, "provider_error", `${providerName} returned a response PromptPilot could not read.`);
  }
}
