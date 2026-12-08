"use client";

import {
  Activity, ArrowLeft, ArrowRight, BarChart3, Bot, BriefcaseBusiness,
  Check, ChevronRight, Ellipsis, Film, Pointer, House, LayoutGrid, Leaf, ListChecks,
  MessagesSquare, Plug, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { YuriWater } from "./yuri-water";
import s from "./ghost-navigation.module.css";

export type GhostView = "closed" | "menu" | "routines" | "agents";
type Space = "home" | "life" | "work";
type Submenu = "routines" | "agents";
type Destination = { hash: string; label: string; icon: LucideIcon };
type Props = {
  space: Space;
  route: string;
  progress: number;
  away: boolean;
  disabled: boolean;
  view: GhostView;
  onViewChange: (view: GhostView) => void;
  onNavigate: (hash: string) => void;
  hintsEnabled: boolean;
  children?: ReactNode;
};

const home = { hash: "#home", label: "홈", icon: House };
const life = { hash: "#life", label: "Life", icon: Leaf };
const work = { hash: "#work", label: "Work", icon: BriefcaseBusiness };
const lifePages: Destination[] = [
  { hash: "#life", label: "오늘", icon: LayoutGrid },
  { hash: "#life/history", label: "나의 기록", icon: BarChart3 },
  { hash: "#life/moments", label: "모먼트", icon: Film },
];
const workPages: Destination[] = [
  { hash: "#work", label: "사용 현황", icon: Activity },
  { hash: "#work/tasks", label: "작업리스트", icon: MessagesSquare },
  { hash: "#work/agents", label: "에이전트 연결", icon: Plug },
];

const menuHints = {
  home: ["유리를 톡 눌러보세요", "Life와 Work, 어디로 갈까요?"],
  life: ["톡 눌러 Life 메뉴 열기", "오늘도 함께 루틴을 골라봐요", "나의 기록도 살펴볼까요?"],
  work: ["톡 눌러 Work 메뉴 열기", "에이전트를 골라볼까요?"],
} as const;

function useMenuHint(space: Space, enabled: boolean, menuOpen: boolean) {
  const [hint, setHint] = useState<{ space: Space; text: string } | null>(null);
  const next = useRef({ home: 0, life: 0, work: 0 });
  const introduced = useRef(false);

  useEffect(() => {
    if (menuOpen) introduced.current = true;
    if (!enabled || menuOpen) {
      setHint(null);
      return;
    }
    let timeout: number;
    function schedule() {
      window.clearTimeout(timeout);
      setHint(null);
      if (document.hidden) return;
      timeout = window.setTimeout(() => {
        if (document.hidden) return;
        introduced.current = true;
        const messages = menuHints[space];
        setHint({ space, text: messages[next.current[space]] });
        next.current[space] = (next.current[space] + 1) % messages.length;
        timeout = window.setTimeout(schedule, 5000);
      }, introduced.current ? 35000 : 3200);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [enabled, menuOpen, space]);

  return enabled && !menuOpen && hint?.space === space ? hint.text : null;
}

export function GhostNavigation({ space, route, progress, away, disabled, view, onViewChange, onNavigate, hintsEnabled, children }: Props) {
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnToSubmenu = useRef<Submenu | null>(null);
  const panelId = useId();
  const open = view !== "closed" && !away && !disabled;
  const canPrompt = hintsEnabled && !away && !disabled;
  const hint = useMenuHint(space, canPrompt, open);
  const submenu = view === "routines" || view === "agents";
  const submenuTitle = view === "routines" ? "루틴 선택" : "에이전트 선택";
  const title = submenu ? submenuTitle : space === "home" ? "공간 선택" : space === "life" ? "Life 메뉴" : "Work 메뉴";

  useLayoutEffect(() => {
    if (!open || view !== "menu") return;
    const preferred = returnToSubmenu.current;
    returnToSubmenu.current = null;
    const first = preferred && anchor.current?.querySelector<HTMLButtonElement>(`[data-submenu="${preferred}"]`);
    const active = anchor.current?.querySelector<HTMLElement>('[aria-current="page"]');
    (first || active || anchor.current?.querySelector<HTMLElement>("[data-destination]"))?.focus({ preventScroll: true });
  }, [open, view]);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !anchor.current?.contains(event.target)) onViewChange("closed");
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onViewChange("closed");
      trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("focusin", dismissOutside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, onViewChange]);

  function close() {
    onViewChange("closed");
    trigger.current?.focus({ preventScroll: true });
  }
  function destination(item: Destination, className: string) {
    const Icon = item.icon;
    const current = item.hash === route;
    return <a key={item.hash} href={item.hash} className={className} data-destination={item.hash}
      aria-current={current ? "page" : undefined} onClick={event => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        close();
        onNavigate(item.hash);
      }}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{item.label}</span>
      {current ? <Check className={s.end} size={14} aria-hidden="true" /> : <ArrowRight className={s.end} size={14} aria-hidden="true" />}
    </a>;
  }
  const target = space === "life" ? "routines" : "agents";
  const PickIcon = space === "life" ? ListChecks : Bot;

  return <div className={s.stage}>
    <div ref={anchor} className={s.anchor} data-space={space} data-away={away || undefined}
      aria-hidden={away || undefined} inert={away || disabled}>
      {open && <section id={panelId} className={s.bubble} role="dialog" aria-labelledby={panelId + "-title"}>
        <div className={s.surface}>
          <header className={s.header}>
            {submenu && <button type="button" className={s.iconButton} aria-label="메뉴로 돌아가기" onClick={() => {
              returnToSubmenu.current = view;
              onViewChange("menu");
            }}><ArrowLeft size={17} aria-hidden="true" /></button>}
            <h2 id={panelId + "-title"}>{title}</h2>
            <button type="button" className={s.iconButton} aria-label="말풍선 닫기" onClick={close}><X size={17} aria-hidden="true" /></button>
          </header>
          {submenu ? children : space === "home" ? <nav className={s.spaces} aria-label="공간 선택">
            {[life, work].map(item => destination(item, s.spaceLink))}
          </nav> : <>
            <nav className={s.pages} aria-label={title}>
              {(space === "life" ? lifePages : workPages).map(item => destination(item, s.choice))}
              <button type="button" className={s.choice} data-submenu={target} onClick={() => onViewChange(target)}>
                <PickIcon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{space === "life" ? "루틴 선택" : "에이전트 선택"}</span>
                <ChevronRight className={s.end} size={14} aria-hidden="true" />
              </button>
            </nav>
            <nav className={s.switches} aria-label="공간 이동">
              {[home, space === "life" ? work : life].map(item => destination(item, s.switchLink))}
            </nav>
          </>}
        </div>
      </section>}
      <button ref={trigger} data-ghost-trigger data-idle={canPrompt && !open || undefined} type="button" className={s.trigger} disabled={disabled || away}
        aria-label={open ? "메뉴 닫기" : "메뉴 열기"} title={open ? "메뉴 닫기" : "메뉴 열기"}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
        onClick={() => open ? close() : onViewChange("menu")}>
        {hint && <span className={s.message} data-ghost-hint aria-hidden="true"><Pointer size={15} strokeWidth={1.8} />{hint}</span>}
        <YuriWater className={s.ghost} progress={progress} appIcon outlined />
        <span className={s.indicator} aria-hidden="true">{open ? <X size={12} /> : <Ellipsis size={14} />}</span>
      </button>
    </div>
  </div>;
}
