// Local preview WITHOUT wrangler: adapts the Worker to Node's http server.
// Only for eyeballing the page in a browser — `wrangler dev` is the real thing.
// Run: node tools/preview.mjs [port]
import { createServer } from "node:http";
import worker from "../src/index.js";

const port = Number(process.argv[2] ?? 8787);

createServer(async (req, res) => {
  const request = new Request(`http://${req.headers.host ?? "localhost"}${req.url}`, {
    method: req.method,
  });
  const out = await worker.fetch(request);
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(Buffer.from(await out.arrayBuffer()));
}).listen(port, "127.0.0.1", () => {
  console.log(`preview: http://127.0.0.1:${port}/code?text=ABC123`);
});
