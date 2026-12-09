"use client";

import {
  Activity, ArrowLeft, ArrowRight, BarChart3, Bot, BriefcaseBusiness,
  ChevronRight, Ellipsis, Film, MessageCircle, House, LayoutGrid, Leaf, ListChecks,
  MessagesSquare, Plug, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { WeeklyDockGhost } from "./calendar-ghost";
import { unpairedLifeMood, weeklyDockBalance, type BriefingData, type DayBalance } from "./home-briefing";
import { useYuriHint } from "./use-yuri-hint";
import { getYuriReply } from "./yuri-conversation";
import { YuriComposer, YuriTranscript, type YuriTurn } from "./yuri-chat";
import { parseWorkTaskRoute } from "../../lib/work-activity";
import s from "./ghost-navigation.module.css";

export type GhostView = "closed" | "menu" | "more" | "routines" | "agents" | "briefing" | "chat";
type Space = "home" | "life" | "work";
type Destination = { hash: string; label: string; icon: LucideIcon };
type Command = { view: Exclude<GhostView, "closed" | "menu">; label: string; icon: LucideIcon };
type MenuItem = Destination | Command;
type Props = {
  space: Space;
  route: string;
  weeklyGoalProgress: number;
  briefingData: BriefingData;
  away: boolean;
  disabled: boolean;
  view: GhostView;
  onViewChange: (view: GhostView) => void;
  onNavigate: (hash: string) => void;
  onPageBack: () => void;
  hintsEnabled: boolean;
  focusMode: boolean;
  workPaired: boolean;
  children?: ReactNode;
};

const home = { hash: "#home", label: "홈", icon: House };
const life = { hash: "#life", label: "Life", icon: Leaf };
const work = { hash: "#work", label: "Work", icon: BriefcaseBusiness };
const today = { hash: "#life", label: "오늘의 루틴", icon: LayoutGrid };
const history = { hash: "#life/history", label: "나의 기록", icon: BarChart3 };
const moments = { hash: "#life/moments", label: "모먼트", icon: Film };
const overview = { hash: "#work", label: "사용 현황", icon: Activity };
const tasks = { hash: "#work/tasks", label: "작업리스트", icon: MessagesSquare };
const connect = { hash: "#work/agents", label: "에이전트 연결", icon: Plug };
const routines: Command = { view: "routines", label: "루틴 선택", icon: ListChecks };
const agents: Command = { view: "agents", label: "에이전트 선택", icon: Bot };
const briefing: Command = { view: "briefing", label: "루틴 브리핑", icon: MessagesSquare };
const chatAction: Command = { view: "chat", label: "유리와 대화", icon: MessageCircle };
const moreAction: Command = { view: "more", label: "더보기", icon: Ellipsis };

function detailActions(route: string, space: Space, focusMode: boolean, ready: boolean, workPaired: boolean): { quick: MenuItem[]; more: MenuItem[] } {
  if (space === "home") return { quick: [], more: [] };
  if (space === "life") {
    const quick = [focusMode ? { ...today, label: "오늘로 돌아가기" } : routines, route === history.hash ? today : history];
    return { quick, more: ready && !focusMode ? [moments, briefing] : [moments] };
  }
  const taskRoute = parseWorkTaskRoute(route);
  const list = taskRoute?.taskDay ? { ...tasks, hash: tasks.hash + "/" + taskRoute.taskDay } : tasks;
  const quick = [workPaired ? agents : connect, taskRoute && !taskRoute.chatKey ? overview : list];
  const more: MenuItem[] = [];
  if (taskRoute?.chatKey) more.push(overview);
  if (taskRoute?.taskDay) more.push({ ...tasks, label: "전체 작업리스트" });
  if (workPaired) more.push(connect);
  return { quick, more };
}

const weeklyMoodDescription: Record<DayBalance, string> = {
  life: "천사 유리. 이번 주에는 나를 위해 쓴 시간이 더 많아요.",
  work: "악마 유리. 이번 주에는 일에 쓴 시간이 더 많아요.",
  balanced: "초록 유리. 이번 주에는 Life와 Work의 시간이 균형을 이루었어요.",
  empty: "아직 이번 주에 기록한 시간이 없어요.",
  unknown: "이번 주 균형을 확인할 기록을 기다리고 있어요.",
};

export function GhostNavigation({ space, route, weeklyGoalProgress, briefingData, away, disabled, view, onViewChange, onNavigate, onPageBack, hintsEnabled, focusMode, workPaired, children }: Props) {
  const [turns, setTurns] = useState<YuriTurn[]>([]);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const parentMenu = useRef<"menu" | "more">("menu");
  const returnToItem = useRef<Command["view"] | null>(null);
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
  const title = chat ? "유리와 대화" : submenu ? submenuTitle : view === "more" ? "더보기" : space === "home" ? "공간 선택" : space === "life" ? "Life 메뉴" : "Work 메뉴";

  useEffect(() => {
    if (!typing) return;
    const timer = window.setTimeout(() => setTyping(false), 800);
    return () => window.clearTimeout(timer);
  }, [typing]);

  useLayoutEffect(() => {
    if (!open) {
      parentMenu.current = "menu";
      returnToItem.current = null;
      return;
    }
    if (view !== "menu" && view !== "more") return;
    const preferred = returnToItem.current;
    returnToItem.current = null;
    const first = preferred && anchor.current?.querySelector<HTMLButtonElement>(`[data-submenu="${preferred}"]`);
    (first || anchor.current?.querySelector<HTMLElement>("[data-destination], [data-submenu]"))?.focus({ preventScroll: true });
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
    if (!question || typing) return;
    const previous = turns[turns.length - 1];
    const answer = getYuriReply(question, previous?.topic ?? null, briefingData);
    setTurns([...turns.slice(-19), { ...answer, id: (previous?.id ?? 0) + 1, question }]);
    setTyping(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setDraft("");
    onViewChange("chat");
  }

  function close() {
    onViewChange("closed");
    trigger.current?.focus({ preventScroll: true });
  }
  function openCommand(next: Command["view"]) {
    parentMenu.current = view === "more" ? "more" : "menu";
    onViewChange(next);
  }
  function back() {
    if (view === "menu") {
      close();
      onPageBack();
      return;
    }
    if (view === "closed") return;
    returnToItem.current = view;
    onViewChange(view === "more" ? "menu" : parentMenu.current);
  }
  function menuItem(item: MenuItem, style?: "choice" | "spaceLink" | "quickAction" | "chatAction", description?: string) {
    const className = style && s[style];
    const Icon = item.icon;
    if ("view" in item) return <button key={item.view} type="button" className={className} data-submenu={item.view} onClick={() => openCommand(item.view)}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{item.label}</span>
      {style === "choice" && <ChevronRight className={s.end} size={15} aria-hidden="true" />}
    </button>;
    const descriptionId = description ? panelId + "-" + item.label : undefined;
    return <a key={item.hash} href={item.hash} className={className} data-destination={item.hash}
      aria-label={description ? item.label : undefined} aria-describedby={descriptionId}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        close();
        onNavigate(item.hash);
      }}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{item.label}</span>
      {style !== "quickAction" && <ArrowRight className={s.end} size={14} aria-hidden="true" />}
      {description && <small id={descriptionId}>{description}</small>}
    </a>;
  }
  const actions = detailActions(route, space, focusMode, ready, workPaired);
  const backLabel = view === "menu" ? "이전 화면으로 돌아가기"
    : view !== "more" && parentMenu.current === "more" ? "더보기로 돌아가기" : "메뉴로 돌아가기";

  return <div ref={stage} className={s.stage}>
    <div ref={anchor} className={s.anchor} data-space={space} data-away={away || undefined}
      aria-hidden={away || undefined} inert={away || disabled}>
      {open && <section id={panelId} className={s.bubble} data-detail-menu={view === "menu" && space !== "home" || undefined}
        data-chat={chat || undefined} role="dialog" aria-labelledby={panelId + "-title"}>
        <div className={s.surface}>
          <header className={s.header}>
            <h2 id={panelId + "-title"}>{title}</h2>
            <button type="button" className={s.iconButton} aria-label="말풍선 닫기" onClick={close}><X size={17} aria-hidden="true" /></button>
          </header>
          {chat ? <YuriTranscript turns={turns} typing={typing} tone={space} onAction={target => { close(); onNavigate(target); }} />
            : submenu ? children : space === "home" ? <nav className={s.spaces} aria-label="공간 선택">
              {menuItem(life, "spaceLink", "나를 위해 쓴 시간")}
              {menuItem(work, "spaceLink", "일에 쓴 시간")}
            </nav> : view === "more" ? <>
              {actions.more.length > 0 && <nav className={s.moreList} aria-label={space === "life" ? "Life 기능" : "Work 기능"}>
                {actions.more.map(item => menuItem(item, "choice"))}
              </nav>}
              <nav className={s.moreSpaces} aria-label="공간 이동">
                {[home, space === "life" ? work : life].map(item => menuItem(item, "choice"))}
              </nav>
            </> : <>
              <nav className={s.quickActions} aria-label={title}>{actions.quick.map(item => menuItem(item, "quickAction"))}</nav>
              {menuItem(chatAction, "chatAction")}
            </>}
          {(chat || (space === "home" && view === "menu")) && <YuriComposer draft={draft} onDraft={setDraft} onAsk={ask}
            space={space} chat={chat} typing={typing} lastTopic={turns[turns.length - 1]?.topic} onResume={() => openCommand("chat")} />}
          {(view !== "menu" || space !== "home") && <div className={s.menuTools}>
            <button type="button" title={backLabel} onClick={back}><ArrowLeft size={16} aria-hidden="true" /><span>이전 메뉴로</span></button>
            {view === "menu" && menuItem(moreAction)}
          </div>}
        </div>
      </section>}
      <button ref={trigger} data-ghost-trigger data-idle={canPrompt && !open || undefined} type="button" className={s.trigger} disabled={disabled || away}
        aria-label={open ? "유리 메뉴와 대화 닫기" : "유리 메뉴와 대화 열기"} title={open ? "유리 메뉴와 대화 닫기" : "유리 메뉴와 대화 열기"}
        aria-description={[moodDescription, hint].filter(Boolean).join(" ")} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
        onClick={() => open ? close() : onViewChange("menu")}>
        {hint && <span className={s.message} data-ghost-hint aria-hidden="true"><MessageCircle size={15} strokeWidth={1.8} /><span>{hint}</span></span>}
        <WeeklyDockGhost className={s.ghost} progress={weeklyGoalProgress} balance={mood} />
        <span className={s.indicator} aria-hidden="true">{open ? <X size={12} /> : <Ellipsis size={14} />}</span>
      </button>
    </div>
  </div>;
}
