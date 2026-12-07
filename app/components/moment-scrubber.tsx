"use client";

import { useEffect, useRef } from "react";
import styles from "./moment-scrubber.module.css";

type PreviewCut = { start: number; end: number; label: string };
type ScrubberProps = {
  cuts: PreviewCut[];
  time: number;
  total: number;
  activeIndex: number;
  disabled: boolean;
  onSeek: (seconds: number) => void;
};

function timestamp(seconds: number) {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const whole = Math.floor(tenths / 10);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}.${tenths % 10}`;
}

export function MomentScrubber({ cuts, time, total, activeIndex, disabled, onSeek }: ScrubberProps) {
  const list = useRef<HTMLDivElement>(null);
  const position = Math.max(0, Math.min(time, total));
  const unavailable = disabled || total <= 0;

  useEffect(() => {
    const rail = list.current;
    const selected = rail?.children[activeIndex] as HTMLButtonElement | undefined;
    if (!rail || !selected) return;
    const left = selected.offsetLeft;
    const right = left + selected.offsetWidth;
    if (left < rail.scrollLeft) rail.scrollLeft = left;
    else if (right > rail.scrollLeft + rail.clientWidth) rail.scrollLeft = right - rail.clientWidth;
  }, [activeIndex]);

  return (
    <div className={styles.scrubber}>
      <div className={styles.heading}>
        <strong>재생 위치</strong>
        <span><b>{timestamp(position)}</b> / {timestamp(total)}</span>
      </div>
      <div className={styles.bar}>
        <div className={styles.track} aria-hidden="true">
          <i className={styles.progress} style={{ width: `${total > 0 ? position / total * 100 : 0}%` }} />
          {total > 0 && cuts.slice(1).map((cut, i) =>
            <i key={i} className={styles.boundary} style={{ left: `${cut.start / total * 100}%` }} />
          )}
        </div>
        <input className={styles.range} type="range" aria-label="미리보기 재생 위치"
          min={0} max={total} step="any" value={position} disabled={unavailable}
          aria-valuetext={`${position.toFixed(1)}초 / ${total.toFixed(1)}초`}
          onChange={event => onSeek(event.currentTarget.valueAsNumber)}
          onKeyDown={event => {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              const delta = event.key === "ArrowRight" ? 0.1 : -0.1;
              onSeek(Math.min(total, Math.max(0, position + delta)));
            }
          }}
        />
      </div>
      <div ref={list} role="group" aria-label="컷 바로가기" className={styles.cuts}>
        {cuts.map((cut, i) => (
          <button key={i} type="button" disabled={unavailable} className={styles.cut}
            aria-current={i === activeIndex ? "step" : undefined}
            aria-label={`${i + 1}번 컷으로 이동 · ${cut.label} · ${timestamp(cut.start)}`}
            onClick={() => onSeek(cut.start)}>
            <b>컷 {i + 1}</b><span>{cut.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
