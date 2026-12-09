"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { accountFetch } from "./account-client";
import { agentNames, groupWork, isWorkEvent, weeklyWorkReport, workDateKey, type Provider, type WorkEvent } from "../../lib/work-activity";

type Activity = { events: WorkEvent[]; registeredProviders: Provider[] };
type ConnectionState = "unpaired" | "loading" | "online" | "offline";
const emptyActivity: Activity = { events: [], registeredProviders: [] };
const legacyKey = "moaon-work-connection-v1";
const guestCache = "moaon-work-snapshot-v1";
const providers = Object.keys(agentNames) as Provider[];
const connectionHint = "이 컴퓨터에서 연결기가 실행 중인지, 실행 명령의 주소와 브라우저의 로컬 네트워크 권한을 확인해 주세요.";

function parseActivity(data: unknown): Activity | null {
  if (!data || typeof data !== "object" || !("events" in data) || !Array.isArray(data.events) || !data.events.every(isWorkEvent)) return null;
  const registered = "registeredProviders" in data && Array.isArray(data.registeredProviders) ? data.registeredProviders : [];
  return { events: data.events, registeredProviders: providers.filter(provider => registered.includes(provider)) };
}

async function readActivity(key: string, signal: AbortSignal): Promise<Activity> {
  const options: RequestInit & { targetAddressSpace: "loopback" } = {
    targetAddressSpace: "loopback",
    headers: { Authorization: "Bearer " + key }, cache: "no-store", credentials: "omit", redirect: "error", signal,
  };
  const response = await fetch("http://127.0.0.1:43123/work", options);
  if (response.status === 401) throw new Error("연결 키를 확인해 주세요.");
  if (!response.ok) throw new Error("연결기 응답을 확인해 주세요.");
  const activity = parseActivity(await response.json().catch(() => null));
  if (!activity) throw new Error("작업 기록의 형식을 확인할 수 없어요.");
  return activity;
}

function failureMessage(error: unknown) {
  return error instanceof TypeError || error instanceof DOMException ? connectionHint
    : error instanceof Error ? error.message : connectionHint;
}

export function useWorkConnection(enabled: boolean, owner?: string) {
  const keyName = owner ? legacyKey + ":" + owner : legacyKey;
  const cloudStamp = useRef(0);
  const completedUploads = useRef(0);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [cloudError, setCloudError] = useState("");
  const [cloudLoading, setCloudLoading] = useState(Boolean(owner));
  const applyRemote = useCallback((snapshot: Activity & { synced: number }) => {
    if (snapshot.synced < cloudStamp.current) return;
    cloudStamp.current = snapshot.synced;
    setSynced(snapshot.synced);
    setActivity(snapshot);
    setCloudError("");
  }, []);
  const [key, setKey] = useState("");
  const [state, setState] = useState<ConnectionState>("loading");
  const [activity, setActivity] = useState(emptyActivity);
  const [synced, setSynced] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [notice, setNotice] = useState("");
  const [pairError, setPairError] = useState("");
  const [pairing, setPairing] = useState(false);
  const [retry, setRetry] = useState(0);
  const keyRef = useRef("");
  const loaded = useRef(false);
  const pendingPair = useRef<AbortController | null>(null);
  const lastSnapshot = useRef("");

  const reset = useCallback((value: string) => {
    pendingPair.current?.abort();
    pendingPair.current = null;
    lastSnapshot.current = "";
    keyRef.current = value;
    setKey(value); setState(value ? "loading" : "unpaired");
    if (!owner) { setActivity(emptyActivity); setSynced(0); }
    setPairing(false); setPairError(""); setNotice("");
  }, [owner]);

  useEffect(() => {
    if (!enabled || loaded.current) return;
    loaded.current = true;
    let saved = "";
    try { saved = localStorage.getItem(keyName) || ""; } catch { /* Storage is optional. */ }
    reset(saved);
    if (owner || !saved) return;
    try {
      const snapshot = JSON.parse(localStorage.getItem(guestCache) || "null");
      const next = parseActivity(snapshot);
      if (next && Number.isFinite(snapshot.synced) && snapshot.synced > 0) {
        setActivity(next); setSynced(snapshot.synced);
      }
    } catch { /* Invalid caches can be replaced by the next successful sync. */ }
  }, [enabled, reset, owner, keyName]);

  useEffect(() => {
    const otherTab = (event: StorageEvent) => {
      if (!loaded.current || (event.key !== keyName && event.key !== null)) return;
      reset(event.newValue || "");
    };
    window.addEventListener("storage", otherTab);
    return () => { pendingPair.current?.abort(); window.removeEventListener("storage", otherTab); };
  }, [reset, keyName]);

  const commit = useCallback(async (next: Activity, signal: AbortSignal) => {
    const stamp = Date.now();
    const serialized = workDateKey(stamp) + ":" + JSON.stringify(next);
    if (serialized !== lastSnapshot.current) {
      if (owner) {
        try {
          const snapshot = await accountFetch<Activity & { synced: number }>("work", {
            method: "POST", accountId: owner, body: next, signal,
          });
          if (signal.aborted) return;
          completedUploads.current++;
          applyRemote(snapshot);
        } catch (error) {
          if (signal.aborted) throw error;
          throw new Error("계정에 Work 기록을 저장하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.");
        }
      } else {
        setActivity(next);
        try { localStorage.setItem(guestCache, JSON.stringify({ ...next, synced: stamp })); } catch { /* Keep session data. */ }
      }
      lastSnapshot.current = serialized;
    }
    if (!owner) setSynced(stamp);
    setState("online"); setNotice(""); setNow(stamp);
  }, [owner, applyRemote]);

  const refresh = useCallback(() => setRetry(n => n + 1), []);
  useEffect(() => {
    if (!owner || !enabled) return;
    const controller = new AbortController();
    let reading = false;
    async function load() {
      if (reading || document.hidden) return;
      reading = true;
      const generation = completedUploads.current;
      try {
        const data = await accountFetch<Activity & { synced: number }>("work", { accountId: owner, signal: controller.signal });
        if (!controller.signal.aborted && generation === completedUploads.current) applyRemote(data);
      } catch {
        if (!controller.signal.aborted) setCloudError("계정의 Work 기록을 불러오지 못했어요.");
      } finally { reading = false; if (!controller.signal.aborted) setCloudLoading(false); }
    }
    void load();
    const timer = setInterval(load, 60000);
    window.addEventListener("online", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("online", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [owner, enabled, retry, applyRemote]);
  useEffect(() => {
    if (!enabled) { pendingPair.current?.abort(); return; }
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 60000);
    return () => clearInterval(timer);
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !key) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController;
    async function poll() {
      if (!alive || document.hidden || key !== keyRef.current) return;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const next = await readActivity(key, controller.signal);
        if (alive && key === keyRef.current) await commit(next, controller.signal);
      } catch (error) {
        if (alive && key === keyRef.current) { setState("offline"); setNotice(failureMessage(error)); }
      } finally {
        clearTimeout(timeout);
        if (alive) timer = setTimeout(poll, 6000);
      }
    }
    const resume = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", resume);
    void poll();
    return () => { alive = false; clearTimeout(timer); controller?.abort(); document.removeEventListener("visibilitychange", resume); };
  }, [enabled, key, retry, commit, refresh]);

  const pair = useCallback(async (value: string) => {
    if (!mounted.current || !value || pendingPair.current) return;
    const controller = new AbortController();
    pendingPair.current = controller;
    const timeout = setTimeout(() => controller.abort(), 20000);
    setPairing(true); setPairError("");
    try {
      const next = await readActivity(value, controller.signal);
      if (controller.signal.aborted || pendingPair.current !== controller) return;
      lastSnapshot.current = "";
      await commit(next, controller.signal);
      if (controller.signal.aborted || pendingPair.current !== controller) return;
      keyRef.current = value;
      setKey(value);
      try { localStorage.setItem(keyName, value); } catch { /* Use the key in memory for this visit. */ }
    } catch (error) {
      if (pendingPair.current === controller) setPairError(failureMessage(error));
    } finally {
      clearTimeout(timeout);
      if (pendingPair.current === controller) { pendingPair.current = null; setPairing(false); }
    }
  }, [commit, keyName]);

  const pairFile = useCallback(async (file?: File) => {
    if (!file) return;
    if (!file.size || file.size > 2048) {
      setPairError("2KB 이하의 모아온 연결 파일을 선택해 주세요.");
      return;
    }
    let data: {kind?: unknown; origin?: unknown; key?: unknown} | null;
    try { data = JSON.parse(await file.text()); }
    catch { setPairError("모아온 연결 파일을 읽을 수 없어요."); return; }
    if (data?.kind !== "moaon-work-pair" || typeof data.key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(data.key)) {
      setPairError("올바른 모아온 연결 파일을 선택해 주세요.");
      return;
    }
    if (data.origin !== window.location.origin) {
      setPairError("현재 모아온 주소에서 만든 연결 파일을 선택해 주세요.");
      return;
    }
    await pair(data.key);
  }, [pair]);

  const disconnect = useCallback(() => {
    reset("");
    try { if (!owner) localStorage.removeItem(guestCache); localStorage.removeItem(keyName); } catch { /* The session is already disconnected. */ }
  }, [reset, keyName, owner]);

  const recordState: ConnectionState | "saved" = owner && state === "unpaired"
    ? (cloudError ? "offline" : synced > 0 ? "saved" : cloudLoading ? "loading" : "unpaired") : state;
  const runs = useMemo(() => groupWork(activity.events), [activity.events]);
  const currentWeek = useMemo(() => weeklyWorkReport(runs, "all", now), [runs, now]);
  const summary = useMemo(() => ({
    state: recordState, hasData: synced > 0, totalMs: currentWeek.total, requests: currentWeek.requests, tokens: currentWeek.tokens, synced,
    activeMs: currentWeek.active, activeDays: currentWeek.days.map(day => day.active),
    daysWithUnknownDuration: currentWeek.days.map(day => !day.durationKnown),
    daysWithPartialDuration: currentWeek.days.map(day => day.durationPartial),
    durationKnown: currentWeek.durationKnown, measuredRequests: currentWeek.measuredRequests,
    days: currentWeek.days.map(day => day.total),
  }), [recordState, synced, currentWeek]);
  return useMemo(() => ({
    state, recordState, cloud: Boolean(owner), cloudError, paired: Boolean(key), activity, runs, now, synced, currentWeek, summary, notice,
    pairing, pairError, pair, pairFile, refresh, disconnect,
  }), [state, recordState, owner, cloudError, key, activity, runs, now, synced, currentWeek, summary, notice, pairing, pairError, pair, pairFile, refresh, disconnect]);
}

export type WorkConnection = ReturnType<typeof useWorkConnection>;
