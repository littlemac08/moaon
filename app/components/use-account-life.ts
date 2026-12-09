"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { accountFetch } from "./account-client";

export type Routine = { id: string; name: string; minutes: number; icon: number; color: string };
export type Log = { id: string; routineId: string; name: string; seconds: number; date: string; mode: string };
export type Timer = { routineId: string; elapsed: number; started: number | null; firstStarted?: number };
export type LifeData = {
  routines: Routine[]; logs: Log[]; timer: Timer | null; pastGoals: Record<string, number>; selectedMissionId: string | null;
};
type Snapshot = { revision: number; data: LifeData | null };

export function useAccountLife(owner: string | undefined, initial: LifeData, apply: (data: LifeData) => void,
  beforeLogout: (flush: () => Promise<void>) => () => void) {
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<"conflict" | "unavailable" | null>(null);
  const [errorText, setErrorText] = useState("");
  const revision = useRef<number | null>(null);
  const saved = useRef("");
  const latest = useRef("");
  const active = useRef<AbortController | null>(null);
  const saving = useRef<Promise<void> | null>(null);
  const blocked = useRef(false);

  const flush = useCallback((): Promise<void> => {
    if (saving.current) return saving.current;
    const controller = active.current;
    if (!owner || !controller || revision.current === null || saved.current === latest.current) return Promise.resolve();
    setPending(true);
    const write = async () => {
      while (!controller.signal.aborted && latest.current !== saved.current) {
        const serialized = latest.current;
        const result = await accountFetch<Snapshot>("life", { method: "PUT", accountId: owner, signal: controller.signal,
          body: { revision: revision.current, data: JSON.parse(serialized) } });
        if (controller.signal.aborted) return;
        saved.current = serialized;
        revision.current = result.revision;
      }
      blocked.current = false;
      setProblem(null);
      setErrorText("");
    };
    saving.current = write().catch(error => {
      if (!controller.signal.aborted) {
        blocked.current = true;
        setProblem(error.status === 409 ? "conflict" : "unavailable");
        setErrorText([400, 413].includes(error.status) ? error.message : "");
      }
      throw error;
    }).finally(() => {
      saving.current = null;
      if (!controller.signal.aborted) setPending(false);
    });
    return saving.current;
  }, [owner]);

  const read = useCallback(async (signal: AbortSignal) => {
    if (!owner || saving.current || saved.current !== latest.current) return;
    const base = revision.current;
    try {
      const result = await accountFetch<Snapshot>("life", { accountId: owner, signal });
      if (signal.aborted || base !== revision.current || saving.current || saved.current !== latest.current) return;
      if (base !== result.revision) {
        const data = result.data ?? initial;
        revision.current = result.revision;
        saved.current = latest.current = JSON.stringify(data);
        apply(data);
      }
      blocked.current = false;
      setReady(true);
      setProblem(null);
      setErrorText("");
    } catch {
      if (!signal.aborted && revision.current === null) setProblem("unavailable");
    }
  }, [owner, initial, apply]);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    active.current = controller;
    void read(controller.signal);
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (saved.current === latest.current) void read(controller.signal);
      else void flush().catch(() => {});
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (saved.current !== latest.current) { event.preventDefault(); event.returnValue = ""; }
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("beforeunload", warn);
    const unregister = beforeLogout(flush);
    return () => {
      controller.abort(); active.current = null;
      unregister();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("beforeunload", warn);
    };
  }, [owner, read, flush, beforeLogout]);

  const stage = useCallback((data: LifeData) => {
    if (!owner || revision.current === null) return;
    latest.current = JSON.stringify(data);
    if (!blocked.current) void flush().catch(() => {});
  }, [owner, flush]);

  const restore = useCallback(async (data: LifeData) => {
    if (!active.current || revision.current === null) throw new Error("Life 기록을 먼저 불러와 주세요.");
    await flush();
    const previous = latest.current;
    const serialized = JSON.stringify(data);
    latest.current = serialized;
    try { await flush(); } catch (error) {
      if (latest.current === serialized) latest.current = previous;
      throw error;
    }
    if (active.current && !active.current.signal.aborted) apply(data);
  }, [flush, apply]);

  const retry = () => {
    if (!active.current) return;
    if (revision.current === null) void read(active.current.signal);
    else void flush().catch(() => {});
  };
  return { ready, pending, problem, errorText, stage, restore, retry };
}
