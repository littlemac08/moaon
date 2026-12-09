import { createServer } from "node:http";
import { Readable } from "node:stream";
import { appOrigin } from "../server/account/auth.mjs";
import { handleAccountRequest } from "../server/account/handler.mjs";
import { openDatabase } from "../server/db/database.mjs";

const origin = appOrigin(process.env.MOAON_APP_ORIGIN ?? "http://localhost:3000");
const portText = process.env.MOAON_ACCOUNT_PORT ?? "43125";
const port = Number(portText);
if (!/^\d+$/.test(portText) || port < 1 || port > 65535) throw new Error("MOAON_ACCOUNT_PORT must be 1–65535.");
const db = openDatabase();
const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, async (incoming, outgoing) => {
  try {
    if (!incoming.url?.startsWith("/") || incoming.url.startsWith("//")) {
      outgoing.writeHead(400).end();
      return;
    }
    const headers = new Headers();
    for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
      headers.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
    }
    const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
    const request = new Request(origin + incoming.url, {
      method: incoming.method, headers,
      ...(hasBody ? { body: Readable.toWeb(incoming), duplex: "half" } : {}),
    });
    const response = await handleAccountRequest(request, { db, origin });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    if (!outgoing.headersSent) outgoing.writeHead(400, { "Cache-Control": "no-store" });
    outgoing.end();
  }
});
server.maxConnections = 128;
server.on("error", error => {
  console.error(`Account server failed: ${error.code}`);
  db.close();
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  console.log(`Moaon account API: http://127.0.0.1:${port} (web origin ${origin})`);
});
function stop() {
  server.close(() => db.close());
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
