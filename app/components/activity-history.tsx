"use client";

import { ChevronDown, Clock3, PenLine, Trash2 } from "lucide-react";
import { useMemo } from "react";
import styles from "./activity-history.module.css";

type Entry = { id: string; date: string; name: string; mode: string; seconds: number };
type Props = { logs: Entry[]; today: string; onDelete: (id: string) => void };

const initialCount = 4;
const calendarDate = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short" });

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  if (minutes && remainder) return `${minutes}분 ${remainder}초`;
  return minutes ? `${minutes}분` : `${remainder}초`;
}

function LogRows({ entries, onDelete }: { entries: Entry[]; onDelete: Props["onDelete"] }) {
  return <ul className={styles.list}>
    {entries.map(entry => {
      const Icon = entry.mode === "직접 기록" ? PenLine : Clock3;
      return <li key={entry.id} className={styles.row}>
        <span className={styles.modeIcon} aria-hidden="true"><Icon size={16} /></span>
        <div className={styles.entry}>
          <strong>{entry.name}</strong>
          <span>{entry.mode}</span>
        </div>
        <span className={styles.duration}>{duration(entry.seconds)}</span>
        <button type="button" className={styles.remove} aria-label={`${entry.name} 기록 삭제`}
          onClick={() => { if (window.confirm(`${entry.date}의 ‘${entry.name}’ 기록을 삭제할까요?`)) onDelete(entry.id); }}>
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </li>;
    })}
  </ul>;
}

export function ActivityHistory({ logs, today, onDelete }: Props) {
  const days = useMemo(() => {
    const groups = new Map<string, { entries: Entry[]; seconds: number }>();
    for (const entry of logs) {
      const day = groups.get(entry.date) ?? { entries: [], seconds: 0 };
      day.entries.push(entry);
      day.seconds += entry.seconds;
      groups.set(entry.date, day);
    }
    return [...groups].sort(([a], [b]) => b.localeCompare(a));
  }, [logs]);
  const previousDay = new Date(`${today}T12:00:00`);
  previousDay.setDate(previousDay.getDate() - 1);

  return <div className={styles.days} role="group" aria-label="날짜별 루틴 기록">
    {days.map(([date, { entries, seconds }]) => {
      const day = new Date(`${date}T12:00:00`);
      const label = Number.isNaN(day.getTime()) ? date : calendarDate.format(day);
      const relative = date === today ? "오늘" : day.getTime() === previousDay.getTime() ? "어제" : null;
      return <section key={date} aria-labelledby={`activity-day-${date}`}>
        <div className={styles.dayHeading}>
          <h3 id={`activity-day-${date}`}>
            {relative && <span>{relative}</span>}
            <time dateTime={date} className={relative ? styles.secondaryDate : undefined}>{label}</time>
          </h3>
          <span className={styles.dayTotal}>합계 {duration(seconds)}</span>
        </div>
        <LogRows entries={entries.slice(0, initialCount)} onDelete={onDelete} />
        {entries.length > initialCount && <details className={styles.extra}>
          <summary>
            <span className={styles.show}>이전 기록 {entries.length - initialCount}개 더 보기</span>
            <span className={styles.hide}>이전 기록 접기</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <LogRows entries={entries.slice(initialCount)} onDelete={onDelete} />
        </details>}
      </section>;
    })}
  </div>;
}
