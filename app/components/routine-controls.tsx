import { Check, Maximize2, PenLine, Play, Square, X } from "lucide-react";
import type { RefObject } from "react";
import styles from "./routine-controls.module.css";

type Props = {
  state: "running" | "paused" | null;
  ready: boolean;
  canRecord: boolean;
  hasWholeSecond: boolean;
  launchRef: RefObject<HTMLButtonElement | null>;
  onLaunch: () => void;
  onStop: () => void;
  onFinish: () => void;
  onManual: () => void;
};

export function RoutineControls({
  state, ready, canRecord, hasWholeSecond, launchRef, onLaunch, onStop, onFinish, onManual,
}: Props) {
  const running = state === "running";
  const launchLabel = running ? "집중 화면 열기" : state === "paused" ? "루틴 이어하기" : "루틴 시작";
  const finishLabel = hasWholeSecond ? "저장하고 종료" : "기록 없이 종료";
  const FinishIcon = hasWholeSecond ? Check : X;
  return <div className={styles.controls} role="group" aria-label="루틴 시간 기록" data-session={state ?? "idle"}>
    <button type="button" id="focus-timer" ref={launchRef} className={styles.launch}
      aria-haspopup="dialog" disabled={!ready} onClick={onLaunch}>
      <span>{launchLabel}</span>
      <span className={styles.mark} aria-hidden="true">
        {running ? <Maximize2 size={18} /> : <Play size={17} fill="currentColor" />}
      </span>
    </button>
    {state && <button type="button" className={styles.secondary} onClick={running ? onStop : onFinish}>
      {running ? <Square size={14} fill="currentColor" aria-hidden="true" /> : <FinishIcon size={17} aria-hidden="true" />}
      {running ? "중단" : finishLabel}
    </button>}
    <button type="button" className={styles.manual} aria-haspopup="dialog" disabled={!canRecord} onClick={onManual}>
      <PenLine size={15} aria-hidden="true" /> 직접 기록하기
    </button>
  </div>;
}
