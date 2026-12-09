"use client";

import { CircleUserRound, X } from "lucide-react";
import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { accountFetch, AccountRequestError, sessionInvalidated, type AccountUser } from "./account-client";
import s from "./account.module.css";

type Flush = () => Promise<void>;
type AccountMode = "login" | "register";
type Account = { user: AccountUser | null; openAccount: (mode: AccountMode) => void; registerBeforeLogout: (flush: Flush) => () => void };
const Context = createContext<Account | null>(null);
const sessionMarker = "moaon-account-change-v1";
type Session = { user: AccountUser | null };

export function useAccount() {
  const account = useContext(Context);
  if (!account) throw new Error("AccountShell is required.");
  return account;
}

export function AccountButton({ className = "", showSignup = false }: { className?: string; showSignup?: boolean }) {
  const { user, openAccount } = useAccount();
  const label = user ? "내 계정" : "로그인";
  const button = <button type="button" className={s.trigger + " " + className} onClick={() => openAccount("login")}
    aria-label={label} title={label} aria-haspopup="dialog">
    <CircleUserRound size={18} aria-hidden="true" /><span>{label}</span>
  </button>;
  if (user || !showSignup) return button;
  return <div className={s.guestActions}>
    {button}
    <button type="button" className={s.signup} aria-haspopup="dialog" onClick={() => openAccount("register")}>이메일 가입</button>
  </div>;
}

function rememberSession(user: AccountUser | null, notify: boolean) {
  try {
    const state = user ? "member" : "guest";
    if (notify || localStorage.getItem(sessionMarker)?.split("/")[0] !== state) {
      localStorage.setItem(sessionMarker, state + "/" + Date.now());
    }
  } catch { /* The session itself lives in an HttpOnly cookie. */ }
}

function lastSessionWasPrivate() {
  try { return localStorage.getItem(sessionMarker)?.startsWith("member/"); }
  catch { return false; }
}

export function AccountShell({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AccountUser | null | undefined>(undefined);
  const [unavailable, setUnavailable] = useState(false);
  const [mode, setMode] = useState<AccountMode | null>(null);
  const identity = useRef<AccountUser | null | undefined>(undefined);
  const request = useRef(0);
  const flushes = useRef(new Set<Flush>());
  const channel = useRef<BroadcastChannel | null>(null);

  const apply = useCallback((next: AccountUser | null, notify = false) => {
    request.current++;
    identity.current = next;
    setUser(next);
    setUnavailable(false);
    rememberSession(next, notify);
    if (notify) channel.current?.postMessage("changed");
  }, []);

  const refresh = useCallback(async (conceal = false) => {
    const revision = ++request.current;
    if (conceal) { identity.current = undefined; setUser(undefined); setMode(null); }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const data = await accountFetch<Session>("session", { signal: controller.signal });
      if (revision === request.current) apply(data.user);
    } catch {
      if (revision !== request.current) return;
      setUnavailable(true);
      if (identity.current === undefined && !lastSessionWasPrivate()) {
        identity.current = null;
        setUser(null);
      }
    } finally { clearTimeout(timeout); }
  }, [apply]);

  useEffect(() => {
    const changed = () => { void refresh(true); };
    const invalid = (event: CustomEvent<string>) => {
      if (event.detail === identity.current?.id) changed();
    };
    const storage = (event: StorageEvent) => { if (event.key === sessionMarker || event.key === null) changed(); };
    const visible = () => { if (!document.hidden) void refresh(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) changed(); };
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel(sessionMarker);
      channel.current.onmessage = changed;
    }
    window.addEventListener(sessionInvalidated, invalid);
    window.addEventListener("storage", storage);
    window.addEventListener("online", visible);
    window.addEventListener("pageshow", restored);
    document.addEventListener("visibilitychange", visible);
    void refresh();
    const interval = setInterval(visible, 60_000);
    return () => {
      request.current++;
      channel.current?.close();
      channel.current = null;
      clearInterval(interval);
      window.removeEventListener(sessionInvalidated, invalid);
      window.removeEventListener("storage", storage);
      window.removeEventListener("online", visible);
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);

  const registerBeforeLogout = useCallback((flush: Flush) => {
    flushes.current.add(flush);
    return () => { flushes.current.delete(flush); };
  }, []);
  const value = useMemo(() => ({ user: user ?? null, openAccount: setMode, registerBeforeLogout }),
    [user, registerBeforeLogout]);
  const flush = () => Promise.all(Array.from(flushes.current, callback => callback()));

  if (user === undefined) return <main className={s.wait} aria-live="polite">
    <p>{unavailable ? "계정 서버에 연결할 수 없어요." : "모아온을 열고 있어요…"}</p>
    {unavailable && <button type="button" onClick={() => void refresh()}>다시 연결</button>}
  </main>;
  return <Context.Provider value={value}>
    <Fragment key={user?.id ?? "guest"}>{children}</Fragment>
    {mode && <AccountDialog key={"dialog-" + (user?.id ?? "guest")} mode={mode} onModeChange={setMode}
      user={user} unavailable={unavailable} onFlush={flush}
      onClose={() => setMode(null)} onChanged={next => { setMode(null); apply(next, true); }} />}
  </Context.Provider>;
}

function AccountDialog({ user, mode, onModeChange, unavailable, onClose, onChanged, onFlush }: {
  mode: AccountMode; onModeChange: (mode: AccountMode) => void;
  user: AccountUser | null; unavailable: boolean; onClose: () => void;
  onChanged: (user: AccountUser | null) => void; onFlush: () => Promise<unknown>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const register = mode === "register";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canDiscard, setCanDiscard] = useState(false);
  const submitting = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    const node = dialog.current;
    node?.showModal();
    return () => { active.current = false; node?.close(); };
  }, []);

  async function submit(event: FormEvent, discard = false) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true); setError(""); setCanDiscard(false);
    try {
      if (user && !discard) {
        try { await onFlush(); }
        catch {
          if (active.current) {
            setError("아직 저장하지 못한 변경이 있어요. 다시 시도하거나 이번 변경을 버리고 로그아웃할 수 있어요.");
            setCanDiscard(true);
          }
          return;
        }
      }
      const data = user
        ? await accountFetch<Session>("logout", { method: "POST", accountId: user.id, body: {} })
        : await accountFetch<Session>(register ? "register" : "login", { method: "POST", body: { email: email.trim(), password } });
      if (active.current) onChanged(data.user);
    } catch (err) {
      if (active.current) setError(err instanceof AccountRequestError ? err.message : "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally { submitting.current = false; if (active.current) setBusy(false); }
  }

  return <dialog ref={dialog} className={s.dialog} aria-labelledby="moaon-account-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id="moaon-account-title">{user ? "내 계정" : register ? "이메일 가입" : "이메일 로그인"}</h2>
      <button type="button" className={s.close} aria-label="닫기" disabled={busy} onClick={onClose}><X size={20} /></button></header>
    {user ? <div className={s.identity}><CircleUserRound size={26} /><strong>{user.email}</strong></div>
      : <p className={s.description}>{register ? "이메일과 비밀번호로 가입하면 바로 로그인돼요." : "가입한 이메일로 내 Life와 Work 기록을 이어서 보세요."}</p>}
    <form onSubmit={submit}>
      {!user && <>
        <label>이메일<input type="email" name="email" required maxLength={254} autoComplete="username"
          autoCapitalize="none" spellCheck={false} value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>비밀번호<input type="password" name="password" required autoComplete={register ? "new-password" : "current-password"}
          minLength={register ? 12 : undefined} aria-describedby={register ? "password-hint" : undefined}
          value={password} onChange={e => setPassword(e.target.value)} /></label>
        {register && <small id="password-hint">12~128자로 입력해 주세요.</small>}
      </>}
      {(error || unavailable) && <p role="alert" className={s.error}>{error || "계정 서버 연결을 확인해 주세요."}</p>}
      <button type="submit" className={s.primary} disabled={busy}>{busy ? "처리 중…" : user ? "로그아웃" : register ? "가입하고 시작하기" : "로그인"}</button>
    </form>
    {!user && <button type="button" className={s.switch} disabled={busy} onClick={() => {
      onModeChange(register ? "login" : "register"); setPassword(""); setError("");
    }}>{register ? "이미 가입했어요 · 로그인" : "처음이에요 · 이메일 가입"}</button>}
    {canDiscard && <button type="button" className={s.switch} disabled={busy}
      onClick={event => void submit(event, true)}>미저장 변경을 버리고 로그아웃</button>}
  </dialog>;
}
