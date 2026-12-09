import { createServer } from "node:http";
import { databaseStatus } from "../server/db/database.mjs";

const configuredPort = process.env.MOAON_DB_PORT ?? "43124";
const port = Number(configuredPort);
if (!/^\d+$/.test(configuredPort) || port < 1 || port > 65535) {
  console.error("MOAON_DB_PORT must be an integer from 1 to 65535.");
  process.exit(1);
}

const server = createServer((request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.url !== "/healthz") {
    response.writeHead(404).end();
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }

  let ready = false;
  try {
    ready = databaseStatus().ready;
  } catch {
    // An absent, inaccessible or unrecognized database is unavailable.
  }
  response.writeHead(ready ? 200 : 503, { "Content-Type": "application/json" });
  response.end(request.method === "HEAD" ? undefined : JSON.stringify({ ready }));
});

server.on("error", error => {
  console.error(`SQLite readiness server failed: ${error.code}`);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  console.log(`SQLite readiness: http://127.0.0.1:${port}/healthz`);
});
function stop() {
  server.close();
  server.closeAllConnections();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
