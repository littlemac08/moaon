"use client";

import { ChevronLeft, ChevronRight, Layers3 } from "lucide-react";
import { agentNames, formatElapsed, workdayEstimate, type weeklyWorkReport, type Provider } from "../../lib/work-activity";
import { CalendarGhost } from "./calendar-ghost";
import { WorkdayBasis, useWorkdayFactor } from "./workday-basis";
import s from "./work-overview.module.css";

type Props = {
  report: ReturnType<typeof weeklyWorkReport>;
  provider: Provider | "all";
  now: number;
  hasData: boolean;
  weekOffset: number;
  syncNote?: string;
  onWeekChange: (offset: number) => void;
};

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];
const dateFormat = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "short", day: "numeric" });
const rangeFormat = new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" });

export function WorkOverview({ report, provider, now, hasData, weekOffset, onWeekChange, syncNote }: Props) {
  const [factor, setFactor] = useWorkdayFactor();
  const { days } = report;
  const agent = provider === "all" ? "전체 에이전트" : agentNames[provider];
  const currentYear = new Date(now).getFullYear();
  const range = days.some(day => new Date(day.start).getFullYear() !== currentYear) ? dateFormat : rangeFormat;
  const total = hasData ? formatElapsed(report.total) : "—";
  const maxDay = Math.max(...days.map(day => day.total));

  return <div className={s.overview}>
    <section className={s.hero} aria-labelledby="work-overview-title">
      <div className={s.heroHead}>
        <h1 id="work-overview-title">주간 누적 사용 시간</h1>
        <span className={s.scope}><Layers3 size={14} aria-hidden="true" />{agent}</span>
      </div>
      <div className={s.heroBody}>
        <p className={s.total} aria-label={"주간 누적 사용 시간 " + total}>
          {total.split(/(\d+)/).map((part, i) => /\d/.test(part) ? <b key={i}>{part}</b> : <span key={i}>{part}</span>)}
        </p>
        {hasData && !syncNote && maxDay > 0 && <div className={s.spark} aria-hidden="true">
          {days.map(day => <i key={day.start} data-used={day.total > 0 || undefined}
            style={{ height: day.total > 0 ? Math.max(8, day.total / maxDay * 100) + "%" : "2px" }} />)}
        </div>}
        {(syncNote || !hasData) && <span className={s.awaiting}>{syncNote || "사용 기록 대기 중"}</span>}
      </div>
      <dl className={s.metrics}>
        <div><dt>겹침 제외 시간</dt><dd>{hasData ? formatElapsed(report.active) : "—"}</dd></div>
        <div><dt>요청 수</dt><dd>{hasData ? report.requests.toLocaleString("ko-KR") + "건" : "—"}</dd></div>
        <div><dt>보고된 토큰</dt><dd>{hasData && report.tokens != null ? report.tokens.toLocaleString("ko-KR") : "—"}</dd></div>
      </dl>
    </section>

    <section className={s.calendar} aria-labelledby="work-weekly-title">
      <div className={s.calendarHead}>
        <h2 id="work-weekly-title">요일별 사용 현황</h2>
        <div className={s.weekNav} role="group" aria-label="조회할 주">
          <button type="button" aria-label="이전 주" onClick={() => onWeekChange(weekOffset - 1)}><ChevronLeft size={16} /></button>
          <span aria-live="polite">{range.formatRange(days[0].start, days[6].start)}</span>
          <button type="button" aria-label="다음 주" disabled={weekOffset === 0} onClick={() => onWeekChange(Math.min(0, weekOffset + 1))}><ChevronRight size={16} /></button>
        </div>
      </div>
      <ol className={s.days} aria-label="요일별 AI 작업 시간과 사람 업무 시간 환산 비율">
        {days.map((day, i) => {
          const date = new Date(day.start);
          const today = day.start <= now && now < day.end;
          const future = day.start > now;
          const measured = hasData && !future;
          const estimate = workdayEstimate(day.total, factor);
          const percent = estimate.percent > 0 && estimate.percent < 1 ? "<1%" : Math.floor(estimate.percent).toLocaleString("ko-KR") + "%";
          const dateTime = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
          return <li key={day.start} aria-current={today ? "date" : undefined} data-future={future || undefined}>
            <time aria-label={dateFormat.format(date) + " " + weekdays[i] + "요일"} dateTime={dateTime}>
              <span className={s.weekday}>{weekdays[i]}</span>
              <span className={s.dayGhost} data-empty={!measured || estimate.fill === 0 || undefined}>
                <CalendarGhost progress={measured ? estimate.fill : 0} /><b>{date.getDate()}</b>
              </span>
            </time>
            <strong className={s.percent} title={measured ? "사람 업무 시간 환산 추정 " + formatElapsed(estimate.humanMs) : undefined}>
              {measured ? percent : "—"}
            </strong>
            {measured && <span className={s.amount} aria-label={"AI 작업 시간 " + formatElapsed(day.total)}>{formatElapsed(day.total)}</span>}
          </li>;
        })}
      </ol>
      <WorkdayBasis factor={factor} onChange={setFactor} />
    </section>
  </div>;
}
