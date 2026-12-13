import "dotenv/config";
import { createApp } from "./app.js";

const port = Number(process.env.PORT || 3001);
// Localhost by default. The API has no login: anyone who can reach it can use your provider keys,
// so only set HOST=0.0.0.0 (or another address) behind something that authenticates people.
const host = process.env.HOST || "127.0.0.1";
const server = createApp().listen(port, host, () => {
  console.log(`PromptPilot API listening on http://${host === "0.0.0.0" ? "localhost" : host}:${port}`);
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") console.warn("Warning: the API is reachable from other machines and has no authentication.");
});

// Log only that something failed, never the error object: it can contain request or provider details.
process.on("unhandledRejection", () => { console.error("Unhandled promise rejection (details omitted)."); });
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
