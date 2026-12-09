"use client";

import { useState, type ReactNode, type CSSProperties } from "react";
import { ArrowRight, BookOpen, BriefcaseBusiness, Leaf } from "lucide-react";
import { formatGoalPercent, weekRange } from "../../lib/weekly.mjs";
import { formatElapsed, workDateKey, workdayEstimate } from "../../lib/work-activity";
import { followAppLink } from "../../lib/app-navigation";
import { YuriSurface } from "./yuri-surface";
import { DailyBalanceGhost } from "./calendar-ghost";
import { useWorkdayFactor } from "./workday-basis";
import { dailyGhostProgress, dayBalance, duration, hasWeekSnapshot, homeBriefing, unpairedLifeMood, weeklyWorkStatus, weekdays, workDayGap, type BriefingData } from "./home-briefing";
import { AccountButton } from "./account-shell";
import styles from "./unified-home.module.css";

type DailyProps = BriefingData & { lifeProgressByDay: number[] };
type Props = DailyProps & {
  onNavigate: (route: string) => void;
  onOpenGuide: () => void;
  accountWarning?: ReactNode;
};

const monthDay = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" });
const fullDate = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric" });
const localNoon = (key: string) => new Date(key + "T12:00:00");
const balanceLabels = {
  life: "Life 중심", work: "Work 중심", balanced: "균형 · 각각 40~60%",
  empty: "기록 없음", unknown: "균형 확인 전",
} as const;

function dayMotionStyle(dateKey: string, weekdayIndex: number) {
  // Derive a repeatable rhythm from the ISO date so timer updates never reshuffle the ghosts.
  const dayNumber = Math.abs(Date.parse(dateKey) / 86_400_000);
  const durationMs = 3400 + (dayNumber * 647) % 1800;
  const phaseMs = (dayNumber * 1699) % 3301;
  return {
    "--float-duration": `${durationMs}ms`,
    "--float-delay": `-${phaseMs}ms`,
    "--burst-phase": `${-weekdayIndex * 1.4}s`,
  } as CSSProperties;
}

function Duration({ ms }: { ms: number }) {
  return <strong className={styles.duration}>{formatElapsed(ms).split(" ").map((part, i) => {
    const match = /^(\d+)(.+)$/.exec(part);
    return <span key={i}>{match ? <>{match[1]}<small>{match[2]}</small></> : part}</span>;
  })}</strong>;
}

function DailyComparison({ todayKey, routine, work, ready, routineError, lifeProgressByDay }: DailyProps) {
  const [selection, setSelection] = useState<string | null>(null);
  const [workdayFactor] = useWorkdayFactor();
  if (!ready) return <section className={styles.panel} aria-busy="true"><h2>요일별 기록</h2></section>;
  const { start, end } = weekRange(todayKey);
  const selectedKey = selection && selection >= start && selection <= end && selection <= todayKey ? selection : todayKey;
  const monday = localNoon(start);
  const status = weeklyWorkStatus(work, todayKey);
  const hasWorkWeek = hasWeekSnapshot(work, todayKey);
  const dates = weekdays.map((label, i) => {
    const day = new Date(monday);
    day.setDate(day.getDate() + i);
    const key = workDateKey(day.getTime());
    const future = key > todayKey;
    const gap = workDayGap(work, key, i);
    const lifeMs = future || routineError ? null : routine.days[i] * 1000;
    const workMs = future || !hasWorkWeek || gap ? null : work.activeDays[i];
    const lifeProgress = lifeMs === null || routine.weekGoalMinutes <= 0 ? null : lifeProgressByDay[i];
    const workEstimate = workMs === null ? null : workdayEstimate(work.days[i], workdayFactor);
    const partialWork = workMs !== null && work.daysWithPartialDuration[i];
    const lifeMood = unpairedLifeMood(lifeMs, work.state);
    const balance = future ? "empty" : lifeMood ?? dayBalance(lifeMs, workMs, partialWork);
    const progress = dailyGhostProgress(balance, lifeProgress, workEstimate?.percent ?? null);
    const recordLabel = balance === "balanced" && progress !== null ? "균형 · 물높이 " + formatGoalPercent(progress)
      : lifeMood ? (lifeMood === "life" ? "Life 기록" : "Life 기록 없음") : balanceLabels[balance];
    const lifeLabel = lifeMs === null ? "기록 미확인" : formatElapsed(lifeMs);
    const workLabel = workMs !== null ? formatElapsed(workMs) + (partialWork ? " (일부 집계)" : "") : !hasWorkWeek ? status.label : gap ?? "시간 미확인";
    const lifeGoalLabel = lifeMs > 0 ? (routine.weekGoalMinutes > 0 ? "주간 목표 " + formatGoalPercent(lifeProgress) : "주간 목표 미설정") : "";
    const workGoalLabel = workEstimate ? "업무 8시간 대비 " + formatGoalPercent(workEstimate.percent) : "";
    return { key, label, day, future, progress, lifeLabel, workLabel, lifeGoalLabel, workGoalLabel, balance, recordLabel };
  });
  const selected = dates.find(day => day.key === selectedKey)!;
  return <section className={styles.panel} aria-labelledby="daily-title">
    <div className={styles.panelHead}>
      <h2 id="daily-title">요일별 기록</h2>
      <div className={styles.legend}><span>Life</span><span data-kind="balanced">균형</span><span data-kind="work">Work</span></div>
    </div>
    <div className={styles.chart} role="group" aria-label="요일을 선택해 두 기록 비교하기">
      {dates.map((day, index) => <button key={day.key} type="button" disabled={day.future} aria-pressed={day.key === selectedKey}
        style={dayMotionStyle(day.key, index)}
        aria-controls="day-reading" aria-current={day.key === todayKey ? "date" : undefined}
        aria-label={monthDay.format(day.day) + " " + day.label + "요일, " + (day.future ? "예정" :
          [day.recordLabel, "Life " + day.lifeLabel, day.lifeGoalLabel, "Work " + day.workLabel, day.workGoalLabel].filter(Boolean).join(", "))}
        onClick={() => setSelection(day.key)}>
        <DailyBalanceGhost className={styles.dayGhost} date={day.key} balance={day.balance} progress={day.progress} />
        <span className={styles.weekday}>{day.label}</span>
      </button>)}
    </div>
    <div id="day-reading" className={styles.dayReading} aria-live="polite" aria-atomic="true">
      <div className={styles.dayMeta}><time dateTime={selected.key}>{monthDay.format(selected.day)} {selected.label}요일</time>
        <small>{selected.recordLabel}</small></div>
      <span>Life <b>{selected.lifeLabel}</b>{selected.lifeGoalLabel && <small>{selected.lifeGoalLabel}</small>}</span>
      <span>Work <b>{selected.workLabel}</b>{selected.workGoalLabel && <small>{selected.workGoalLabel}</small>}</span>
    </div>
  </section>;
}

export function UnifiedHome({ ready, routineError, routine, work, todayKey, lifeProgressByDay, onNavigate, onOpenGuide, accountWarning }: Props) {
  const data = { ready, routineError, routine, work, todayKey };
  const workStatus = weeklyWorkStatus(work, todayKey);
  const lifeKnown = ready && !routineError;
  const week = weekRange(todayKey);
  const weekFormat = week.start.slice(0, 4) === week.end.slice(0, 4) ? monthDay : fullDate;
  const lifeNote = routine.timerState ? (routine.timerState === "running" ? "집중 중 " : "일시정지 ") + duration(routine.elapsedSeconds) : "저장한 루틴 " + routine.weekSessions.toLocaleString("ko-KR") + "회";
  return <main className={styles.home}>
    <div className={styles.content}>
      <section className={styles.hero} aria-labelledby="home-heading">
        <header className={styles.mast}>
          <div>
            <p className={styles.date}>{ready ? weekFormat.formatRange(localNoon(week.start), localNoon(week.end)) : "이번 주"}</p>
            <h1 id="home-heading">이번 주, 나와 일</h1>
          </div>
          <div className={styles.portrait} aria-hidden="true">
            <img src="/yuri-briefing.webp" width="580" height="549" alt="" fetchPriority="high" />
          </div>
        </header>
        <nav className={styles.pair} aria-label="이번 주 시간 비교와 상세 보기">
          <a href="#life" onClick={followAppLink} data-space="routine" className={styles.timeCard} aria-labelledby="home-life-space home-life" aria-describedby="home-life-time home-life-note">
            <div className={styles.cardTop}><span id="home-life-space"><Leaf size={16} aria-hidden="true" />Life</span><ArrowRight size={17} aria-hidden="true" /></div>
            <h2 id="home-life">나를 위해 쓴 시간</h2>
            <div id="home-life-time" className={styles.metric}>{lifeKnown ? <Duration ms={routine.weekSeconds * 1000} /> : <strong className={styles.state}>{routineError ? "기록 미확인" : "확인 중"}</strong>}</div>
            <small id="home-life-note">{lifeKnown ? lifeNote : "저장한 루틴 기준"}</small>
          </a>
          <a href="#work" onClick={followAppLink} data-space="work" className={styles.timeCard} aria-labelledby="home-work-space home-work" aria-describedby="home-work-time home-work-note">
            <div className={styles.cardTop}><span id="home-work-space"><BriefcaseBusiness size={16} aria-hidden="true" />Work</span><ArrowRight size={17} aria-hidden="true" /></div>
            <h2 id="home-work">일에 쓴 시간</h2>
            <div id="home-work-time" className={styles.metric}>{workStatus.activeMs !== null ? <Duration ms={workStatus.activeMs} /> : <strong className={styles.state}>{workStatus.label}</strong>}</div>
            <small id="home-work-note">{work.state === "unpaired" ? "AI를 쓰는 컴퓨터에서 연결" : "연결한 AI 작업 기준"}</small>
          </a>
        </nav>
        <div className={styles.reflection} aria-live="polite">
          <YuriSurface card={homeBriefing("overview", data)} onAction={onNavigate} tone="home" />
        </div>
      </section>

      <DailyComparison {...data} lifeProgressByDay={lifeProgressByDay} />
      {accountWarning}
      <div className={styles.homeTools}><button id="home-guide-trigger" type="button" className={styles.guideLink} onClick={onOpenGuide} aria-haspopup="dialog"><BookOpen size={16} aria-hidden="true" />사용 가이드</button><AccountButton showSignup /></div>
    </div>
  </main>;
}
