import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { DatabaseSync } from "node:sqlite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const development = process.env.NODE_ENV === "development";
const loopback = (host: string) => host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]";
let db: DatabaseSync | undefined;

function webOrigin(request: Request) {
  if (process.env.MOAON_APP_ORIGIN) return new URL(process.env.MOAON_APP_ORIGIN).origin;
  // During local development Next may normalize request.url to localhost even
  // when the browser opened a named *.localhost preview.
  if (development) {
    const host = request.headers.get("host") ?? "";
    const url = new URL("http://" + host);
    if (loopback(url.hostname) && url.host === host && !url.username && !url.password) return url.origin;
  }
  throw new Error("Missing public origin");
}

async function proxyToDot(request: Request, origin: string, upstream: URL) {
  if (upstream.origin === origin || upstream.username || upstream.password || upstream.pathname !== "/" ||
      upstream.search || upstream.hash || !(upstream.protocol === "https:" || (upstream.protocol === "http:" && loopback(upstream.hostname)))) {
    throw new Error("Invalid account server origin");
  }
  const headers = new Headers();
  for (const key of ["origin", "content-type", "content-length", "x-moaon-account", "sec-fetch-site"]) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }
  const cookieName = origin.startsWith("https:") ? "__Host-moaon-session=" : "moaon-session=";
  const cookies = request.headers.get("cookie")?.split(";").map(c => c.trim()).filter(c => c.startsWith(cookieName));
  if (cookies?.length) headers.set("cookie", cookies.join("; "));
  const init: RequestInit & { duplex?: "half" } = {
    method: request.method, headers, cache: "no-store", redirect: "error", signal: request.signal,
    ...(request.body ? { body: request.body, duplex: "half" as const } : {}),
  };
  const result = await fetch(new URL(new URL(request.url).pathname, upstream), init);
  const forwarded = new Headers({ "content-type": "application/json", "cache-control": "private, no-store" });
  const sessionCookie = result.headers.get("set-cookie");
  if (sessionCookie?.startsWith(cookieName)) forwarded.set("set-cookie", sessionCookie);
  return new Response(result.body, { status: result.status, headers: forwarded });
}

async function dispatch(request: Request) {
  try {
    const origin = webOrigin(request);
    if (process.env.MOAON_ACCOUNT_UPSTREAM) {
      return await proxyToDot(request, origin, new URL(process.env.MOAON_ACCOUNT_UPSTREAM));
    }
    const path = process.env.MOAON_DB_PATH || (development && join(process.cwd(), ".moaon-data", "development.sqlite"));
    if (!path) throw new Error("Account database is not configured");
    // Load from the deployed server directory so migration files remain next to the module.
    const load = (relative: string) => import(/* webpackIgnore: true */ pathToFileURL(join(process.cwd(), "server", relative)).href);
    if (!db) {
      const { openDatabase } = await load("db/database.mjs");
      db ??= openDatabase(path);
    }
    const { handleAccountRequest } = await load("account/handler.mjs");
    return await handleAccountRequest(request, { db, origin });
  } catch {
    return Response.json({ error: "계정 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}

export { dispatch as GET, dispatch as POST, dispatch as PUT };
