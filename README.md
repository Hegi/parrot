# boomerang

One page, one trick: `boomerang.hegi.dev/code?text=ABC123` shows **ABC123** big in
the middle of the screen, and tapping it copies the code to the clipboard.

No database, no storage, no accounts, no analytics. The code only ever exists in
the URL and in the HTML response that URL produces.

## How it works

A single Cloudflare Worker (`src/index.js`) reads the `text` query parameter and
returns one self-contained HTML page — no external fonts, scripts, or images, so
it renders instantly on a phone with bad signal.

Routes:

| Path | Behaviour |
| --- | --- |
| `/code?text=ABC123` | the code, big, tap to copy |
| `/code` (no `text`) | a short "nothing to copy" hint |
| `/` | same as `/code` |
| anything else | 404 |

Details worth knowing:

- **Escaping.** The code is HTML-escaped before it goes into the page, so a code
  containing `<script>` renders as text instead of running.
- **Content-Security-Policy.** Each response gets a fresh random nonce; only the
  page's own `<style>`/`<script>` may run, and nothing may be loaded from
  elsewhere. No `unsafe-inline`.
- **`Cache-Control: no-store` and `Referrer-Policy: no-referrer`.** A code may be
  a one-time password, so it is never cached and never leaks into the referrer
  header of a later click.
- **Sizing.** The character count is passed to CSS as `--n`, and the font size is
  computed from the available width, so a 6-character code fills the screen and a
  28-character one still fits on one line. Longer than 28 characters wraps.
- **Copying.** `navigator.clipboard.writeText()` with a hidden-textarea fallback
  for older mobile browsers. If both fail, the hint says "press and hold" instead
  of claiming success.
- **Easter egg.** A faint boomerang spins past the background every 15-35
  seconds. Disabled under `prefers-reduced-motion`, and paused while the tab is
  in the background.

## Develop

```sh
npm install
npm test          # smoke tests: escaping, headers, routing, sizing
npm run dev       # wrangler dev -> http://127.0.0.1:8787
```

`node tools/preview.mjs 8787` serves the same Worker through plain Node if you
want a preview without wrangler.

## Deploy

`wrangler.jsonc` claims `boomerang.hegi.dev` as a Worker **custom domain**, which
makes Cloudflare create the DNS record and certificate on first deploy. The
`hegi.dev` zone must live in the Cloudflare account you log in as.

```sh
npx wrangler login     # or: export CLOUDFLARE_API_TOKEN=...
npx wrangler deploy
```

Then check it:

```sh
curl -s "https://boomerang.hegi.dev/code?text=ABC123" | grep -o '>ABC123<'
```

Rollback is `npx wrangler rollback`, or `npx wrangler delete` to remove the
Worker and its custom domain entirely.

### API token scope

If you prefer a scoped token over `wrangler login`, it needs:
*Account → Workers Scripts → Edit* and *Zone → Workers Routes → Edit* plus
*Zone → DNS → Edit* on `hegi.dev` (the DNS right is what lets the custom domain
create its own record).
