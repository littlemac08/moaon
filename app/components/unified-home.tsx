"use client";

import { useState } from "react";
import { ArrowRight, AudioLines, BookOpen, Bot, CircleDot, Layers2, MessagesSquare } from "lucide-react";
import { weekRange } from "../../lib/weekly.mjs";
import { formatElapsed } from "../../lib/work-activity";
import { YuriWater } from "./yuri-water";
import styles from "./unified-home.module.css";

type RoutineSummary = {
  name: string | null;
  timerState: "running" | "paused" | null;
  elapsedSeconds: number;
  todaySeconds: number;
  weekSeconds: number;
  weekGoalMinutes: number;
  weekSessions: number;
  days: number[];
};

type WorkSummary = {
  state: "loading" | "unpaired" | "online" | "offline";
  hasData: boolean;
  totalMs: number;
  requests: number;
  tokens: number | null;
  synced: number;
  days: number[];
};

type Props = {
  ready: boolean;
  routineError: boolean;
  routine: RoutineSummary;
  work: WorkSummary;
  todayKey: string;
  onOpenGuide: () => void;
};

const topics = [
  { id: "overview", label: "한눈에", icon: Layers2 },
  { id: "routine", label: "Life 현황은?", icon: CircleDot },
  { id: "work", label: "AI 작업은?", icon: MessagesSquare },
] as const;
type Topic = typeof topics[number]["id"];
// Keep the same localized duration as the detail page while giving the numerals more weight.
function Duration({ value }: { value: string }) {
  return <strong>{value.split(" ").map((part, index) => {
    const match = /^(\d+)(.+)$/.exec(part);
    return <span className={styles.amountPart} key={index}>{index > 0 && " "}{match ? <>{match[1]}<small>{match[2]}</small></> : part}</span>;
  })}</strong>;
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long" });
const syncFormat = new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const number = new Intl.NumberFormat("ko-KR");
const duration = (seconds: number) => formatElapsed(seconds * 1000);
const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

function WeekStrip({ days, unit, today, name }: { days: number[]; unit: "seconds" | "ms"; today: number; name: string }) {
  if (days.length !== 7) return null;
  const peak = Math.max(0, ...days.slice(0, today + 1));
  return <ol className={styles.weekStrip} aria-label={name + " 요일별 시간, 가장 긴 날 기준"}>{weekdays.map((day, i) => {
    const future = i > today;
    const ms = unit === "seconds" ? days[i] * 1000 : days[i];
    const label = day + "요일 · " + (future ? "집계 전" : formatElapsed(ms));
    return <li key={day} title={label} aria-label={label} data-future={future || undefined} aria-current={i === today ? "date" : undefined}>
      <span className={styles.dayTrack} aria-hidden="true">
        {!future && days[i] > 0 && <i style={{ height: (100 * days[i] / peak) + "%" }} />}
      </span>
      <small aria-hidden="true">{day}</small>
    </li>;
  })}</ol>;
}

function routineBriefing(routine: RoutineSummary, detailed: boolean) {
  if (routine.timerState && routine.name) {
    return routine.timerState === "running" ? `지금 ‘${routine.name}’에 집중하고 있어요.` : `‘${routine.name}’ 타이머가 잠시 쉬고 있어요.`;
  }
  if (detailed && routine.weekGoalMinutes) {
    const remaining = Math.max(0, routine.weekGoalMinutes * 60 - routine.weekSeconds);
    if (remaining === 0) return `이번 주 목표 ${number.format(routine.weekGoalMinutes)}분을 채웠어요.`;
    if (routine.weekSessions) return `이번 주 ${number.format(routine.weekSessions)}회 실천했고, 목표까지 ${duration(remaining)} 남았어요.`;
  }
  if (routine.todaySeconds > 0) return `오늘 루틴에 ${duration(routine.todaySeconds)} 집중했어요.`;
  return routine.name ? `‘${routine.name}’ 루틴으로 오늘을 시작해 볼까요?` : "Life에서 첫 루틴을 만들어 보세요.";
}

function workBriefing(work: WorkSummary, detailed: boolean) {
  if (!work.hasData) {
    if (work.state === "unpaired") return "AI를 연결하면 작업 시간도 이곳에 모여요.";
    if (work.state === "offline") return "연결기가 오프라인이에요. Work에서 연결 상태를 확인해 주세요.";
    return "AI 작업 기록을 확인하고 있어요.";
  }
  const prefix = work.state === "offline" ? "마지막 동기화 기준으로 " : "";
  if (work.requests === 0) return prefix + "이번 주 기록된 AI 요청은 아직 없어요.";
  if (detailed && work.tokens !== null) {
    return `${prefix}이번 주 요청 ${number.format(work.requests)}건에서 ${number.format(work.tokens)}토큰이 보고됐어요.`;
  }
  return `${prefix}이번 주 AI 요청 ${number.format(work.requests)}건이 기록됐어요.`;
}

export function UnifiedHome({ ready, routineError, routine, work, todayKey, onOpenGuide }: Props) {
  const [topic, setTopic] = useState<Topic>("overview");
  const routineKnown = ready && !routineError;
  const routineNote = routineError ? "루틴 저장 상태를 확인해 주세요." : "루틴 기록을 불러오고 있어요.";
  const routineText = routineKnown ? routineBriefing(routine, topic === "routine") : routineNote;
  const workText = workBriefing(work, topic === "work");
  const progress = routineKnown && routine.weekGoalMinutes > 0
    ? Math.min(100, Math.floor(100 * routine.weekSeconds / (60 * routine.weekGoalMinutes))) : null;
  const syncText = work.state === "offline" && work.synced > 0 ? `${syncFormat.format(work.synced)} 기준 · 오프라인` : null;
  const workUnavailable = work.state === "unpaired" ? "연결 전" : work.state === "offline" ? "오프라인" : "확인 중";
  const today = new Date(todayKey + "T12:00:00");
  const weekday = (today.getDay() + 6) % 7;
  const week = weekRange(todayKey);
  const title = topic === "routine" ? "Life 브리핑" : topic === "work" ? "AI 작업 브리핑" : "오늘의 브리핑";

  return <main className={styles.home}>
    <div className={styles.content}>
      <section className={styles.briefing} aria-labelledby="home-heading" data-topic={topic}>
        <div className={styles.mascotArea} aria-hidden="true">
          <span className={styles.ripples} />
          <img src="/yuri-briefing.webp" width="580" height="549" alt="" fetchPriority="high" className={styles.mascot} />
        </div>
        <div className={styles.briefContent}>
          <div className={styles.date}><AudioLines size={16} aria-hidden="true" /><time dateTime={ready ? todayKey : undefined}>{ready ? dateFormat.format(today) : "오늘"}</time></div>
          <h1 id="home-heading">{title}</h1>
          <div id="home-briefing-answer" className={styles.reply} aria-live="polite" aria-atomic="true">
            {topic !== "work" && <p data-kind="routine">{routineText}</p>}
            {topic !== "routine" && <p data-kind="work">{workText}</p>}
          </div>
          <div className={styles.prompts} role="group" aria-label="유리의 브리핑 주제">
            {topics.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={topic === id}
              aria-controls="home-briefing-answer" onClick={() => setTopic(id)}><Icon size={15} aria-hidden="true" />{label}</button>)}
          </div>
        </div>
      </section>
      <div className={styles.sectionHead}>
        <h2 id="home-spaces">이번 주 기록</h2>
        {ready && <span>
          <time dateTime={week.start}>{week.start.slice(5).replace("-", ".")}</time>
          {" – "}
          <time dateTime={week.end}>{week.end.slice(5).replace("-", ".")}</time>
        </span>}
      </div>
      <nav className={styles.cards} aria-labelledby="home-spaces">
        <a href="#life" className={styles.card} data-space="routine" aria-labelledby="home-routine" aria-describedby="home-routine-time home-routine-stats">
          <div className={styles.cardHead}>
            <span className={styles.spaceIcon}><YuriWater className={styles.routineIcon} progress={progress ?? 0} appIcon outlined /></span>
            <h3 id="home-routine">Life<span className={styles.srOnly}> 상세 보기</span></h3>
            <span className={styles.open}><ArrowRight size={17} aria-hidden="true" /></span>
          </div>
          <div className={styles.cardBody}>
            <div id="home-routine-time" className={styles.metric}><span>집중 시간</span><Duration value={routineKnown ? duration(routine.weekSeconds) : "—"} /></div>
            {routineKnown && <WeekStrip days={routine.days} unit="seconds" today={weekday} name="Life" />}
          </div>
          <div id="home-routine-stats" className={styles.foot}>
            {routineKnown ? <>
              <span>{routine.timerState ? <>{routine.timerState === "running" ? "집중 중" : "일시정지"} <b>{duration(Math.floor(routine.elapsedSeconds))}</b></> : <>오늘 <b>{duration(routine.todaySeconds)}</b></>}</span>
              {progress !== null ? <span>주간 달성률 <b>{number.format(progress)}%</b></span> : <span>이번 주 <b>{number.format(routine.weekSessions)}회</b></span>}
            </> : <span>{routineNote}</span>}
          </div>
        </a>
        <a href="#work" className={styles.card} data-space="work" aria-labelledby="home-work" aria-describedby="home-work-time home-work-stats">
          <div className={styles.cardHead}>
            <span className={styles.spaceIcon}><Bot size={22} strokeWidth={1.8} aria-hidden="true" /></span>
            <h3 id="home-work">Work<span className={styles.srOnly}> 상세 보기</span></h3>
            <span className={styles.open}><ArrowRight size={17} aria-hidden="true" /></span>
          </div>
          <div className={styles.cardBody}>
            <div id="home-work-time" className={styles.metric}><span>AI 작업 시간</span>
              {work.hasData ? <Duration value={formatElapsed(work.totalMs)} /> : <strong className={styles.unavailable}>{workUnavailable}</strong>}
            </div>
            {work.hasData && <WeekStrip days={work.days} unit="ms" today={weekday} name="Work" />}
          </div>
          <div id="home-work-stats" className={styles.foot}>
            {work.hasData ? <><span>요청 <b>{number.format(work.requests)}건</b></span><span>보고된 토큰 <b>{work.tokens === null ? "—" : number.format(work.tokens)}</b></span></> : <span>{work.state === "unpaired" ? "Work에서 에이전트를 연결해 보세요." : work.state === "offline" ? "연결기 상태를 확인해 주세요." : "작업 기록을 불러오고 있어요."}</span>}
          </div>
          {syncText && <small className={styles.sync}>{syncText}</small>}
        </a>
      </nav>
      <button id="home-guide-trigger" type="button" className={styles.guideLink} onClick={onOpenGuide} aria-haspopup="dialog">
        <BookOpen size={16} aria-hidden="true" />사용 가이드
      </button>
    </div>
  </main>;
}
