// A stand-in for an OpenAI-compatible service, used only by the browser tests.
// It answers /chat/completions, records every request, and misbehaves on demand so error paths can be tested:
//   FAIL500 in the prompt -> HTTP 500;  BADFORMAT / TRUNC / DROPVAR in a prompt being optimized -> unusable or altered replies.
import { createServer } from "node:http";

const port = Number(process.env.FAKE_PROVIDER_PORT || 4655);
let requests = [];
const json = (res, status, body) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };

createServer((req, res) => {
  let raw = ""; req.on("data", c => { raw += c; });
  req.on("end", () => {
    if (req.url === "/__requests") return json(res, 200, requests);
    if (req.url === "/__reset") { requests = []; return json(res, 200, {}); }
    const body = raw ? JSON.parse(raw) : {};
    requests.push({ url: req.url, auth: req.headers.authorization, body });
    const messages = body.messages ?? [];
    const sys = messages.find(m => m.role === "system")?.content ?? "";
    const user = messages.at(-1)?.content ?? "";
    const ok = text => json(res, 200, { choices: [{ message: { content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 11, completion_tokens: 22, total_tokens: 33 } });
    if (user.includes("FAIL500")) return json(res, 500, {});
    setTimeout(() => {
      if (sys.includes("expert prompt engineer")) {
        const orig = user.match(/<prompt_to_improve>\n([\s\S]*?)\n<\/prompt_to_improve>/)?.[1] ?? "";
        if (orig.includes("BADFORMAT")) return ok("Sure, here is a better prompt: be nice.");
        if (orig.includes("TRUNC")) return ok("<improved_prompt>\nThis got cut o");
        if (orig.includes("DROPVAR")) return ok("<improved_prompt>\nImproved DROPVAR text with {{other}}\n</improved_prompt>\n<changes>\n- Dropped the old variable\n</changes>");
        return ok(`<improved_prompt>\nIMPROVED: ${orig.replace(/\n/g, " ")}\nBe concise and give one example.\n</improved_prompt>\n<changes>\n- Added a conciseness requirement because the original left length open\n- Asked for one example to anchor the format\n</changes>`);
      }
      ok(`Answer from ${body.model}\n${sys ? `System seen: ${sys}\n` : ""}Prompt seen: ${user.split("\n")[0].slice(0, 70)}\nModel-specific line for ${body.model}`);
    }, 120);
  });
}).listen(port, "127.0.0.1");
