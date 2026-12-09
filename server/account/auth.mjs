import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(scrypt);
const sessionSeconds = 30 * 24 * 60 * 60;
const issuer = "moaon-password";
const hashOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummySalt = randomBytes(16);
const dummyHash = randomBytes(64);
let activeDerivations = 0;

export function httpError(status, message, code) {
  return Object.assign(new Error(message), { status, code });
}

export function appOrigin(input) {
  let url;
  try { url = new URL(input); } catch { throw new Error("Set MOAON_APP_ORIGIN to the web app's origin."); }
  const local = url.hostname === "localhost" || url.hostname.endsWith(".localhost") ||
    url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && local)) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("MOAON_APP_ORIGIN must be an HTTPS origin, or HTTP on localhost.");
  }
  return url.origin;
}

export function sessionCookie(origin, token) {
  const secure = origin.startsWith("https:");
  const name = secure ? "__Host-moaon-session" : "moaon-session";
  return `${name}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? sessionSeconds : 0}${secure ? "; Secure" : ""}`;
}

function digest(input) {
  return createHash("sha256").update(input).digest("hex");
}

export function presentedSession(cookieHeader = "", origin) {
  const name = origin.startsWith("https:") ? "__Host-moaon-session=" : "moaon-session=";
  const cookies = cookieHeader.split(";").map(item => item.trim()).filter(item => item.startsWith(name));
  if (cookies.length !== 1) return null;
  const token = cookies[0].slice(name.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? digest(token) : null;
}

export function sessionUser(db, tokenHash) {
  if (!tokenHash) return null;
  return db.prepare(`SELECT s.user_id AS id, i.subject AS email FROM account_sessions s
    JOIN auth_identities i ON i.user_id=s.user_id AND i.issuer=?
    WHERE s.token_hash=? AND s.expires_at_ms>?`).get(issuer, tokenHash, Date.now()) ?? null;
}

export function requireAccount(db, tokenHash, expectedId) {
  const user = sessionUser(db, tokenHash);
  if (!user) throw httpError(401, "다시 로그인해 주세요.");
  if (expectedId !== user.id) throw httpError(409, "로그인 계정이 변경됐어요.", "account_changed");
  return user;
}

export function revokeSession(db, tokenHash) {
  if (tokenHash) db.prepare("DELETE FROM account_sessions WHERE token_hash=?").run(tokenHash);
}

export function purgeExpired(db) {
  const now = Date.now();
  db.prepare("DELETE FROM account_sessions WHERE expires_at_ms<=?").run(now);
  db.prepare("DELETE FROM account_auth_limits WHERE expires_at_ms<=?").run(now);
}

function countAttempt(db, bucket, limit, windowMs, now) {
  const row = db.prepare(`INSERT INTO account_auth_limits(bucket, attempts, expires_at_ms) VALUES (?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET
      attempts=CASE WHEN expires_at_ms<=? THEN 1 ELSE attempts+1 END,
      expires_at_ms=CASE WHEN expires_at_ms<=? THEN excluded.expires_at_ms ELSE expires_at_ms END
    WHERE expires_at_ms<=? OR attempts<? RETURNING attempts`).get(bucket, now + windowMs, now, now, now, limit);
  if (!row) throw httpError(429, "잠시 후 다시 시도해 주세요.");
}

export async function authenticate(db, action, body, priorSession) {
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@\u0000-\u001f\u007f]+@[^\s@\u0000-\u001f\u007f]+\.[^\s@\u0000-\u001f\u007f]+$/u.test(email)) {
    throw httpError(400, "이메일 주소를 확인해 주세요.");
  }
  const password = body.password;
  if (typeof password !== "string" || !password.length || [...password].length > 128 ||
      (action === "register" && [...password].length < 12)) {
    throw httpError(400, "비밀번호는 12~128자로 입력해 주세요.");
  }
  const now = Date.now();
  if (activeDerivations >= 4) throw httpError(429, "잠시 후 다시 시도해 주세요.");
  const emailBucket = action + ":" + digest(email);
  countAttempt(db, "total:" + action, action === "register" ? 20 : 120, 60_000, now);
  countAttempt(db, emailBucket, 12, 15 * 60_000, now);

  const existing = db.prepare(`SELECT i.user_id AS id, p.salt, p.password_hash FROM auth_identities i
    JOIN account_passwords p ON i.user_id=p.user_id WHERE i.issuer=? AND i.subject=?`).get(issuer, email);
  const registering = action === "register";
  const salt = registering ? randomBytes(16) : existing?.salt ?? dummySalt;
  activeDerivations++;
  let hash;
  try {
    hash = await deriveKey(password, salt, 64, hashOptions);
  } finally {
    activeDerivations--;
  }
  if (!registering && (!timingSafeEqual(hash, existing?.password_hash ?? dummyHash) || !existing)) {
    throw httpError(401, "이메일 또는 비밀번호를 확인해 주세요.");
  }

  const user = { id: registering ? randomUUID() : existing.id, email };
  const token = randomBytes(32).toString("base64url");
  db.exec("BEGIN IMMEDIATE");
  try {
    if (registering) {
      if (db.prepare("SELECT 1 FROM auth_identities WHERE issuer=? AND subject=?").get(issuer, email)) {
        throw httpError(409, "이 이메일로 계정을 만들 수 없어요.");
      }
      db.prepare("INSERT INTO users(id) VALUES (?)").run(user.id);
      db.prepare("INSERT INTO auth_identities(issuer,subject,user_id) VALUES (?,?,?)").run(issuer, email, user.id);
      db.prepare("INSERT INTO account_passwords(user_id,salt,password_hash) VALUES (?,?,?)").run(user.id, salt, hash);
    }
    revokeSession(db, priorSession);
    db.prepare("INSERT INTO account_sessions(token_hash,user_id,expires_at_ms) VALUES (?,?,?)")
      .run(digest(token), user.id, Date.now() + sessionSeconds * 1000);
    db.prepare("DELETE FROM account_auth_limits WHERE bucket=?").run(emailBucket);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { user, token };
}
