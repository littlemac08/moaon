"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Layers3 } from "lucide-react";
import { followAppLink, navigateAppRoute } from "../../lib/app-navigation";
import { agentNames, formatElapsed, peakDayIndices, workDateKey, workdayEstimate, type weeklyWorkReport, type Provider } from "../../lib/work-activity";
import { CalendarGhost } from "./calendar-ghost";
import { WorkdayBasis, useWorkdayFactor } from "./workday-basis";
import { YuriSurface, type YuriCard } from "./yuri-surface";
import type { WorkConnection } from "./use-work-connection";
import s from "./work-overview.module.css";

type Props = {
  report: ReturnType<typeof weeklyWorkReport>;
  provider: Provider | "all";
  now: number;
  lastSyncedAt: number;
  state: WorkConnection["recordState"];
  weekOffset: number;
  syncNote?: string;
  onWeekChange: (offset: number) => void;
};

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];
const dateFormat = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "short", day: "numeric" });
const rangeFormat = new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" });
const views = [["calendar", "주간 달력"], ["peak", "일한 시간이 긴 날"], ["requests", "요청과 토큰은?"]] as const;
type View = typeof views[number][0];

function answer(view: View, report: Props["report"], state: Props["state"], lastSyncedAt: number, agent: string, now: number): YuriCard {
  if (!lastSyncedAt || lastSyncedAt < report.days[0].start) {
    if (state === "loading") return { title: "작업 기록을 불러오고 있어요" };
    return state === "offline"
      ? { title: "이 주의 기록을 아직 확인하지 못했어요", body: "작업한 컴퓨터에서 연결기를 실행해 주세요.", actions: [{ id: "agents", label: "연결 상태 보기" }] }
      : { title: "AI를 연결하면 여기에 기록이 모여요", actions: [{ id: "agents", label: "에이전트 연결" }] };
  }
  if (view === "requests") {
    const tokens = report.tokens === null ? "보고된 토큰 수는 아직 없어요." : `보고된 토큰 합계는 ${report.tokens.toLocaleString("ko-KR")}개예요.`;
    return { title: `이 주에 기록된 요청 ${report.requests.toLocaleString("ko-KR")}건`,
      body: `${agent} 기준이에요. ${tokens}`, actions: [{ id: "calendar", label: "이 주 달력 보기" }] };
  }
  const peaks = peakDayIndices(report.days.map(day => day.active));
  if (!peaks.length) {
    if (!report.requests) return { title: "이 주에 기록된 요청이 없어요", body: `${agent}의 기록을 다른 주에서도 살펴볼 수 있어요.` };
    return { title: report.durationKnown ? "이 주에 집계된 작업 시간은 0초예요" : "작업 시간을 아직 확인할 수 없어요",
      body: `요청 ${report.requests}건 중 시작과 종료가 확인된 요청은 ${report.measuredRequests}건이에요.`,
      actions: [{ id: "calendar", label: "이 주 달력 보기" }] };
  }
  const first = peaks[0];
  const duration = formatElapsed(report.days[first].active);
  const peakNames = peaks.map(i => weekdays[i]).join("·");
  return {
    title: peaks.length === 1 ? `${weekdays[first]}요일의 업무 기록이 가장 길어요` : `${peakNames}요일의 업무 기록이 가장 길어요`,
    body: peaks.length === 1 ? `${agent}의 AI 작업이 ${duration} 기록됐어요.` : `AI 작업이 각각 ${duration} 기록됐어요. 요일을 눌러 작업을 살펴보세요.`,
    days: report.days.map((day, i) => ({
      label: weekdays[i], value: day.active, detail: day.start > now ? "예정" : day.start > lastSyncedAt || !day.durationKnown ? "미확인" : formatElapsed(day.active),
      active: peaks.includes(i), actionId: peaks.length > 1 && peaks.includes(i) ? "day/" + workDateKey(day.start) : undefined,
    })),
    actions: peaks.length === 1 ? [{ id: "day/" + workDateKey(report.days[first].start), label: rangeFormat.format(report.days[first].start) + " 작업 보기" }] : [],
  };
}

export function WorkOverview({ report, provider, now, lastSyncedAt, state, weekOffset, onWeekChange, syncNote }: Props) {
  const [factor, setFactor] = useWorkdayFactor();
  const [view, setView] = useState<View>("calendar");
  const calendarTab = useRef<HTMLButtonElement>(null);
  const { days } = report;
  const agent = provider === "all" ? "전체 에이전트" : agentNames[provider];
  const currentYear = new Date(now).getFullYear();
  const range = days.some(day => new Date(day.start).getFullYear() !== currentYear) ? dateFormat : rangeFormat;
  const weekKnown = lastSyncedAt > 0 && lastSyncedAt >= days[0].start;
  const measured = weekKnown && report.durationKnown;
  const active = measured ? formatElapsed(report.active) : weekKnown ? "시간 미확인" : "—";
  const maxDay = Math.max(...days.map(day => day.active));
  const status = syncNote ?? (state === "loading" && weekKnown ? "저장된 기록 기준" : undefined);

  return <div className={s.overview}>
    <section className={s.hero} aria-labelledby="work-overview-title">
      <div className={s.heroHead}>
        <h1 id="work-overview-title">{weekOffset === 0 ? "이번 주 일에 쓴 시간" : "일에 쓴 시간"}</h1>
        <span className={s.scope}><Layers3 size={14} aria-hidden="true" />{agent}</span>
      </div>
      <div className={s.heroBody}>
        <p className={s.total} aria-label={"일에 쓴 시간 · AI 작업 기준 " + active} data-unknown={!measured || undefined}>
          {active.split(/(\d+)/).map((part, i) => /\d/.test(part) ? <b key={i}>{part}</b> : <span key={i}>{part}</span>)}
        </p>
        {measured && !status && maxDay > 0 && <div className={s.spark} aria-hidden="true">
          {days.map(day => <i key={day.start} data-used={day.active > 0 || undefined}
            style={{ height: day.active > 0 ? Math.max(8, day.active / maxDay * 100) + "%" : "2px" }} />)}
        </div>}
        {(status || !weekKnown) && <span className={s.awaiting}>{status || "이 주의 기록 확인 전"}</span>}
      </div>
      <p className={s.basis}>연결한 AI 작업 기준 · 겹친 구간은 한 번만 집계{weekKnown && report.measuredRequests < report.requests && <> · 시간 확인 {report.measuredRequests}/{report.requests}건</>}</p>
      <dl className={s.metrics}>
        <div><dt>요청별 시간 합계</dt><dd>{measured ? formatElapsed(report.total) : "—"}</dd></div>
        <div><dt>요청 수</dt><dd>{weekKnown ? report.requests.toLocaleString("ko-KR") + "건" : "—"}</dd></div>
        <div><dt>보고된 토큰</dt><dd>{weekKnown && report.tokens != null ? report.tokens.toLocaleString("ko-KR") : "—"}</dd></div>
      </dl>
    </section>

    <section className={s.calendar} aria-labelledby="work-weekly-title">
      <div className={s.calendarHead}>
        <h2 id="work-weekly-title">{view === "calendar" ? "요일별 AI 누적 시간" : "유리의 브리핑"}</h2>
        <div className={s.weekNav} role="group" aria-label="조회할 주">
          <button type="button" aria-label="이전 주" onClick={() => onWeekChange(weekOffset - 1)}><ChevronLeft size={16} /></button>
          <span aria-live="polite">{range.formatRange(days[0].start, days[6].start)}</span>
          <button type="button" aria-label="다음 주" disabled={weekOffset === 0} onClick={() => onWeekChange(Math.min(0, weekOffset + 1))}><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className={s.questions} role="group" aria-label="Work 브리핑 질문">
        {views.map(([id, label]) => <button type="button" key={id} ref={id === "calendar" ? calendarTab : undefined}
          aria-pressed={view === id} aria-controls="work-week-answer" onClick={() => setView(id)}>{label}</button>)}
      </div>
      <div id="work-week-answer">
      {view === "calendar" ? <><ol className={s.days} aria-label="요일별 AI 작업 시간과 사람 업무 시간 환산 비율">
        {days.map((day, i) => {
          const date = new Date(day.start);
          const today = day.start <= now && now < day.end;
          const future = day.start > now;
          const available = weekKnown && !future && day.start <= lastSyncedAt;
          const measured = available && day.durationKnown;
          const estimate = workdayEstimate(day.total, factor);
          const percent = estimate.percent > 0 && estimate.percent < 1 ? "<1%" : Math.floor(estimate.percent).toLocaleString("ko-KR") + "%";
          const dateTime = workDateKey(day.start);
          const dateLabel = dateFormat.format(date) + " " + weekdays[i] + "요일";
          const stamp = <time aria-label={dateLabel} dateTime={dateTime}>
              <span className={s.weekday}>{weekdays[i]}</span>
              <span className={s.dayGhost} data-empty={!measured || estimate.fill === 0 || undefined}>
                <CalendarGhost progress={measured ? estimate.fill : 0} /><b>{date.getDate()}</b>
              </span>
            </time>;
          return <li key={day.start} aria-current={today ? "date" : undefined} data-future={future || undefined}>
            {available ? <a className={s.dayLink} href={"#work/tasks/" + dateTime} onClick={followAppLink} aria-label={dateLabel + " 작업 보기"}>{stamp}</a> : stamp}
            <strong className={s.percent} title={measured ? "사람 업무 시간 환산 추정 " + formatElapsed(estimate.humanMs) : undefined}>
              {measured ? percent : "—"}
            </strong>
            {available && <span className={s.amount}>{measured ? formatElapsed(day.total) : "미확인"}</span>}
          </li>;
        })}
      </ol>
      <WorkdayBasis factor={factor} onChange={setFactor} /></> : <YuriSurface tone="work"
        card={answer(view, report, state, lastSyncedAt, agent, now)} onAction={id => {
          if (id === "agents") navigateAppRoute("#work/agents");
          if (id === "calendar") { setView("calendar"); calendarTab.current?.focus(); }
          if (id.startsWith("day/")) navigateAppRoute("#work/tasks/" + id.slice(4));
        }} />}
      </div>
    </section>
  </div>;
}
