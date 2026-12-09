"use client";

import { BookOpen, ChevronLeft, ChevronRight, Clock3, Flame, Headphones, Leaf } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { YuriWater } from "./yuri-water";
import { formatElapsed } from "../../lib/work-activity";
import styles from "./weekly-summary.module.css";

type Routine = { id: string; name: string; icon: number; color: string; minutes: number | null; seconds: number };
type Props = {
  routines: Routine[];
  total: number;
  goal: number;
  progress: number;
  week: { start: string; end: string };
};

const icons = [BookOpen, Flame, Leaf, Headphones];
const cardsPerPage = 3;

function duration(seconds: number) {
  return seconds > 0 && seconds < 60 ? `${Math.floor(seconds)}초` : `${Math.floor(seconds / 60)}분`;
}

function RoutineCard({ routine }: { routine: Routine }) {
  const Icon = routine.minutes === null ? Clock3 : icons[routine.icon] ?? Leaf;
  const percent = routine.minutes ? Math.min(100, routine.seconds / (routine.minutes * 60) * 100) : 0;
  return <li className={styles.routine} data-color={routine.color}>
    <span className={styles.icon} aria-hidden="true"><Icon size={17} strokeWidth={1.8} /></span>
    <h3 title={routine.name}>{routine.name}</h3>
    <div className={styles.time}><strong>{duration(routine.seconds)}</strong><span>{routine.minutes === null ? "이전 루틴" : `목표 ${routine.minutes}분`}</span></div>
    {routine.minutes !== null && <span className={styles.track} aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>}
  </li>;
}

export function WeeklySummary({ routines, total, goal, progress, week }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const railId = useId();
  const pageCount = Math.ceil(routines.length / cardsPerPage);
  const hasPages = pageCount > 1;
  const position = useRef({ width: 0, page: 0 });
  const [scrollPage, setScrollPage] = useState(0);
  const page = Math.max(0, Math.min(scrollPage, pageCount - 1));

  useLayoutEffect(() => {
    const view = rail.current;
    if (!view) {
      position.current = { width: 0, page: 0 };
      setScrollPage(0);
      return;
    }
    function alignPage(element: HTMLDivElement) {
      const index = Math.min(position.current.page, pageCount - 1);
      const target = element.children[index] as HTMLElement;
      element.scrollTo({ left: target.offsetLeft, behavior: "instant" });
      position.current = { width: element.clientWidth, page: index };
      setScrollPage(index);
    }
    alignPage(view);
    const observer = new ResizeObserver(() => {
      if (view.clientWidth !== position.current.width) alignPage(view);
    });
    observer.observe(view);
    return () => observer.disconnect();
  }, [pageCount]);

  function syncPage() {
    const view = rail.current;
    if (!view || view.clientWidth !== position.current.width) return;
    const distance = view.scrollWidth - view.clientWidth;
    const index = distance ? Math.round(view.scrollLeft / distance * (pageCount - 1)) : 0;
    position.current.page = Math.max(0, Math.min(index, pageCount - 1));
    setScrollPage(position.current.page);
  }

  function goTo(index: number) {
    const view = rail.current;
    if (!view) return;
    const target = view.children[index] as HTMLElement | undefined;
    if (target) view.scrollTo({ left: target.offsetLeft });
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!hasPages || event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowLeft": goTo(page - 1); break;
      case "ArrowRight": goTo(page + 1); break;
      case "Home": goTo(0); break;
      case "End": goTo(pageCount - 1); break;
      default: return;
    }
    event.preventDefault();
  }

  return <section className={`summary-card ${styles.summary}`} aria-labelledby="weekly-summary-title">
    <header className={styles.heading}>
      <div className={styles.title}>
        <h2 id="weekly-summary-title">나를 위해 쓴 시간</h2>
        <span>이번 주 {formatElapsed(total * 1000)}</span>
      </div>
      <span className={styles.dates}>
        <time dateTime={week.start}>{week.start.slice(5).replace("-", ".")}</time>
        {" – "}
        <time dateTime={week.end}>{week.end.slice(5).replace("-", ".")}</time>
      </span>
    </header>

    <div className={styles.layout}>
      {routines.length ? <div id={railId} ref={rail} className={styles.rail} role="region" aria-label="루틴별 집중 시간"
        data-paged={hasPages || undefined} tabIndex={hasPages ? 0 : undefined} onKeyDown={handleKey} onScroll={syncPage}>
        {Array.from({ length: pageCount }, (_, index) => <ul key={index} className={styles.routines}
          aria-label={hasPages ? `루틴 ${index * cardsPerPage + 1}–${Math.min((index + 1) * cardsPerPage, routines.length)}` : undefined}
          aria-hidden={index !== page || undefined}>
          {routines.slice(index * cardsPerPage, (index + 1) * cardsPerPage).map(routine => <RoutineCard key={routine.id} routine={routine} />)}
        </ul>)}
      </div> : <div className={styles.empty}>등록한 루틴이 없어요.</div>}

      <div className={styles.achievement} role="img" aria-label={goal ? `주간 달성률 ${progress}%` : "주간 달성률, 목표 미설정"}
        data-complete={goal > 0 && progress >= 100 || undefined}>
        <YuriWater progress={goal ? progress : 0} className={styles.ghost} appIcon outlined />
        <strong className={styles.percent} aria-hidden="true">{goal ? <>{progress}<small>%</small></> : "–"}</strong>
      </div>
      {hasPages && <div className={styles.pager} role="group" aria-label="루틴 카드 페이지">
        <button type="button" aria-label="이전 루틴 카드" aria-controls={railId} aria-disabled={page === 0} onClick={() => goTo(page - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <span role="status" aria-atomic="true"><span aria-hidden="true">{page + 1} / {pageCount}</span><span className={styles.srOnly}>전체 {pageCount}쪽 중 {page + 1}쪽</span></span>
        <button type="button" aria-label="다음 루틴 카드" aria-controls={railId} aria-disabled={page === pageCount - 1} onClick={() => goTo(page + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>}
    </div>
  </section>;
}
