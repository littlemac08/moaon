"use client";

import { BookOpen, Check, Flame, Headphones, Leaf, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { YuriWater } from "./yuri-water";
import styles from "./routine-picker.module.css";

type Props = {
  progress: number;
  routines: { id: string; name: string; minutes: number; icon: number }[];
  selectedId?: string;
  timerId?: string;
  encouragementEnabled?: boolean;
  open: boolean;
  opener: RefObject<HTMLButtonElement | null>;
  onOpenChange: (open: boolean) => void;
  onChoose: (id: string) => void;
  onCreate: () => void;
};

const icons = [BookOpen, Flame, Leaf, Headphones];
const encouragements = ["오늘도 함께해요", "천천히 해도 돼요", "한 걸음씩 가요", "응원하고 있어요", "잠깐 쉬어도 돼요"];

export function RoutinePicker({ progress, routines, selectedId, timerId, encouragementEnabled = false, open, opener, onOpenChange, onChoose, onCreate }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const percent = Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.floor(progress))) : 0;
  const lastMessage = useRef<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const showMessage = encouragementEnabled && !open && !!message;

  useEffect(() => {
    if (!encouragementEnabled || open) {
      setMessage(null);
      return;
    }
    let timeout: number;
    function schedule() {
      window.clearTimeout(timeout);
      setMessage(null);
      if (document.hidden) return;
      const delay = lastMessage.current === null ? 6000 + Math.random() * 4000 : 30000 + Math.random() * 25000;
      timeout = window.setTimeout(() => {
        if (document.hidden) return;
        const index = lastMessage.current === null
          ? Math.floor(Math.random() * encouragements.length)
          : (lastMessage.current + 1) % encouragements.length;
        lastMessage.current = index;
        setMessage(encouragements[index]);
        timeout = window.setTimeout(schedule, 3600);
      }, delay);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [encouragementEnabled, open]);

  useEffect(() => {
    if (!open) return;
    const initial = panel.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]:enabled')
      ?? panel.current?.querySelector<HTMLButtonElement>("li button:enabled, [data-create]")
      ?? panel.current?.querySelector<HTMLButtonElement>("button");
    initial?.focus({ preventScroll: true });
    if (initial?.closest("li")) initial.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [open, onOpenChange]);

  function close() {
    onOpenChange(false);
    (opener.current ?? trigger.current)?.focus({ preventScroll: true });
  }

  return <div ref={box} className={styles.picker}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onOpenChange(false); }}
    onKeyDown={event => {
      if (open && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    }}>
    {showMessage && <span className={styles.encouragement} aria-hidden="true">{message}</span>}
    <button ref={trigger} type="button" className={styles.trigger} data-speaking={showMessage || undefined} aria-haspopup="dialog"
      title="루틴 선택" aria-label={`루틴 선택, 이번 주 목표 달성률 ${percent}%`}
      aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => onOpenChange(!open)}>
      <YuriWater progress={percent} className={`progress-yuri ${styles.yuri}`} appIcon outlined />
    </button>
    {open && <div id={panelId} ref={panel} role="dialog" aria-labelledby={`${panelId}-heading`} className={styles.bubble}>
      <div className={styles.surface}>
        <header className={styles.heading}>
          <div>
            <h2 id={`${panelId}-heading`}>어떤 루틴을 할까요?</h2>
            <p className={styles.metric}>이번 주 목표 달성률 <strong>{percent}%</strong></p>
          </div>
          <button className={styles.close} type="button" onClick={close} aria-label="루틴 선택 닫기"><X size={17} aria-hidden="true" /></button>
        </header>
        {timerId && <p className={styles.note}>다른 루틴을 고르려면 현재 타이머를 먼저 저장해 주세요.</p>}
        {routines.length > 0 ? <ul className={styles.choices}>
          {routines.map(routine => {
            const Icon = icons[routine.icon] ?? Leaf;
            const selected = routine.id === (timerId ?? selectedId);
            return <li key={routine.id}>
              <button type="button" className={styles.choice} aria-pressed={selected}
                disabled={!!timerId && routine.id !== timerId}
                onClick={() => { close(); onChoose(routine.id); }}>
                <span className={styles.icon}><Icon size={17} aria-hidden="true" /></span>
                <span className={styles.details}><strong>{routine.name}</strong><small>주간 목표 {routine.minutes}분</small></span>
                {selected && <Check className={styles.check} size={16} aria-hidden="true" />}
              </button>
            </li>;
          })}
        </ul> : <p className={styles.empty}>아직 등록한 루틴이 없어요.</p>}
        {!timerId && <div className={styles.footer}>
          <button type="button" data-create onClick={() => { close(); onCreate(); }}>
            <Plus size={16} aria-hidden="true" />{routines.length ? "루틴 추가" : "첫 루틴 만들기"}
          </button>
        </div>}
      </div>
    </div>}
  </div>;
}
