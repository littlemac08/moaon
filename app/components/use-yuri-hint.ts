"use client";

import { useEffect, useRef, useState } from "react";
import { formatElapsed } from "../../lib/work-activity";
import { duration, hasWeekSnapshot, weeklyDockBalance, weeklyWorkStatus, type BriefingData } from "./home-briefing";

type Space = "home" | "life" | "work";

function workHint({ work, todayKey }: BriefingData) {
  const status = weeklyWorkStatus(work, todayKey);
  if (status.activeMs === null) {
    if (work.state === "unpaired") return status.note;
    if (hasWeekSnapshot(work, todayKey) && !work.durationKnown) return "AI 요청 기록은 있어요. 걸린 시간은 아직 알 수 없어요.";
    if (work.state === "loading") return "이번 주 AI 작업 기록을 불러오고 있어요.";
    return "다음 동기화 때 이번 주 AI 작업 시간을 확인해 볼게요.";
  }

  const cached = work.state !== "online";
  if (!work.requests) return cached
    ? "마지막 동기화 때는 이번 주 AI 작업 기록이 없었어요."
    : "이번 주에 기록된 AI 작업은 아직 없어요.";
  if (work.measuredRequests < work.requests) return cached
    ? `마지막 동기화까지 시간이 확인된 이번 주 AI 작업만 ${status.label} 걸렸어요.`
    : `이번 주 시간이 확인된 AI 작업만 ${status.label} 걸렸어요.`;
  return cached
    ? `마지막 동기화까지 이번 주 AI로 ${status.label} 일했어요.`
    : `이번 주 AI로 ${status.label} 일했어요.`;
}

const menuInvites: Record<Space, string> = {
  home: "이번 주 기록에서 궁금한 게 있나요?",
  life: "내 시간을 가장 많이 낸 날이 궁금한가요?",
  work: "AI로 가장 오래 일한 날도 물어보세요.",
};

export function yuriHints(space: Space, data: BriefingData): string[] {
  const { routine, work, ready, routineError, todayKey } = data;
  const lifeSeconds = ready && !routineError ? routine.weekSeconds : null;
  const life = lifeSeconds === null ? "" : lifeSeconds > 0
    ? `이번 주 나를 위해 ${duration(lifeSeconds)} 썼어요.`
    : "이번 주 나를 위한 첫 루틴은 아직 기록 전이에요.";
  let lifeDetail = "";
  if (lifeSeconds !== null) {
    if (routine.timerState) lifeDetail = "진행 중인 루틴을 저장하면 나를 위한 시간에 더해져요.";
    else if (routine.todaySeconds > 0) lifeDetail = `오늘 나를 위해 ${duration(routine.todaySeconds)} 남겼어요.`;
    else if (routine.weekSessions > 0) lifeDetail = `이번 주 나를 위한 루틴을 ${routine.weekSessions.toLocaleString("ko-KR")}번 기록했어요.`;
    else lifeDetail = "잠깐 책을 읽거나 창밖을 보는 시간도 내 시간이에요.";
  }
  if (space !== "work" && work.state === "unpaired") {
    return [life, lifeDetail, "저를 눌러 ‘이번 주에 나를 위해 얼마나 썼어?’ 하고 물어보세요."].filter(Boolean);
  }
  const ai = workHint(data);
  const balance = weeklyDockBalance(lifeSeconds === null ? null : lifeSeconds * 1000, work, todayKey);
  const guidance = {
    balanced: "기록을 보니 일과 내 시간이 고르게 쌓였어요. 이번 주 리듬은 어떤가요?",
    work: "기록을 보니 일에 쓴 시간이 더 길어요. 오늘은 나를 위해 5분 걸어볼까요?",
    life: "이번 주 기록엔 내 시간이 더 많아요. 일한 날의 기록도 같이 돌아볼까요?",
    empty: "이번 주의 첫 기록, 차 한 잔 마실 시간부터 남겨볼까요?",
    mixed: "",
    unknown: "",
  }[balance];
  let both = "";
  if (balance !== "unknown" && lifeSeconds !== null && lifeSeconds > 0 && work.activeMs > 0) {
    const workDuration = formatElapsed(work.activeMs);
    both = work.state === "online"
      ? `이번 주 나를 위해 ${duration(lifeSeconds)}, AI 작업에 ${workDuration} 썼어요.`
      : `이번 주 내 시간은 ${duration(lifeSeconds)}, AI 작업은 마지막 동기화까지 ${workDuration} 쌓였어요.`;
  }
  const messages = space === "home" && both ? [both, guidance]
    : space === "work" || (space === "home" && balance === "work") ? [ai, guidance, life]
    : [life, guidance, ai];
  return [...messages, lifeDetail, menuInvites[space]].filter(Boolean);
}

export function useYuriHint(space: Space, enabled: boolean, menuOpen: boolean, data: BriefingData) {
  const [visible, setVisible] = useState<{ space: Space; index: number } | null>(null);
  const next = useRef<Partial<Record<Space, number>>>({});
  const introduced = useRef(false);

  useEffect(() => {
    if (menuOpen) introduced.current = true;
    setVisible(null);
    if (!enabled || menuOpen) return;

    let timeout: number;
    function schedule() {
      window.clearTimeout(timeout);
      setVisible(null);
      if (document.hidden) return;
      timeout = window.setTimeout(() => {
        if (document.hidden) return;
        introduced.current = true;
        const index = next.current[space] ?? Math.floor(Math.random() * 2);
        next.current[space] = index + 1;
        setVisible({ space, index });
        timeout = window.setTimeout(schedule, 6500);
      }, introduced.current ? 35000 : 3200);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [enabled, menuOpen, space]);

  if (!enabled || menuOpen || visible?.space !== space) return null;
  const messages = yuriHints(space, data);
  return messages[visible.index % messages.length];
}
