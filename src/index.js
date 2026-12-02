/**
 * boomerang — a one-trick page.
 *
 * GET /code?text=ABC123  ->  renders ABC123 big in the middle; tap it to copy.
 *
 * No storage, no state, no dependencies. The code never leaves the URL:
 * it is rendered into the HTML response and nothing is logged or persisted.
 */

const MAX_LEN = 512;

const ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escape for use inside HTML text/attribute content. */
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

/** Random base64url nonce for the CSP (no inline-unsafe needed). */
function makeNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// Codes longer than this stop being "one big line" and become a wrapped block.
const WRAP_OVER = 28;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed\n", {
        status: 405,
        headers: { allow: "GET, HEAD" },
      });
    }

    // Keep browsers from asking for an icon we don't have.
    if (path === "/favicon.ico") return new Response(null, { status: 204 });

    if (path !== "/" && path !== "/code") {
      return new Response("Not found\n", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    const raw = url.searchParams.get("text") ?? "";
    const text = raw.slice(0, MAX_LEN);
    const nonce = makeNonce();
    const body = render(text, nonce);

    return new Response(request.method === "HEAD" ? null : body, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        // The code may be a one-time secret: never cache it anywhere.
        "cache-control": "no-store",
        // Don't leak the code to anything the user clicks through to.
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "content-security-policy": [
          "default-src 'none'",
          `script-src 'nonce-${nonce}'`,
          `style-src 'nonce-${nonce}'`,
          "img-src data:",
          "base-uri 'none'",
          "form-action 'none'",
          "frame-ancestors 'none'",
        ].join("; "),
      },
    });
  },
};

function render(text, nonce) {
  const has = text.length > 0;
  const safe = escapeHtml(text);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0f1115">
<title>${has ? safe : "boomerang"}</title>
<style nonce="${nonce}">
  :root {
    --bg: #0f1115;
    --fg: #f2f4f8;
    --muted: #7d8694;
    --accent: #6ee7a8;
    --ring: #2a2f3a;
  }
  @media (prefers-color-scheme: light) {
    :root {
      --bg: #f6f7f9;
      --fg: #14171d;
      --muted: #6b7482;
      --accent: #0f9d58;
      --ring: #dfe3e9;
    }
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    background: var(--bg);
    color: var(--fg);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    display: grid;
    place-items: center;
    overflow: hidden;
    -webkit-tap-highlight-color: transparent;
  }
  /* soft vignette so the flat background has some depth */
  body::after {
    content: "";
    position: fixed;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(120% 80% at 50% 0%, transparent 40%, rgba(0,0,0,.28) 100%);
  }
  @media (prefers-color-scheme: light) {
    body::after { background: radial-gradient(120% 80% at 50% 0%, transparent 45%, rgba(0,0,0,.07) 100%); }
  }
  main {
    position: relative;
    z-index: 2;
    display: grid;
    justify-items: center;
    gap: 1.25rem;
    padding: 1rem;
    /* --avail is the width the code text actually gets: this box, minus its
       own padding (2rem) and the button's horizontal padding (1.5rem). */
    --box: min(92vw, 60rem);
    --avail: calc(var(--box) - 3.5rem);
    max-width: var(--box);
    text-align: center;
  }
  #code {
    appearance: none;
    border: 1px solid transparent;
    border-radius: 1rem;
    background: transparent;
    color: inherit;
    font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
    font-weight: 600;
    letter-spacing: .06em;
    line-height: 1.1;
    padding: .4rem .75rem;
    margin: 0;
    cursor: pointer;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    transition: transform .14s ease, border-color .2s ease, color .2s ease;
    /* Fit the code to the screen. A monospace glyph plus its letter-spacing is
       ~0.66em wide, so N chars need N*0.66em; 0.70 leaves a safety margin.
       Whichever of available width, viewport height or the hard cap is
       tightest wins. --n is the character count (set at the end of this sheet). */
    font-size: max(1rem, min(9rem, 24vh, calc(var(--avail) / (var(--n, 8) * 0.70))));
  }
  #code.wrap {
    font-size: clamp(1.05rem, 3.6vw, 2rem);
    letter-spacing: .02em;
    line-height: 1.35;
    text-align: left;
  }
  #code:hover { border-color: var(--ring); }
  #code:focus-visible { outline: none; border-color: var(--accent); }
  #code:active { transform: scale(.98); }
  body.copied #code { color: var(--accent); border-color: var(--accent); }
  .hint {
    margin: 0;
    min-height: 1.4em;
    font-size: clamp(.8rem, 2.6vw, .95rem);
    letter-spacing: .09em;
    text-transform: uppercase;
    color: var(--muted);
    transition: color .2s ease;
  }
  body.copied .hint { color: var(--accent); }
  .empty {
    font-size: clamp(1rem, 3.4vw, 1.25rem);
    color: var(--muted);
    line-height: 1.7;
    margin: 0;
  }
  .empty code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    color: var(--fg);
    background: color-mix(in srgb, var(--fg) 8%, transparent);
    padding: .15em .45em;
    border-radius: .4em;
    font-size: .95em;
  }
  /* --- easter egg: a boomerang occasionally zips past --- */
  #sky { position: fixed; inset: 0; z-index: 1; pointer-events: none; overflow: hidden; }
  .flight {
    position: absolute;
    top: 0; left: 0;
    will-change: transform;
    animation: fly linear forwards;
  }
  .flight svg { display: block; animation: spin .55s linear infinite; }
  .flight path { stroke: var(--muted); opacity: .32; }
  @keyframes fly {
    from { transform: translate(var(--x0), var(--y0)); }
    to   { transform: translate(var(--x1), var(--y1)); }
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    #sky { display: none; }
    #code, .hint { transition: none; }
  }
  /* Character count for the fit-to-screen sizing above. It lives here rather
     than in a style="" attribute because the CSP allows no inline styles. */
  #code { --n: ${text.length || 8}; }
</style>
</head>
<body>
<div id="sky" aria-hidden="true"></div>
<main>
${
  has
    ? `  <button id="code" class="${text.length > WRAP_OVER ? "wrap" : "fit"}" type="button" aria-describedby="hint">${safe}</button>
  <p class="hint" id="hint" role="status" aria-live="polite">Tap to copy</p>`
    : `  <p class="empty">Nothing to copy.<br>Add a code: <code>?text=ABC123</code></p>`
}
</main>
<script nonce="${nonce}">
(() => {
  "use strict";

  const btn = document.getElementById("code");
  if (btn) {
    const hint = document.getElementById("hint");
    const idle = "Tap to copy";
    let timer;

    async function copy() {
      const value = btn.textContent;
      let ok = false;
      try {
        await navigator.clipboard.writeText(value);
        ok = true;
      } catch (_) {
        // Fallback for insecure contexts / older mobile browsers.
        try {
          const ta = document.createElement("textarea");
          ta.value = value;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.top = "-1000px";
          document.body.appendChild(ta);
          ta.select();
          ta.setSelectionRange(0, value.length);
          ok = document.execCommand("copy");
          ta.remove();
        } catch (_) { ok = false; }
      }

      document.body.classList.toggle("copied", ok);
      hint.textContent = ok ? "Copied" : "Press and hold to copy";
      clearTimeout(timer);
      timer = setTimeout(() => {
        document.body.classList.remove("copied");
        hint.textContent = idle;
      }, 1600);
    }

    btn.addEventListener("click", copy);
  }

  // Easter egg: a boomerang arcs across the background now and then.
  const sky = document.getElementById("sky");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  if (sky && !still.matches) {
    const SVG = '<svg width="46" height="46" viewBox="0 0 46 46" fill="none">' +
      '<path d="M8 38C8 20 20 8 38 8" stroke-width="6" stroke-linecap="round"/></svg>';

    function throwOne() {
      const el = document.createElement("div");
      el.className = "flight";
      el.innerHTML = SVG;
      const h = window.innerHeight;
      const w = window.innerWidth;
      const rtl = Math.random() < 0.5;
      const y0 = 40 + Math.random() * (h - 120);
      const drift = (Math.random() - 0.5) * h * 0.35;
      el.style.setProperty("--x0", (rtl ? w + 80 : -80) + "px");
      el.style.setProperty("--x1", (rtl ? -80 : w + 80) + "px");
      el.style.setProperty("--y0", y0 + "px");
      el.style.setProperty("--y1", (y0 + drift) + "px");
      el.style.animationDuration = (2.6 + Math.random() * 1.8).toFixed(2) + "s";
      el.addEventListener("animationend", () => el.remove());
      sky.appendChild(el);
    }

    function schedule(min, max) {
      setTimeout(() => {
        if (!document.hidden) throwOne();
        schedule(14000, 34000);
      }, min + Math.random() * (max - min));
    }

    schedule(2500, 6000);
  }
})();
</script>
</body>
</html>
`;
}
