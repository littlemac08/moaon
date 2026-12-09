import { ChevronDown, Clapperboard, Play, Plus } from "lucide-react";
import type { RefObject } from "react";
import { ClipFrame, type ClipFrameSource } from "./clip-thumbnail";
import styles from "./today-action.module.css";

type Props = {
  bannerRef: RefObject<HTMLElement | null>;
  routine?: { name: string; minutes: number };
  timerState: "running" | "paused" | null;
  elapsed: string;
  record?: { name: string; date: string; seconds: number };
  today: string;
  practicedDays: number;
  momentClip?: ClipFrameSource;
  momentLoading: boolean;
  pickerOpen: boolean;
  onChange: (button: HTMLButtonElement) => void;
  onMoment: () => void;
};

function savedDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return [minutes && `${minutes}분`, remainder && `${remainder}초`].filter(Boolean).join(" ") || "0초";
}

export function TodayAction({ bannerRef, routine, timerState, elapsed, record, today, practicedDays, momentClip, momentLoading, pickerOpen, onChange, onMoment }: Props) {
  const recordDay = record && (record.date === today ? "오늘" : `${Number(record.date.slice(5, 7))}월 ${Number(record.date.slice(8))}일`);
  const momentAction = momentLoading ? "영상 담는 중…" : momentClip ? "미리보기" : "이 루틴에 영상 담기";

  return <section ref={bannerRef} className={`page-heading duck-hero daily-heading today-action ${styles.card}`} aria-labelledby="today-action-title">
    <header className={styles.header}>
      <div className={styles.copy}>
        <div className={styles.selection}>
          <span>{routine ? "현재 선택한 루틴" : "나의 루틴"}</span>
          <button type="button" className={styles.change} aria-haspopup="dialog" aria-expanded={pickerOpen}
            onClick={event => onChange(event.currentTarget)}>
            <span>{routine ? "변경" : "루틴 추가"}<ChevronDown size={13} aria-hidden="true" /></span>
          </button>
        </div>
        <h1 id="today-action-title" title={routine?.name}>{routine?.name ?? "아직 등록된 루틴이 없어요"}</h1>
        {routine && <p className={styles.goal}>주간 목표 {routine.minutes}분{practicedDays > 0 && <span>이번 주 {practicedDays}일 실천</span>}</p>}
      </div>
      <span className={styles.mascot} aria-hidden="true"><img src="/yuri-app-mark.svg" alt="" /></span>
    </header>
    {timerState ? <div className={`${styles.next} ${styles.timer}`}>
      <span>{timerState === "running" ? "집중 중" : "잠시 쉬는 중"}</span>
      <span role="timer" aria-label={`집중 시간 ${elapsed}`}>{elapsed}</span>
    </div> : record && <button type="button" className={styles.momentCard} onClick={onMoment}
      disabled={momentLoading} aria-busy={momentLoading || undefined} aria-haspopup={momentClip ? "dialog" : undefined}>
      <span className={styles.frame} aria-hidden="true">
        {momentClip ? <ClipFrame {...momentClip} /> : <Clapperboard size={18} strokeWidth={1.7} />}
      </span>
      <span className={styles.momentCopy}>
        <span className={styles.momentDate}><time dateTime={record.date}>{recordDay}</time> · 모먼트</span>
        <span className={styles.record}><strong title={record.name}>{record.name}</strong><span>{savedDuration(record.seconds)}</span></span>
      </span>
      <span className={styles.momentAction}>
        {momentClip ? <Play size={12} fill="currentColor" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
        {momentAction}
      </span>
    </button>}
  </section>;
}
