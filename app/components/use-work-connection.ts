"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { agentNames, groupWork, isWorkEvent, weeklyWorkReport, workDateKey, type Provider, type WorkEvent } from "../../lib/work-activity";

type Activity = { events: WorkEvent[]; registeredProviders: Provider[] };
type ConnectionState = "unpaired" | "loading" | "online" | "offline";
const emptyActivity: Activity = { events: [], registeredProviders: [] };
const keyName = "moaon-work-connection-v1";
const cacheName = "moaon-work-snapshot-v1";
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

export function useWorkConnection(enabled: boolean) {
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
    setKey(value); setState(value ? "loading" : "unpaired"); setActivity(emptyActivity);
    setSynced(0); setPairing(false); setPairError(""); setNotice("");
  }, []);

  useEffect(() => {
    if (!enabled || loaded.current) return;
    loaded.current = true;
    let saved = "";
    try { saved = localStorage.getItem(keyName) || ""; } catch { /* Storage is optional. */ }
    reset(saved);
    if (!saved) return;
    try {
      const snapshot = JSON.parse(localStorage.getItem(cacheName) || "null");
      const next = parseActivity(snapshot);
      if (next && Number.isFinite(snapshot.synced) && snapshot.synced > 0) {
        setActivity(next); setSynced(snapshot.synced);
      }
    } catch { /* Invalid caches can be replaced by the next successful sync. */ }
  }, [enabled, reset]);

  useEffect(() => {
    const otherTab = (event: StorageEvent) => {
      if (!loaded.current || (event.key !== keyName && event.key !== null)) return;
      reset(event.newValue || "");
    };
    window.addEventListener("storage", otherTab);
    return () => { pendingPair.current?.abort(); window.removeEventListener("storage", otherTab); };
  }, [reset]);

  const commit = useCallback((next: Activity) => {
    const stamp = Date.now();
    // A successful poll after midnight also confirms coverage for the new day,
    // even when no new activity was received.
    const serialized = workDateKey(stamp) + ":" + JSON.stringify(next);
    setState("online"); setNotice(""); setSynced(stamp); setNow(stamp);
    if (serialized !== lastSnapshot.current) {
      lastSnapshot.current = serialized; setActivity(next);
      try { localStorage.setItem(cacheName, JSON.stringify({ ...next, synced: stamp })); } catch { /* Keep this session's data. */ }
    }
  }, []);

  const refresh = useCallback(() => setRetry(n => n + 1), []);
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
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const next = await readActivity(key, controller.signal);
        if (alive && key === keyRef.current) commit(next);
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
    if (!value || pendingPair.current) return;
    const controller = new AbortController();
    pendingPair.current = controller;
    const timeout = setTimeout(() => controller.abort(), 6500);
    setPairing(true); setPairError("");
    try {
      const next = await readActivity(value, controller.signal);
      if (controller.signal.aborted || pendingPair.current !== controller) return;
      keyRef.current = value;
      setKey(value);
      // Publish the matching snapshot before notifying other tabs about the new key.
      lastSnapshot.current = "";
      commit(next);
      try { localStorage.setItem(keyName, value); } catch { /* Use the key in memory for this visit. */ }
    } catch (error) {
      if (pendingPair.current === controller) setPairError(failureMessage(error));
    } finally {
      clearTimeout(timeout);
      if (pendingPair.current === controller) { pendingPair.current = null; setPairing(false); }
    }
  }, [commit]);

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
    try { localStorage.removeItem(cacheName); localStorage.removeItem(keyName); } catch { /* The session is already disconnected. */ }
  }, [reset]);

  const runs = useMemo(() => groupWork(activity.events), [activity.events]);
  const currentWeek = useMemo(() => weeklyWorkReport(runs, "all", now), [runs, now]);
  const summary = useMemo(() => ({
    state, hasData: synced > 0, totalMs: currentWeek.total, requests: currentWeek.requests, tokens: currentWeek.tokens, synced,
    activeMs: currentWeek.active, activeDays: currentWeek.days.map(day => day.active),
    daysWithUnknownDuration: currentWeek.days.map(day => !day.durationKnown),
    daysWithPartialDuration: currentWeek.days.map(day => day.durationPartial),
    durationKnown: currentWeek.durationKnown, measuredRequests: currentWeek.measuredRequests,
    days: currentWeek.days.map(day => day.total),
  }), [state, synced, currentWeek]);
  return useMemo(() => ({
    state, paired: Boolean(key), activity, runs, now, synced, currentWeek, summary, notice,
    pairing, pairError, pair, pairFile, refresh, disconnect,
  }), [state, key, activity, runs, now, synced, currentWeek, summary, notice, pairing, pairError, pair, pairFile, refresh, disconnect]);
}

export type WorkConnection = ReturnType<typeof useWorkConnection>;
