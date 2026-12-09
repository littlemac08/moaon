import {
  appOrigin, authenticate, httpError, presentedSession, purgeExpired,
  requireAccount, revokeSession, sessionCookie, sessionUser,
} from "./auth.mjs";
import { readLife, readWork, saveLife, saveWork } from "./records.mjs";

const routes = new Map([
  ["/api/account/session", ["GET"]],
  ["/api/account/register", ["POST"]], ["/api/account/login", ["POST"]], ["/api/account/logout", ["POST"]],
  ["/api/account/life", ["GET", "PUT"]], ["/api/account/work", ["GET", "POST"]],
]);
const lastCleanup = new WeakMap();

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: {
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", ...headers,
  } });
}

async function readJson(request, maxBytes) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw httpError(415, "JSON 형식으로 보내 주세요.");
  }
  if (Number(request.headers.get("content-length")) > maxBytes) throw httpError(413, "기록이 너무 커요.");
  const reader = request.body?.getReader();
  if (!reader) throw httpError(400, "요청 내용을 확인해 주세요.");
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        void reader.cancel().catch(() => {});
        throw httpError(413, "기록이 너무 커요.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks, length).toString("utf8"));
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch { /* Missing and malformed fields use the same request error. */ }
  throw httpError(400, "요청 내용을 확인해 주세요.");
}

export async function handleAccountRequest(request, { db, origin }) {
  try {
    const trustedOrigin = appOrigin(origin);
    const path = new URL(request.url).pathname;
    const allowed = routes.get(path);
    if (!allowed) return json({ error: "없는 경로예요." }, 404);
    if (!allowed.includes(request.method)) return json({ error: "지원하지 않는 요청이에요." }, 405, { Allow: allowed.join(", ") });

    const source = request.headers.get("origin");
    if ((request.method !== "GET" || source !== null) && source !== trustedOrigin) {
      throw httpError(403, "모아온 웹에서 다시 시도해 주세요.");
    }
    if (request.headers.get("sec-fetch-site") === "cross-site") throw httpError(403, "모아온 웹에서 다시 시도해 주세요.");
    if (Date.now() - (lastCleanup.get(db) ?? 0) >= 15 * 60_000) {
      purgeExpired(db);
      lastCleanup.set(db, Date.now());
    }
    const tokenHash = presentedSession(request.headers.get("cookie") ?? "", trustedOrigin);
    if (path === "/api/account/session") return json({ user: sessionUser(db, tokenHash) });
    if (path === "/api/account/register" || path === "/api/account/login") {
      const body = await readJson(request, 4096);
      const action = path.slice("/api/account/".length);
      const { user, token } = await authenticate(db, action, body, tokenHash);
      return json({ user }, action === "register" ? 201 : 200, { "Set-Cookie": sessionCookie(trustedOrigin, token) });
    }

    const expectedId = request.headers.get("x-moaon-account");
    const user = requireAccount(db, tokenHash, expectedId);
    if (path === "/api/account/logout") {
      revokeSession(db, tokenHash);
      return json({ user: null }, 200, { "Set-Cookie": sessionCookie(trustedOrigin, null) });
    }
    const life = path === "/api/account/life";
    if (request.method === "GET") return json(life ? readLife(db, user.id) : readWork(db, user.id));
    const body = await readJson(request, 8 * 1024 * 1024);
    // Receiving the upload yields to other requests, including logout or an account switch.
    requireAccount(db, tokenHash, expectedId);
    return json(life ? saveLife(db, user.id, body) : saveWork(db, user.id, body));
  } catch (error) {
    if ([400, 401, 403, 409, 413, 415, 422, 429].includes(error.status)) {
      return json({ error: error.message, ...(error.code ? { code: error.code } : {}) }, error.status);
    }
    return json({ error: "계정 저장소에 연결할 수 없어요. 잠시 후 다시 시도해 주세요." }, 503);
  }
}
