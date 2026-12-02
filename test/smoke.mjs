// Smoke test: drives the Worker's fetch handler directly on Node (no wrangler needed).
// Run: npm test
import worker from "../src/index.js";

let failed = 0;
function check(name, cond, extra = "") {
  const ok = Boolean(cond);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !extra ? "" : `\n      ${extra}`}`);
}

const get = (path, init) =>
  worker.fetch(new Request(`https://boomerang.hegi.dev${path}`, init));

// --- happy path ---
{
  const res = await get("/code?text=ABC123");
  const html = await res.text();
  check("200 on /code", res.status === 200, `got ${res.status}`);
  check("html content-type", res.headers.get("content-type")?.includes("text/html"));
  check("code is in the markup", html.includes(">ABC123</button>"));
  check("no-store (codes are not cached)", res.headers.get("cache-control") === "no-store");
  check("no referrer leak", res.headers.get("referrer-policy") === "no-referrer");
  check("title is the code", html.includes("<title>ABC123</title>"));
  check("self-contained (no external requests)", !/https?:\/\/(?!boomerang)/.test(html));

  const csp = res.headers.get("content-security-policy") ?? "";
  const nonce = csp.match(/'nonce-([\w-]+)'/)?.[1];
  check("CSP carries a nonce", Boolean(nonce), csp);
  check("no unsafe-inline", !csp.includes("unsafe-inline"), csp);
  check("script tag uses that nonce", nonce && html.includes(`<script nonce="${nonce}">`));
  check("style tag uses that nonce", nonce && html.includes(`<style nonce="${nonce}">`));
}

// --- nonce is per-request ---
{
  const a = (await get("/code?text=A")).headers.get("content-security-policy");
  const b = (await get("/code?text=A")).headers.get("content-security-policy");
  check("nonce differs between requests", a !== b);
}

// --- XSS / escaping ---
{
  const payload = `<img src=x onerror=alert(1)>"&'`;
  const html = await (await get(`/code?text=${encodeURIComponent(payload)}`)).text();
  check("no raw tag injected", !html.includes("<img"));
  check("payload survives only as escaped text", !html.includes(payload));
  check("payload is escaped", html.includes("&lt;img src=x onerror=alert(1)&gt;&quot;&amp;&#39;"));
  // The code lands in exactly two spots; neither can break out of its context.
  check("escaped in <title> too", html.includes("<title>&lt;img src=x"));
}

// --- unicode / spaces survive ---
{
  const html = await (await get("/code?text=" + encodeURIComponent("hé llo ✓"))).text();
  check("unicode + spaces preserved", html.includes(">hé llo ✓</button>"));
}

// --- empty / missing param ---
{
  const html = await (await get("/code")).text();
  check("empty state shown with no param", html.includes("Nothing to copy."));
  check("no copy button when empty", !html.includes('id="code"'));
  const html2 = await (await get("/code?text=")).text();
  check("empty state on blank text", html2.includes("Nothing to copy."));
}

// --- length cap ---
{
  const html = await (await get("/code?text=" + "x".repeat(900))).text();
  const shown = html.match(/<button id="code"[^>]*>(x+)<\/button>/)?.[1].length ?? 0;
  check("long text capped at 512", shown === 512, `rendered ${shown}`);
}

// --- sizing ---
{
  const page = async (t) => (await (await get("/code?text=" + encodeURIComponent(t))).text());
  const short = await page("ABC123");
  check("char count drives sizing", short.includes("#code { --n: 6; }"));
  check("short code is single-line fit", short.includes('class="fit"'));
  const long = await page("x".repeat(60));
  check("long code switches to wrap", long.includes('class="wrap"'));
  check("wrap boundary is exclusive", (await page("x".repeat(28))).includes('class="fit"'));
}

// --- routing ---
{
  check("/ serves the page too", (await get("/")).status === 200);
  check("trailing slash ok", (await get("/code/?text=A")).status === 200);
  check("unknown path 404s", (await get("/nope")).status === 404);
  check("favicon 204s", (await get("/favicon.ico")).status === 204);
  check("POST 405s", (await get("/code?text=A", { method: "POST" })).status === 405);
  const head = await get("/code?text=A", { method: "HEAD" });
  check("HEAD has no body", head.status === 200 && (await head.text()) === "");
}

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
