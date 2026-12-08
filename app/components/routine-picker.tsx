"use client";

import { BookOpen, Check, Flame, Headphones, Leaf, Plus } from "lucide-react";
import { useEffect, useRef } from "react";
import styles from "./routine-picker.module.css";

type Props = {
  progress: number;
  routines: { id: string; name: string; minutes: number; icon: number }[];
  selectedId?: string;
  timerId?: string;
  onChoose: (id: string) => void;
  onCreate: () => void;
};

const icons = [BookOpen, Flame, Leaf, Headphones];

export function RoutinePicker({ progress, routines, selectedId, timerId, onChoose, onCreate }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const percent = Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.floor(progress))) : 0;

  useEffect(() => {
    const initial = panel.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]:enabled')
      ?? panel.current?.querySelector<HTMLButtonElement>("button:enabled");
    initial?.focus({ preventScroll: true });
    initial?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);

  return <div className={styles.picker} ref={panel}>
    <p className={styles.metric}>이번 주 목표 달성률 <strong>{percent}%</strong></p>
    {timerId && <p className={styles.note}>다른 루틴을 고르려면 현재 타이머를 먼저 저장해 주세요.</p>}
    {routines.length > 0 ? <ul className={styles.choices}>
      {routines.map(routine => {
        const Icon = icons[routine.icon] ?? Leaf;
        const selected = routine.id === (timerId ?? selectedId);
        return <li key={routine.id}>
          <button type="button" className={styles.choice} aria-pressed={selected}
            disabled={!!timerId && routine.id !== timerId}
            onClick={() => onChoose(routine.id)}>
            <span className={styles.icon}><Icon size={17} aria-hidden="true" /></span>
            <span className={styles.details}><strong>{routine.name}</strong><small>주간 목표 {routine.minutes}분</small></span>
            {selected && <Check className={styles.check} size={16} aria-hidden="true" />}
          </button>
        </li>;
      })}
    </ul> : <p className={styles.empty}>아직 등록한 루틴이 없어요.</p>}
    {!timerId && <div className={styles.footer}>
      <button type="button" onClick={onCreate}>
        <Plus size={16} aria-hidden="true" />{routines.length ? "루틴 추가" : "첫 루틴 만들기"}
      </button>
    </div>}
  </div>;
}
