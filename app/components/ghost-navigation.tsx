"use client";

import {
  Activity, ArrowLeft, ArrowRight, BarChart3, Bot, BriefcaseBusiness,
  Check, ChevronRight, Ellipsis, Film, MessageCircle, House, LayoutGrid, Leaf, ListChecks,
  MessagesSquare, Plug, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { WeeklyDockGhost } from "./calendar-ghost";
import { unpairedLifeMood, weeklyDockBalance, type BriefingData, type DayBalance } from "./home-briefing";
import { useYuriHint } from "./use-yuri-hint";
import { getYuriReply } from "./yuri-conversation";
import { YuriComposer, YuriTranscript, type YuriTurn } from "./yuri-chat";
import s from "./ghost-navigation.module.css";

export type GhostView = "closed" | "menu" | "routines" | "agents" | "briefing" | "chat";
type Space = "home" | "life" | "work";
type Submenu = "routines" | "agents" | "briefing";
type Destination = { hash: string; label: string; icon: LucideIcon };
type Props = {
  space: Space;
  route: string;
  progress: number;
  briefingData: BriefingData;
  away: boolean;
  disabled: boolean;
  view: GhostView;
  onViewChange: (view: GhostView) => void;
  onNavigate: (hash: string) => void;
  hintsEnabled: boolean;
  showLifeBriefing: boolean;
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

const weeklyMoodDescription: Record<DayBalance, string> = {
  life: "천사 유리. 이번 주에는 나를 위해 쓴 시간이 더 많아요.",
  work: "악마 유리. 이번 주에는 일에 쓴 시간이 더 많아요.",
  balanced: "초록 유리. 이번 주에는 Life와 Work의 시간이 균형을 이루었어요.",
  empty: "아직 이번 주에 기록한 시간이 없어요.",
  unknown: "이번 주 균형을 확인할 기록을 기다리고 있어요.",
  mixed: "이번 주 Life와 Work를 모두 기록했어요.",
};

export function GhostNavigation({ space, route, progress, briefingData, away, disabled, view, onViewChange, onNavigate, hintsEnabled, showLifeBriefing, children }: Props) {
  const [turns, setTurns] = useState<YuriTurn[]>([]);
  const [draft, setDraft] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnToSubmenu = useRef<Submenu | "chat" | null>(null);
  const panelId = useId();
  const open = view !== "closed" && !away && !disabled;
  const canPrompt = hintsEnabled && !away && !disabled;
  const hint = useYuriHint(space, canPrompt, open, briefingData);
  const { ready, routineError, routine, work: workSummary, todayKey } = briefingData;
  const lifeMs = ready && !routineError ? routine.weekSeconds * 1000 : null;
  const lifeMood = unpairedLifeMood(lifeMs, workSummary.state);
  const mood = lifeMood ?? weeklyDockBalance(lifeMs, workSummary, todayKey);
  const moodDescription = lifeMood === "life" ? "천사 유리. 이번 주 나를 위한 시간을 기록했어요." : weeklyMoodDescription[mood];
  const chat = view === "chat";
  const submenu = view === "routines" || view === "agents" || view === "briefing";
  const submenuTitle = view === "briefing" ? "유리의 루틴 브리핑" : view === "routines" ? "루틴 선택" : "에이전트 선택";
  const title = chat ? "유리와 대화" : submenu ? submenuTitle : space === "home" ? "공간 선택" : space === "life" ? "Life 메뉴" : "Work 메뉴";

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

  // On mobile the keyboard can resize only the visual viewport, leaving fixed controls behind it.
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = stage.current;
    if (!open || !viewport || !element) return;
    function fitViewport() {
      if (!viewport || !element) return;
      const inset = viewport.scale === 1 ? Math.max(0, document.documentElement.clientHeight - viewport.height - viewport.offsetTop) : 0;
      element.style.bottom = inset + "px";
      element.style.setProperty("--yuri-visible-height", viewport.height + "px");
      element.toggleAttribute("data-keyboard", inset > 100);
    }
    fitViewport();
    viewport.addEventListener("resize", fitViewport);
    viewport.addEventListener("scroll", fitViewport);
    return () => {
      viewport.removeEventListener("resize", fitViewport);
      viewport.removeEventListener("scroll", fitViewport);
      element.style.removeProperty("bottom");
      element.style.removeProperty("--yuri-visible-height");
      element.removeAttribute("data-keyboard");
    };
  }, [open]);

  function ask(value: string) {
    const question = value.trim();
    if (!question) return;
    const previous = turns[turns.length - 1];
    const answer = getYuriReply(question, previous?.topic ?? null, briefingData);
    setTurns([...turns.slice(-19), { ...answer, id: (previous?.id ?? 0) + 1, question }]);
    setDraft("");
    onViewChange("chat");
  }

  function close() {
    onViewChange("closed");
    trigger.current?.focus({ preventScroll: true });
  }
  function destination(item: Destination, className: string, description?: string) {
    const Icon = item.icon;
    const current = item.hash === route || (item.hash === "#work/tasks" && (route.startsWith("#work/tasks/") || route.startsWith("#work/chat/")));
    const descriptionId = description ? panelId + "-" + item.label : undefined;
    return <a key={item.hash} href={item.hash} className={className} data-destination={item.hash}
      aria-label={description ? item.label : undefined} aria-describedby={descriptionId}
      aria-current={current ? "page" : undefined} onClick={event => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        close();
        onNavigate(item.hash);
      }}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{item.label}</span>
      {current ? <Check className={s.end} size={14} aria-hidden="true" /> : <ArrowRight className={s.end} size={14} aria-hidden="true" />}
      {description && <small id={descriptionId}>{description}</small>}
    </a>;
  }
  const target = space === "life" ? "routines" : "agents";
  const PickIcon = space === "life" ? ListChecks : Bot;

  return <div ref={stage} className={s.stage}>
    <div ref={anchor} className={s.anchor} data-space={space} data-away={away || undefined}
      aria-hidden={away || undefined} inert={away || disabled}>
      {open && <section id={panelId} className={s.bubble} data-chat={chat || undefined} role="dialog" aria-labelledby={panelId + "-title"}>
        <div className={s.surface}>
          <header className={s.header}>
            {(submenu || chat) && <button type="button" className={s.iconButton} aria-label="메뉴로 돌아가기" onClick={() => {
              returnToSubmenu.current = view;
              onViewChange("menu");
            }}><ArrowLeft size={17} aria-hidden="true" /></button>}
            <h2 id={panelId + "-title"}>{title}</h2>
            <button type="button" className={s.iconButton} aria-label="말풍선 닫기" onClick={close}><X size={17} aria-hidden="true" /></button>
          </header>
          {chat ? <YuriTranscript turns={turns} tone={space} onAction={target => { close(); onNavigate(target); }} />
            : submenu ? children : space === "home" ? <nav className={s.spaces} aria-label="공간 선택">
            {destination(life, s.spaceLink, "나를 위해 쓴 시간")}
            {destination(work, s.spaceLink, "일에 쓴 시간")}
          </nav> : <>
            <nav className={s.pages} aria-label={title}>
              {(space === "life" ? lifePages : workPages).map(item => destination(item, s.choice))}
              <button type="button" className={s.choice} data-submenu={target} onClick={() => onViewChange(target)}>
                <PickIcon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{space === "life" ? "루틴 선택" : "에이전트 선택"}</span>
                <ChevronRight className={s.end} size={14} aria-hidden="true" />
              </button>
              {space === "life" && showLifeBriefing && <button type="button" className={s.choice} data-submenu="briefing" onClick={() => onViewChange("briefing")}>
                <MessagesSquare size={18} strokeWidth={1.8} aria-hidden="true" /><span>유리의 루틴 브리핑</span>
                <ChevronRight className={s.end} size={14} aria-hidden="true" />
              </button>}
            </nav>
            <nav className={s.switches} aria-label="공간 이동">
              {[home, space === "life" ? work : life].map(item => destination(item, s.switchLink))}
            </nav>
          </>}
          {(view === "menu" || chat) && <YuriComposer draft={draft} onDraft={setDraft} onAsk={ask}
            chat={chat} lastTopic={turns[turns.length - 1]?.topic} onResume={() => onViewChange("chat")} />}
        </div>
      </section>}
      <button ref={trigger} data-ghost-trigger data-idle={canPrompt && !open || undefined} type="button" className={s.trigger} disabled={disabled || away}
        aria-label={open ? "유리 메뉴와 대화 닫기" : "유리 메뉴와 대화 열기"} title={open ? "유리 메뉴와 대화 닫기" : "유리 메뉴와 대화 열기"}
        aria-description={[moodDescription, hint].filter(Boolean).join(" ")} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
        onClick={() => open ? close() : onViewChange("menu")}>
        {hint && <span className={s.message} data-ghost-hint aria-hidden="true"><MessageCircle size={15} strokeWidth={1.8} /><span>{hint}</span></span>}
        <WeeklyDockGhost className={s.ghost} progress={progress} balance={mood} />
        <span className={s.indicator} aria-hidden="true">{open ? <X size={12} /> : <Ellipsis size={14} />}</span>
      </button>
    </div>
  </div>;
}
