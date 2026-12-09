"use client";

import { useEffect, useRef, useState } from "react";
import { weekRange } from "../../lib/weekly.mjs";
import { formatElapsed } from "../../lib/work-activity";
import { YuriSurface, type YuriCard } from "./yuri-surface";
import styles from "./life-briefing.module.css";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];
const duration = (seconds: number) => formatElapsed(seconds * 1000);
const weekday = (date: string) => (new Date(date + "T12:00:00").getDay() + 6) % 7;
type Topic = "focus" | "week" | "day";

type Props = {
  history: boolean;
  today: string;
  date: string;
  weekGoalMinutes: number;
  logs: { date: string; seconds: number; name: string }[];
  routine?: { name: string; minutes: number; seconds: number };
  timer: "running" | "paused" | null;
  storageProblem: boolean;
  onAction: (id: string) => void;
};

export function LifeBriefing({ history, today, date, weekGoalMinutes, logs, routine, timer, storageProblem, onAction }: Props) {
  const [topic, setTopic] = useState<Topic>(history ? "week" : "focus");
  const questions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    questions.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);
  const { start, end } = weekRange(date);
  const week = logs.filter(log => log.date >= start && log.date <= end && log.seconds > 0);
  const totals = Array<number>(7).fill(0);
  for (const log of week) totals[weekday(log.date)] += log.seconds;
  const total = totals.reduce((sum, value) => sum + value, 0);
  const dateLabel = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" }).format(new Date(date + "T12:00:00"));
  const currentWeek = start === weekRange(today).start;
  const create = { id: "create", label: "첫 루틴 만들기" };
  const record = routine ? { id: "record", label: dateLabel + " 기록 추가" } : create;
  let card: YuriCard;
  if (storageProblem) {
    card = { title: "저장 상태를 확인해 주세요", body: "기기에 저장된 루틴을 확인한 뒤 브리핑을 볼 수 있어요.", actions: [{ id: "backup", label: "데이터 관리" }] };
  } else if (topic === "focus") {
    if (routine) {
      const remaining = Math.max(0, routine.minutes * 60 - routine.seconds);
      const saved = remaining ? "주간 목표까지 " + duration(remaining) + " 남았어요." : "이번 주 목표를 채웠어요.";
      card = { title: routine.name, body: (routine.seconds ? "이번 주 이 루틴에 " + duration(routine.seconds) + " 썼어요. " : "이번 주 이 루틴에 저장한 시간이 아직 없어요. ") + saved,
        actions: [{ id: "session", label: timer === "running" ? "집중 화면 열기" : timer === "paused" ? "루틴 이어하기" : "루틴 시작" }] };
    } else {
      card = { title: "어떤 루틴을 시작할까요?", body: "하고 싶은 루틴과 일주일 목표 시간을 정해 보세요.", actions: [create] };
    }
  } else if (topic === "day") {
    const entries = week.filter(log => log.date === date);
    const names = [...new Set(entries.map(log => log.name))].join(" · ");
    card = { title: dateLabel + (entries.length ? " · " + duration(totals[weekday(date)]) : "에 저장한 기록이 없어요"),
      body: entries.length ? "나를 위한 루틴 " + entries.length + "회를 기록했어요. " + names : "나를 위해 쓴 시간이 있다면 이날의 기록에 담아 보세요.",
      actions: entries.length ? [record, { id: "moment", label: "모먼트 열기" }] : [record] };
  } else {
    const practiced = totals.filter(seconds => seconds > 0).length;
    const days = weekdays.map((label, i) => ({
      label, value: totals[i], active: i === weekday(date),
      detail: currentWeek && i > weekday(today) ? "예정" : duration(totals[i]),
    }));
    const goal = weekGoalMinutes > 0 ? " 주간 목표는 " + duration(weekGoalMinutes * 60) + "입니다." : "";
    card = { title: currentWeek ? "이번 주 나를 위해 쓴 시간" : start.slice(5).replace("-", ".") + " – " + end.slice(5).replace("-", ".") + " 나를 위해 쓴 시간",
      body: (practiced ? practiced + "일에 걸쳐 루틴에 " + duration(total) + " 썼어요." : "이 주에 저장한 루틴 기록이 아직 없어요.") + goal,
      days, actions: [{ id: "history", label: history ? "주간 기록 목록 보기" : "나의 기록 보기" }] };
  }

  return <div>
    <div ref={questions} className={styles.questions} role="group" aria-label="루틴 브리핑 주제">
      {!history && <button type="button" aria-pressed={topic === "focus"} onClick={() => setTopic("focus")}>내 루틴은?</button>}
      <button type="button" aria-pressed={topic === "week"} onClick={() => setTopic("week")}>한 주의 흐름은?</button>
      <button type="button" aria-pressed={topic === "day"} onClick={() => setTopic("day")}>이날의 기록은?</button>
    </div>
    <YuriSurface card={card} tone="life" onAction={onAction} />
  </div>;
}
