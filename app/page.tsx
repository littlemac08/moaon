"use client";
import { momentThemes } from "../lib/moment-design.mjs";
import { formatGoalPercent, weekRange, weeklyGoalProgressByDay, weeklySeconds } from "../lib/weekly.mjs";
import { planMomentTimeline } from "../lib/moment-timeline.mjs";
import { Duck } from "./components/duck";
import { GhostNavigation, type GhostView } from "./components/ghost-navigation";
import type { BriefingData } from "./components/home-briefing";
import { LifeBriefing } from "./components/life-briefing";
import { parseWorkTaskRoute } from "../lib/work-activity";
import { backWithinApp, followAppLink, navigateAppRoute } from "../lib/app-navigation";
import { RoutinePicker } from "./components/routine-picker";
import { RoutineControls } from "./components/routine-controls";
import { FocusSession } from "./components/focus-session";
import { CalendarGhost } from "./components/calendar-ghost";
import historyStyles from "./components/history-overview.module.css";
import { ActivityHistory } from "./components/activity-history";
import { ClipThumbnail } from "./components/clip-thumbnail";
import { MomentSequence } from "./components/moment-sequence";
import { MomentSources, type SourcePart } from "./components/moment-sources";
import { addMomentSources, arrangeMomentParts } from "../lib/moment-parts";
import { MomentPreview } from "./components/moment-preview";
import { RecordMomentPreview } from "./components/record-moment-preview";
import { TodayAction } from "./components/today-action";
import { WorkSpace, type WorkPanel } from "./components/work-space";
import { UnifiedHome } from "./components/unified-home";
import { YuriGuide } from "./components/yuri-guide";
import { AccountShell, AccountButton, useAccount } from "./components/account-shell";
import { useAccountLife, type LifeData, type Routine, type Log, type Timer } from "./components/use-account-life";
import { useWorkConnection } from "./components/use-work-connection";
import { WeeklySummary } from "./components/weekly-summary";
import { readVideoDuration } from "../lib/video-metadata.mjs";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ListChecks,
  ArrowRight,
  Plus,
  BookOpen,
  Leaf,
  Flame,
  Check,
  LayoutGrid,
  BarChart3,
  Plug,
  MessagesSquare,
  Film,
  X,
  Download,
  ArrowUp,
  ArrowDown,
  Settings2,
  Headphones,
  PenLine,
  LoaderCircle,
} from "lucide-react";
type SessionView = {
  initialBounds: DOMRectReadOnly;
  bannerState: "running" | "paused" | null;
  bannerRecord?: Log;
  closing?: { seconds: number; running: boolean };
};
function elapsedAt(timer: Timer | null, at: number) {
  if (!timer) return 0;
  return timer.elapsed + (timer.started === null ? 0 : Math.max(0, (at - timer.started) / 1000));
}
type Clip = {
  recordId?: string;
  routineId: string | null;
  routineName: string;
  id: string;
  file: File;
  url: string;
  duration: number;
  start: number;
  end: number;
};
const initial: Routine[] = [
  { id: "read", name: "책 읽는 시간", minutes: 30, icon: 0, color: "green" },
  { id: "move", name: "가볍게 움직이기", minutes: 30, icon: 1, color: "peach" },
  { id: "mind", name: "마음에 쉼표", minutes: 10, icon: 2, color: "purple" },
];
const initialLife: LifeData = { routines: initial, logs: [], timer: null, pastGoals: {}, selectedMissionId: null };
const icons = [BookOpen, Flame, Leaf, Headphones];
function storedMissionId(routines: Routine[], id: unknown) {
  return routines.find(routine => routine.id === id)?.id ?? null;
}
const savedRecordToast = "기록을 저장했어요.";
const dateKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const time = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function weekYear(date: string) {
  const thursday = new Date(`${weekRange(date).start}T12:00:00`);
  thursday.setDate(thursday.getDate() + 3);
  return thursday.getFullYear();
}
function weeksOfYear(year: number) {
  const first = new Date(`${weekRange(`${year}-01-04`).start}T12:00:00`);
  const next = weekRange(`${year + 1}-01-04`).start;
  const result: { start: string; end: string; number: number }[] = [];
  while (dateKey(first) < next) {
    const start = dateKey(first);
    result.push({ ...weekRange(start), number: result.length + 1 });
    first.setDate(first.getDate() + 7);
  }
  return result;
}
function PageHeading({ history = false }: { history?: boolean }) {
  return <div className={`page-heading duck-hero ${historyStyles.banner}`}>
    <div>
      <div className="eyebrow">{history ? "기록" : "모먼트"}</div>
      <h1>
        {history ? "꾸준함이 남긴 기록" : "나의 시간을 한 편으로"}
        <span className="heading-dot">.</span>
      </h1>
      <p>{history ? "차곡차곡 쌓아온 시간을 돌아보세요." : "소중한 순간을 나만의 영상으로 남겨요."}</p>
    </div>
    <div className="hero-mascot">
      <span className="hero-sticker">YOU GOT THIS!</span>
      <img src="/yuri-app-mark.svg" alt="물결을 품은 유령 캐릭터 유리" />
      <span className="hero-spark">✦</span>
      <span className="hero-trail">GO! GO!</span>
    </div>
  </div>;
}

const guideSeenKey = "moaon-yuri-guide-v1";

function resolveScreen(locationHash: string) {
  const hash = locationHash.replace(/^#routine(?=\/|$)/, "#life");
  const workTask = parseWorkTaskRoute(hash);
  const workMode = hash === "#work" || hash === "#work/agents" || !!workTask;
  const lifeMode = ["#life", "#life/history", "#life/moments"].includes(hash);
  const workPanel: WorkPanel = hash === "#work/agents" ? "agents" : workTask ? "tasks" : "activity";
  const tab = hash === "#life/history" ? "history" : hash === "#life/moments" ? "moments" : "today";
  return { route: lifeMode || workMode ? hash : "#home", homeMode: !lifeMode && !workMode, workMode, workPanel,
    workChat: workTask?.chatKey ?? "", taskDay: workTask?.taskDay, tab };
}

export default function Home() {
  return <AccountShell><MoaonApp /></AccountShell>;
}

function MoaonApp() {
  const { user, registerBeforeLogout } = useAccount();
  const owner = user?.id;
  const activeView = useRef(false);
  useEffect(() => { activeView.current = true; return () => { activeView.current = false; }; }, []);
  const [hash, setHash] = useState("");
  const { route, homeMode, workMode, workPanel, workChat, taskDay, tab } = useMemo(() => resolveScreen(hash), [hash]);
  const [workDock, setWorkDock] = useState<HTMLDivElement | null>(null);
  const [sessionView, setSessionView] = useState<SessionView | null>(null);
  const fullscreenOpen = sessionView !== null;
  const bannerRef = useRef<HTMLElement>(null);
  const historyBannerRef = useRef<HTMLDivElement>(null);
  const fullscreenCloseRef = useRef<HTMLButtonElement>(null);
  const launchRef = useRef<HTMLButtonElement>(null);
  const finishSessionClose = useCallback(() => setSessionView(null), []);
  const [showScrollTip, setShowScrollTip] = useState(true);
  useLayoutEffect(() => {
    const banner = historyBannerRef.current;
    const history = banner?.parentElement;
    if (!banner || !history) return;
    const measure = () => history.style.setProperty("--pinned-height", `${banner.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(banner, { box: "border-box" });
    return () => observer.disconnect();
  }, [tab, workMode]);
  useEffect(() => {
    if (workMode || tab !== "history") return;
    const updateScrollTip = () => {
      const lastPanel = document.getElementById("history-records");
      const pinnedBottom = historyBannerRef.current?.getBoundingClientRect().bottom ?? 0;
      setShowScrollTip(!!lastPanel && lastPanel.getBoundingClientRect().top > (window.innerHeight + pinnedBottom) / 2);
    };
    updateScrollTip();
    window.addEventListener("scroll", updateScrollTip, { passive: true });
    window.addEventListener("resize", updateScrollTip);
    return () => {
      window.removeEventListener("scroll", updateScrollTip);
      window.removeEventListener("resize", updateScrollTip);
    };
  }, [tab, workMode]);
  useEffect(() => {
    if (!fullscreenOpen) return;
    const opener = launchRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fullscreenCloseRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        const dialog = document.querySelector<HTMLElement>(".fullscreen-focus");
        const controls = Array.from(dialog?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href]") || []);
        if (!controls.length) return;
        const current = controls.indexOf(document.activeElement as HTMLElement);
        if (event.shiftKey && current <= 0) { event.preventDefault(); controls[controls.length - 1].focus(); }
        else if (!event.shiftKey && (current === controls.length - 1 || current < 0)) { event.preventDefault(); controls[0].focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      opener?.focus({ preventScroll: true });
    };
  }, [fullscreenOpen]);
  const [routines, setRoutines] = useState<Routine[]>(initial);
  const [logs, setLogs] = useState<Log[]>([]);
  const [lastSave, setLastSave] = useState<{ id: string; day: string } | null>(null);
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(
    null,
  );
  const [preferSelectedMission, setPreferSelectedMission] = useState(false);
  const [timer, setTimer] = useState<Timer | null>(null);
  const [guestReady, setReady] = useState(false);
  const [guestStorageProblem, setStorageProblem] = useState<"invalid" | "conflict" | "unavailable" | null>(null);
  const lastStored = useRef<string | null>(null);
  const [pastGoals, setPastGoals] = useState<Record<string, number>>({});
  const applyLife = useCallback((data: LifeData) => {
    setRoutines(data.routines); setLogs(data.logs);
    setTimer(data.timer ? { ...data.timer, firstStarted: data.timer.firstStarted ?? data.timer.started ?? undefined } : null);
    setPastGoals(data.pastGoals); setSelectedMissionId(storedMissionId(data.routines, data.selectedMissionId));
  }, []);
  const cloudLife = useAccountLife(owner, initialLife, applyLife, registerBeforeLogout);
  const ready = owner ? cloudLife.ready : guestReady;
  const storageProblem = owner ? cloudLife.problem : guestStorageProblem;
  const workConnection = useWorkConnection((Boolean(owner) || ready) && route !== "#life/moments", owner);
  const life = useMemo(() => ({ routines, logs, timer, pastGoals, selectedMissionId }),
    [routines, logs, timer, pastGoals, selectedMissionId]);
  useLayoutEffect(() => {
    if (cloudLife.ready) cloudLife.stage(life);
  }, [cloudLife.ready, cloudLife.stage, life]);
  const [ghostView, setGhostView] = useState<GhostView>("closed");
  const [guideSeen, setGuideSeen] = useState<boolean | null>(null);
  const [replayingGuide, setReplayingGuide] = useState(false);
  const pickerOpen = ghostView === "routines";
  const ghostAway = route === "#life/moments" || route === "#work/agents";
  const backRef = useRef<HTMLButtonElement>(null);
  const closeGhost = useCallback(() => {
    setGhostView("closed");
    document.querySelector<HTMLButtonElement>("[data-ghost-trigger]:enabled")?.focus({ preventScroll: true });
  }, []);
  const [chooseNewRoutine, setChooseNewRoutine] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [selected, setSelected] = useState(dateKey());
  const [calendarYear, setCalendarYear] = useState(() => weekYear(dateKey()));
  const [calendarView, setCalendarView] = useState<"week" | "month">("week");
  const [calendarMonth, setCalendarMonth] = useState(() => dateKey().slice(0, 7));
  const [modal, setModal] = useState<"manage" | "manage-goal" | "goal" | "manual" | "backup" | null>(null);
  const isGoalEditor = modal === "goal" || modal === "manage-goal";
  const backupRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState("30");
  const [icon, setIcon] = useState(0);
  const [recordRoutine, setRecordRoutine] = useState("read");
  const [recordDate, setRecordDate] = useState(dateKey());
  const [toast, setToast] = useState("");
  const pickerOpener = useRef<HTMLButtonElement | null>(null);
  const changeGhostView = useCallback((view: GhostView) => {
    if (view === "routines") pickerOpener.current = document.querySelector<HTMLButtonElement>("[data-ghost-trigger]");
    setGhostView(view);
  }, []);
  function showRoutinePicker(button: HTMLButtonElement) {
    pickerOpener.current = button;
    setToast("");
    setGhostView("routines");
  }
  const [clips, setClips] = useState<Clip[]>([]);
  const clipsRef = useRef<Clip[]>([]);
  const attachmentPart = useRef<{ id: string | null; name: string; record?: Log } | null>(null);
  const importing = useRef(false);
  const [canResumeEdit, setCanResumeEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const guideOpen = ready && homeMode && !busy && (replayingGuide || (guideSeen === false && !timer));
  const [exportStage, setExportStage] = useState("");
  const exportAbort = useRef<AbortController | null>(null);
  const [loadingClips, setLoadingClips] = useState(false);
  const [momentStep, setMomentStep] = useState<0 | 1 | 2 | 3>(0);
  const [momentTheme, setMomentTheme] = useState("sage");
  const [muteAudio, setMuteAudio] = useState(false);
  const [resolution, setResolution] = useState<"720" | "1080">("720");
  const [momentWeek, setMomentWeek] = useState(() => dateKey());
  const [preview, setPreview] = useState<string | null>(null);
  const [recordPreview, setRecordPreview] = useState<Log | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pageContentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    function navigate() {
      setHash(window.location.hash);
      setReplayingGuide(false);
      setGhostView("closed");
      setModal(null);
      setSessionView(null);
      setRecordPreview(null);
      setToast("");
      if (window.location.hash === "#life" || window.location.hash === "#routine") setSelected(dateKey());
    }
    setHash(window.location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const scrollPageToTop = useCallback(() => {
    pageContentRef.current?.scrollTo({ top: 0, behavior: "instant" });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  useLayoutEffect(scrollPageToTop, [scrollPageToTop, hash, momentStep]);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  useEffect(() => {
    try { setGuideSeen(localStorage.getItem(guideSeenKey) === "1"); }
    catch { setGuideSeen(false); }
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (owner) return;
    try {
      const raw = localStorage.getItem("morrow-v1");
      lastStored.current = raw;
      const data = raw === null ? null : JSON.parse(raw);
      if (raw !== null && (!data || !Array.isArray(data.routines) || !Array.isArray(data.logs)
        || !data.routines.every((r: Routine) => r && typeof r.id === "string" && typeof r.name === "string" && Number.isFinite(r.minutes) && r.minutes > 0 && Number.isInteger(r.icon) && typeof r.color === "string")
        || !data.logs.every((l: Log) => l && typeof l.id === "string" && typeof l.routineId === "string" && typeof l.name === "string" && Number.isFinite(l.seconds) && l.seconds >= 0 && typeof l.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(l.date) && typeof l.mode === "string"))) throw new Error("invalid");
      if (data) {
        setRoutines(data.routines); setLogs(data.logs); setTimer(data.timer ? { ...data.timer, firstStarted: data.timer.firstStarted ?? data.timer.started ?? undefined } : null);
        setSelectedMissionId(storedMissionId(data.routines, data.selectedMissionId));
        setPastGoals(data.pastGoals && typeof data.pastGoals === "object" && !Array.isArray(data.pastGoals) ? data.pastGoals : {});
      }
    } catch { setStorageProblem("invalid"); }
    setReady(true);
  }, [owner]);
  useEffect(() => {
    if (owner || !ready || storageProblem) return;
    try {
      if (localStorage.getItem("morrow-v1") !== lastStored.current) { setStorageProblem("conflict"); return; }
      const next = JSON.stringify({ routines, logs, timer, onboarded: true, pastGoals, selectedMissionId });
      localStorage.setItem("morrow-v1", next);
      lastStored.current = next;
    } catch { setStorageProblem("unavailable"); }
  }, [routines, logs, timer, pastGoals, selectedMissionId, ready, storageProblem, owner]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!owner && event.key === "morrow-v1" && event.newValue !== lastStored.current) setStorageProblem("conflict");
      if (event.key === guideSeenKey && event.newValue === "1") setGuideSeen(true);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [owner]);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => setToast(""), toast === savedRecordToast ? 10000 : 4500);
      return () => clearTimeout(id);
    }
  }, [toast, lastSave]);
  useEffect(() => {
    if (!clips.length && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [clips.length, busy]);
  useEffect(() => {
    clipsRef.current = clips;
  }, [clips]);
  useEffect(
    () => () => clipsRef.current.forEach((c) => URL.revokeObjectURL(c.url)),
    [],
  );
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modal) {
      if (!dialog.open) dialog.showModal();
      if (modal === "manage") {
        const target = dialog.querySelector<HTMLElement>("[data-return-focus]") ?? dialog.querySelector<HTMLElement>("#modal-title");
        target?.focus();
      }
    } else {
      dialog.close();
    }
  }, [modal]);
  const elapsed = elapsedAt(timer, now);
  const displayedSessionSeconds = sessionView?.closing?.seconds ?? elapsed;
  const historyWeek = weekRange(selected);
  const weekLogs = useMemo(
    () => logs.filter((log) => log.date >= historyWeek.start && log.date <= historyWeek.end),
    [logs, historyWeek.start, historyWeek.end],
  );
  const todayKey = dateKey(new Date(now));
  const currentWeek = weekRange(todayKey);
  const { registeredRoutines, weekCards, routineCounts } = useMemo(() => {
    const recorded = new Map<string, { name: string; seconds: number }>();
    const days = Array<number>(7).fill(0);
    let weekSessions = 0;
    for (const log of logs) {
      if (log.date < currentWeek.start || log.date > todayKey || log.seconds <= 0) continue;
      days[(new Date(log.date + "T12:00:00").getDay() + 6) % 7] += log.seconds;
      weekSessions++;
      const entry = recorded.get(log.routineId);
      if (entry) entry.seconds += log.seconds;
      else recorded.set(log.routineId, { name: log.name, seconds: log.seconds });
    }
    const registeredRoutines = routines.map(routine => {
      const seconds = recorded.get(routine.id)?.seconds ?? 0;
      recorded.delete(routine.id);
      return { ...routine, seconds };
    });
    const archived = Array.from(recorded, ([id, entry]) => ({ id, ...entry, icon: -1, color: "archived", minutes: null }));
    const weekCards = [...registeredRoutines, ...archived];
    let highlight: { name: string; seconds: number } | undefined;
    for (const card of weekCards) {
      if (card.seconds > (highlight?.seconds ?? 0)) highlight = { name: card.name, seconds: card.seconds };
    }
    const todayIndex = (new Date(todayKey + "T12:00:00").getDay() + 6) % 7;
    return { registeredRoutines, weekCards, routineCounts: { days, weekSessions, highlight, todaySeconds: days[todayIndex] } };
  }, [routines, logs, todayKey, currentWeek.start]);
  const total = weekCards.reduce((sum, card) => sum + card.seconds, 0);
  const currentGoal = routines.reduce((s, r) => s + r.minutes, 0);
  const goalFor = (date: string) => pastGoals[weekRange(date).start] ?? currentGoal;
  const goal = goalFor(todayKey);
  const lifeProgressByDay = weeklyGoalProgressByDay(routineCounts.days, goal);
  function preservePastGoals() {
    const currentWeekStart = weekRange(dateKey()).start;
    setPastGoals((previous) => {
      const next = { ...previous };
      for (const log of logs) {
        const week = weekRange(log.date).start;
        if (week < currentWeekStart && next[week] === undefined) next[week] = currentGoal;
      }
      return next;
    });
  }
  const progress = goal
    ? Math.min(100, Math.floor((total / (goal * 60)) * 100))
    : 0;
  const active = routines.find((r) => r.id === timer?.routineId);
  const timerState = active && timer ? (timer.started ? "running" : "paused") : null;
  const focus =
    active ||
    routines.find((r) => r.id === selectedMissionId) ||
    registeredRoutines.find(r => r.seconds < r.minutes * 60) ||
    routines[0];
  const practicedDays = new Set(logs.filter((l) => l.routineId === focus?.id && l.seconds > 0 && l.date >= currentWeek.start && l.date <= todayKey).map((l) => l.date)).size;
  const savedRecord = lastSave?.day === todayKey && lastSave.id === logs[0]?.id ? logs[0] : undefined;
  const suggestedRecord = savedRecord ?? logs.find(log => log.date === todayKey && log.seconds > 0
    && (!preferSelectedMission || log.routineId === focus?.id));
  const bannerRecord = sessionView && !sessionView.closing ? sessionView.bannerRecord : suggestedRecord;
  const momentRecordId = recordPreview?.id ?? bannerRecord?.id;
  const recordClips = useMemo(() => momentRecordId ? clips.filter(clip => clip.recordId === momentRecordId) : [],
    [clips, momentRecordId]);
  const hasMomentDraft = clips.length > 0 || loadingClips || busy;
  const momentActionLabel = hasMomentDraft ? "모먼트 이어보기" : "모먼트 만들기";
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${weekRange(dateKey(new Date(now))).start}T12:00:00`);
    d.setDate(d.getDate() + i);
    return d;
  });
  const calendarWeeks = weeksOfYear(calendarYear);
  const [monthYear, monthNumber] = calendarMonth.split("-").map(Number);
  const monthStart = (new Date(monthYear, monthNumber - 1, 1).getDay() + 6) % 7;
  const monthDays = new Date(monthYear, monthNumber, 0).getDate();
  const monthCells = Array.from({ length: Math.ceil((monthStart + monthDays) / 7) * 7 }, (_, index) => {
    const day = index - monthStart + 1;
    return day > 0 && day <= monthDays ? day : null;
  });
  function moveHistoryMonth(offset: number) {
    setCalendarMonth(dateKey(new Date(monthYear, monthNumber - 1 + offset, 1, 12)).slice(0, 7));
  }
  function moveYear(offset: number) {
    const year = calendarYear + offset;
    setCalendarYear(year);
    const first = weeksOfYear(year)[0].start;
    setSelected(year === weekYear(dateKey()) ? dateKey() : first);
  }
  function openGoal(r?: Routine, chooseAfterSave = false) {
    setChooseNewRoutine(chooseAfterSave);
    setEditing(r?.id || null);
    setName(r?.name || "");
    setMinutes(String(r?.minutes || 30));
    setIcon(r?.icon || 0);
    setModal(modal === "manage" ? "manage-goal" : "goal");
  }
  function openManual(id?: string) {
    setRecordRoutine(id || focus?.id || routines[0]?.id || "");
    setMinutes("15");
    setRecordDate(selected);
    setModal("manual");
  }
  function selectMission(id: string) {
    if (timer && timer.routineId !== id) {
      setToast("현재 기록을 저장한 뒤 다른 루틴을 선택해주세요.");
      return;
    }
    if (fullscreenOpen) return;
    rememberSelection(id);
    if (tab !== "today") return;
    if (pickerOpener.current?.isConnected) {
      const button = pickerOpener.current;
      requestAnimationFrame(() => button.focus({ preventScroll: true }));
      return;
    }
    requestAnimationFrame(() => {
      const control = launchRef.current;
      control?.focus({ preventScroll: true });
    });
  }
  function rememberSelection(id: string) {
    setSelectedMissionId(id);
    setPreferSelectedMission(true);
    setLastSave(null);
  }
  function launchSession() {
    const banner = bannerRef.current;
    if (!focus || !banner || fullscreenOpen) return;
    if (timer && timer.routineId !== focus.id) {
      setToast("진행 중인 타이머를 먼저 저장해주세요.");
      return;
    }
    const at = Date.now();
    setSessionView({ initialBounds: banner.getBoundingClientRect(), bannerState: timerState, bannerRecord: suggestedRecord });
    setGhostView("closed");
    setToast("");
    rememberSelection(focus.id);
    setNow(at);
    if (!timer?.started) {
      setTimer({ routineId: focus.id, elapsed: timer?.elapsed ?? 0, started: at, firstStarted: timer?.firstStarted ?? at });
    }
  }
  function closeSession() {
    const seconds = elapsedAt(timer, Date.now());
    setGhostView("closed");
    setSessionView(view => view && !view.closing ? { ...view, closing: { seconds, running: !!timer?.started } } : view);
  }
  function setTimerRunning(running: boolean) {
    const at = Date.now();
    setNow(at);
    setTimer(current => {
      if (!current || (current.started !== null) === running) return current;
      return { ...current, elapsed: elapsedAt(current, at), started: running ? at : null };
    });
  }
  function saveRecord(entry: Omit<Log, "id">) {
    const log = { ...entry, id: crypto.randomUUID() };
    const weekStart = weekRange(log.date).start;
    if (weekStart < weekRange(dateKey()).start && pastGoals[weekStart] === undefined) {
      setPastGoals((v) => ({ ...v, [weekStart]: currentGoal }));
    }
    setLogs((v) => [log, ...v]);
    setPreferSelectedMission(false);
    setLastSave({ id: log.id, day: dateKey() });
    setToast(savedRecordToast);
  }
  function openRecordMoment(log: Log) {
    if (!hasMomentDraft) {
      setMomentWeek(log.date);
      setMomentStep(0);
    }
    setToast("");
    setGhostView("closed");
    goTo("#life/moments");
  }
  function saveTimer() {
    const seconds = Math.floor(elapsedAt(timer, Date.now()));
    if (!timer || seconds < 1) return;
    const r = routines.find((r) => r.id === timer.routineId);
    let logDate = dateKey();
    const firstDay = timer.firstStarted ? dateKey(new Date(timer.firstStarted)) : null;
    if (firstDay && firstDay !== logDate) {
      const answer = window.prompt("타이머가 날짜를 넘겼어요. 전체 시간을 기록할 날짜를 입력해주세요 (YYYY-MM-DD).", firstDay);
      if (answer === null) return;
      const parsed = new Date(`${answer}T12:00:00`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(answer) || Number.isNaN(parsed.getTime()) || dateKey(parsed) !== answer || answer > dateKey()) {
        setToast("오늘 이전의 올바른 날짜를 입력해주세요."); return;
      }
      logDate = answer;
    }
    saveRecord({ routineId: timer.routineId, name: r?.name || "루틴", seconds, date: logDate, mode: "타이머" });
    setTimer(null);
    if (fullscreenOpen) closeSession();
    else launchRef.current?.focus({ preventScroll: true });
  }
  function finishPausedSession() {
    if (!timer || timer.started !== null) return;
    if (timer.elapsed >= 1) return saveTimer();
    setTimer(null);
    launchRef.current?.focus({ preventScroll: true });
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const m = Number(minutes);
    if (!Number.isFinite(m) || m < 1 || m > (isGoalEditor ? 10080 : 1440)) {
      setToast(
        isGoalEditor
          ? "주간 목표는 1~10,080분 사이로 입력해주세요."
          : "1~1,440분 사이로 입력해주세요.",
      );
      return;
    }
    if (isGoalEditor) {
      if (!name.trim()) return;
      const item = {
        id: editing || crypto.randomUUID(),
        name: name.trim(),
        minutes: m,
        icon,
        color: ["green", "peach", "purple", "blue"][icon],
      };
      preservePastGoals();
      setRoutines((v) =>
        editing ? v.map((r) => (r.id === editing ? item : r)) : [...v, item],
      );
      if (!editing && chooseNewRoutine) selectMission(item.id);
      if (modal === "manage-goal") setEditing(item.id);
      setToast(editing ? "루틴을 수정했어요." : "새로운 루틴을 만들었어요.");
    } else {
      const r = routines.find((r) => r.id === recordRoutine);
      if (!r) return;
      saveRecord({ routineId: r.id, name: r.name, seconds: m * 60, date: recordDate, mode: "직접 기록" });
    }
    setModal(modal === "manage-goal" ? "manage" : null);
  }
  function downloadRawStorage() {
    if (lastStored.current === null) return;
    const url = URL.createObjectURL(new Blob([lastStored.current], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `moaon-original-${dateKey()}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function downloadBackup() {
    const savedTimer = timer ? { ...timer, elapsed: timer.elapsed + (timer.started ? Math.max(0, (Date.now() - timer.started) / 1000) : 0), started: null } : null;
    const blob = new Blob([JSON.stringify({ format: "moaon-backup", version: 1, exportedAt: new Date().toISOString(), routines, logs, timer: savedTimer, pastGoals, selectedMissionId }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `moaon-backup-${dateKey()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setToast("백업 파일을 다운로드했어요.");
  }
  async function restoreBackup(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error();
      const data = JSON.parse(await file.text());
      if (!activeView.current) return;
      const validDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00`));
      const valid = data?.format === "moaon-backup" && data.version === 1 && Array.isArray(data.routines) && Array.isArray(data.logs)
        && data.routines.every((r: Routine) => r && typeof r.id === "string" && typeof r.name === "string" && r.name.length > 0 && Number.isFinite(r.minutes) && r.minutes >= 1 && r.minutes <= 10080 && Number.isInteger(r.icon) && r.icon >= 0 && r.icon < icons.length && typeof r.color === "string")
        && new Set(data.routines.map((r: Routine) => r.id)).size === data.routines.length
        && data.logs.every((l: Log) => l && typeof l.id === "string" && typeof l.routineId === "string" && typeof l.name === "string" && Number.isFinite(l.seconds) && l.seconds >= 0 && validDate(l.date) && typeof l.mode === "string")
        && (data.pastGoals === undefined || (data.pastGoals && typeof data.pastGoals === "object" && !Array.isArray(data.pastGoals) && Object.entries(data.pastGoals).every(([key, value]) => validDate(key) && typeof value === "number" && Number.isFinite(value) && value >= 0)))
        && (data.timer === null || (data.timer && data.routines.some((r: Routine) => r.id === data.timer.routineId) && Number.isFinite(data.timer.elapsed) && data.timer.elapsed >= 0 && (data.timer.started === null || (Number.isFinite(data.timer.started) && data.timer.started > 0))));
      if (!valid) throw new Error();
      if (!window.confirm(`백업의 루틴 ${data.routines.length}개와 기록 ${data.logs.length}개로 ${owner ? "이 계정" : "이 기기"}의 Life 기록을 바꿀까요? 현재 데이터는 먼저 백업해두세요.`)) return;
      // Persist first so a storage failure cannot silently replace the visible state.
      const restoredMissionId = storedMissionId(data.routines, data.selectedMissionId);
      const next = { routines: data.routines, logs: data.logs, timer: data.timer, pastGoals: data.pastGoals || {}, selectedMissionId: restoredMissionId };
      if (owner) {
        try { await cloudLife.restore(next); }
        catch { setToast("계정 기록을 복원하지 못했어요. 연결 상태와 최신 기록을 확인해 주세요."); return; }
      } else {
        const restored = JSON.stringify({ ...next, onboarded: true });
        localStorage.setItem("morrow-v1", restored); lastStored.current = restored;
        applyLife(next);
        setStorageProblem(null);
      }
      setPreferSelectedMission(false);
      setLastSave(null);
      setModal(null); setToast("백업을 복원했어요.");
    } catch { setToast("백업 파일을 확인하거나 저장 공간을 확보해주세요."); }
    finally { if (backupRef.current) backupRef.current.value = ""; }
  }
  const parts: SourcePart[] = routines.map(({ id, name, icon }) => ({ id, name, icon }));
  if (!parts.length) parts.push({ id: null, name: "나의 일상", icon: 2 });
  for (const clip of clips) {
    if (!parts.some(part => part.id === clip.routineId)) {
      parts.push({ id: clip.routineId, name: clip.routineName, icon: 2 });
    }
  }

  function selectPartFiles(id: string | null, record?: Log) {
    const name = record?.name ?? parts.find(part => part.id === id)?.name;
    if (name === undefined || importing.current || busy) return;
    attachmentPart.current = { id, name, record };
    fileRef.current?.click();
  }

  function openBannerMoment() {
    if (!bannerRecord || importing.current || busy) return;
    setToast("");
    setGhostView("closed");
    if (recordClips.length) setRecordPreview(bannerRecord);
    else selectPartFiles(bannerRecord.routineId, bannerRecord);
  }

  function removeClip(id: string) {
    const clip = clips.find(item => item.id === id);
    if (!clip) return;
    URL.revokeObjectURL(clip.url);
    setClips(current => current.filter(item => item.id !== id));
    if (clips.length === 1) setCanResumeEdit(false);
    if (preview === id) setPreview(null);
  }

  function enterMomentStep(step: 0 | 1) {
    setPreview(null);
    setMomentStep(step);
  }

  function assembleParts() {
    if (!clips.length || importing.current) return;
    const arranged = arrangeMomentParts(clips, parts.map(part => part.id));
    if (canResumeEdit && arranged.some((cut, i) =>
      cut.id !== clips[i].id || cut.start !== clips[i].start || cut.end !== clips[i].end
    ) && !window.confirm("전체 컷의 순서와 구간을 다시 자동으로 정할까요? 직접 편집한 내용이 바뀝니다.")) return;
    setClips(arranged);
    setCanResumeEdit(true);
    enterMomentStep(1);
  }

  async function addFiles(files: FileList | null) {
    const part = attachmentPart.current;
    if (!files?.length || !part || importing.current) return;
    const selectedFiles = Array.from(files);
    importing.current = true;
    setLoadingClips(true);
    const added: Clip[] = [];
    try {
      if (clips.length + selectedFiles.length > 12)
        throw new Error("영상은 최대 12개까지 추가할 수 있어요.");
      if (
        clips.reduce((s, c) => s + c.file.size, 0) +
          selectedFiles.reduce((s, f) => s + f.size, 0) >
        250 * 1024 * 1024
      )
        throw new Error("영상은 합계 250MB까지 추가할 수 있어요.");
      for (const file of selectedFiles) {
        const url = URL.createObjectURL(file);
        try {
          const duration = await readVideoDuration(url);
          added.push({
            recordId: part.record?.id,
            routineId: part.id,
            routineName: part.name,
            id: crypto.randomUUID(),
            file,
            url,
            duration,
            start: 0,
            end: Math.min(Math.floor(duration * 10) / 10, 10),
          });
        } catch (e) {
          URL.revokeObjectURL(url);
          throw e;
        }
      }
      setClips(current => (canResumeEdit || part.record) ? addMomentSources(current, added) : [...current, ...added]);
      if (part.record) {
        if (!clips.length) setMomentWeek(part.record.date);
        setCanResumeEdit(true);
      }
      setToast(`${part.name}에 영상 ${added.length}개를 담았어요.`);
    } catch (e) {
      added.forEach((c) => URL.revokeObjectURL(c.url));
      setToast((e as Error).message);
    } finally {
      importing.current = false;
      attachmentPart.current = null;
      setLoadingClips(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  const timeline = useMemo(() => planMomentTimeline(clips), [clips]);
  const filmDate = recordPreview?.date ?? momentWeek;
  const filmWeek = weekRange(filmDate);
  const filmSeconds = weeklySeconds(logs, filmDate);
  const filmGoal = goalFor(filmDate);
  const filmStats = {
    theme: momentTheme,
    percent: filmGoal ? Math.floor((filmSeconds / (filmGoal * 60)) * 100) : 0,
    minutes: Math.floor(filmSeconds / 60),
    goal: filmGoal,
    start: filmWeek.start,
    end: filmWeek.end,
  };
  const exportSeconds = timeline.total;
  const invalidCuts = clips.some(
    (c) =>
      !Number.isFinite(c.start) ||
      !Number.isFinite(c.end) ||
      c.start < 0 ||
      c.end > c.duration ||
      c.end - c.start < 0.1 - 1e-6,
  );
  async function exportVideo() {
    setBusy(true);
    const controller = new AbortController(); exportAbort.current = controller;
    setExportStage("영상 변환을 준비하고 있어요");
    try {
      const { renderVideo } = await import("../lib/browser-export");
      const blob = await renderVideo(clips, { ...filmStats, muteAudio, resolution }, { signal: controller.signal, onStage: setExportStage });
      if (controller.signal.aborted) throw new Error("영상 만들기를 취소했어요.");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `moaon-${dateKey()}.mp4`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setToast("영상이 완성됐어요. 다운로드를 확인해주세요.");
    } catch (e) { setToast(controller.signal.aborted ? "영상 만들기를 취소했어요. 편집한 컷은 그대로 있어요." : (e as Error).message || "영상 변환에 실패했어요."); }
    finally { exportAbort.current = null; setExportStage(""); setBusy(false); }
  }
  const activeNav = workMode ? workPanel : tab;
  const nav = workMode ? [
    { id: "activity", label: "사용 현황", icon: BarChart3 },
    { id: "tasks", label: "작업리스트", icon: MessagesSquare },
  ] : [
    { id: "today", label: "오늘", icon: LayoutGrid },
    { id: "history", label: "나의 기록", icon: BarChart3 },
    { id: "moments", label: "모먼트", icon: Film },
  ];
  function goTo(target: string) {
    if (busy) return;
    setGhostView("closed");
    if (target === "#life") setSelected(dateKey());
    if (target === route) {
      if (fullscreenOpen) closeSession();
      scrollPageToTop();
      return;
    }
    navigateAppRoute(target);
  }
  function goBack() {
    if (busy) return;
    if (fullscreenOpen) closeSession();
    else backWithinApp();
  }
  function finishGuide(openMenu: boolean) {
    setGuideSeen(true);
    setReplayingGuide(false);
    try { localStorage.setItem(guideSeenKey, "1"); }
    catch { /* Keep the dismissal in memory when browser storage is unavailable. */ }
    if (openMenu) {
      setGhostView("menu");
    } else {
      requestAnimationFrame(() => {
        const target = replayingGuide ? document.getElementById("home-guide-trigger")
          : document.querySelector<HTMLButtonElement>("[data-ghost-trigger]:enabled");
        target?.focus({ preventScroll: true });
      });
    }
  }
  function navigateTo(id: string) {
    goTo(workMode ? id === "activity" ? "#work" : "#work/" + id : id === "today" ? "#life" : "#life/" + id);
  }
  function navigateFromHome(target: string) {
    if (target === "#life/history") {
      setSelected(todayKey);
      setCalendarYear(weekYear(todayKey));
      setCalendarMonth(todayKey.slice(0, 7));
    }
    goTo(target);
  }
  function actOnLifeBriefing(action: string) {
    closeGhost();
    switch (action) {
      case "session": launchSession(); break;
      case "create": openGoal(undefined, true); break;
      case "record": openManual(); break;
      case "backup": setModal("backup"); break;
      case "moment": {
        const log = logs.find(entry => entry.date === selected && entry.seconds > 0);
        if (log) openRecordMoment(log);
        break;
      }
      case "history":
        if (tab === "history") {
          requestAnimationFrame(() => {
            document.getElementById("history-records")?.scrollIntoView({ block: "start" });
            document.getElementById("history-week-title")?.focus({ preventScroll: true });
          });
        } else {
          setCalendarYear(weekYear(selected));
          setCalendarMonth(selected.slice(0, 7));
          goTo("#life/history");
        }
        break;
    }
  }
  const previousAway = useRef(ghostAway);
  useEffect(() => {
    if (ghostAway === previousAway.current) return;
    previousAway.current = ghostAway;
    if (ghostAway) backRef.current?.focus({ preventScroll: true });
    else document.querySelector<HTMLButtonElement>("[data-ghost-trigger]")?.focus({ preventScroll: true });
  }, [ghostAway]);
  const briefingData: BriefingData = {
    ready, todayKey, routineError: !!storageProblem, work: workConnection.summary,
    routine: { ...routineCounts, name: focus?.name ?? null, timerState, elapsedSeconds: Math.floor(elapsed),
      weekSeconds: total, weekGoalMinutes: goal },
  };
  const ghostNavigation = <GhostNavigation space={homeMode ? "home" : workMode ? "work" : "life"} route={route} briefingData={briefingData}
    focusMode={fullscreenOpen} workPaired={workConnection.paired || (Boolean(owner) && (workConnection.activity.registeredProviders.length > 0 || workConnection.runs.length > 0))}
    away={ghostAway} disabled={busy || !!modal || !!recordPreview || guideOpen} weeklyGoalProgress={progress}
    hintsEnabled={ready && !fullscreenOpen && !toast && timerState !== "running"}
    view={ghostView} onViewChange={changeGhostView} onNavigate={goTo} onPageBack={goBack}>
    {ghostView === "routines" && <RoutinePicker progress={progress} routines={routines} selectedId={focus?.id} timerId={timer?.routineId}
      onChoose={id => { closeGhost(); selectMission(id); }}
      onCreate={() => { closeGhost(); openGoal(undefined, true); }} />}
    {ghostView === "agents" && <div ref={setWorkDock} />}
    {ghostView === "briefing" && <LifeBriefing history={tab === "history"} today={todayKey} date={selected} logs={logs}
      weekGoalMinutes={goalFor(selected)} routine={registeredRoutines.find(r => r.id === focus?.id)} timer={timerState}
      storageProblem={!!storageProblem} onAction={actOnLifeBriefing} />}
  </GhostNavigation>;
  const todayStorageWarning = tab === "today" && storageProblem !== null;
  const backupLabel = todayStorageWarning ? "저장 중지 · 데이터 관리" : "데이터 관리";
  const storageWarning = storageProblem && <div className="storage-warning" role={tab === "today" ? undefined : "alert"}>
    <strong>{storageProblem === "conflict" ? "다른 곳에서 Life 기록이 변경됐어요" : owner ? "계정 기록을 동기화하지 못했어요" : "저장된 데이터를 확인할 수 없어요"}</strong>
    <p>{storageProblem === "conflict" ? "이 탭의 변경 사항은 자동 저장을 멈췄어요. 필요하면 백업한 뒤 새로고침해 주세요." : owner ? cloudLife.errorText || "연결을 확인한 뒤 다시 시도해 주세요. 아직 저장되지 않은 변경은 이 화면에 남아 있어요." : "기존 데이터를 보호하기 위해 자동 저장을 멈췄어요. 백업 파일에서 복원할 수 있어요."}</p>
    {tab !== "today" && <button type="button" onClick={() => setModal("backup")}>데이터 관리</button>}
    {storageProblem === "invalid" && lastStored.current !== null && <button type="button" onClick={downloadRawStorage}>원본 파일 저장</button>}
    {owner && storageProblem !== "conflict"
      ? <button type="button" onClick={cloudLife.retry}>다시 시도</button>
      : <button type="button" onClick={() => window.location.reload()}>새로고침</button>}
  </div>;
  if (owner && !ready && !homeMode && !workMode) return <main className="account-record-status">
    <p role="status">{storageProblem ? "계정의 Life 기록을 불러오지 못했어요." : "계정의 Life 기록을 불러오는 중이에요."}</p>
    {storageProblem && <button type="button" onClick={cloudLife.retry}>다시 시도</button>}
    <a href="#home">홈으로</a><AccountButton />
  </main>;
  return <>
    <input ref={fileRef} type="file" accept="video/*" multiple hidden onChange={e => addFiles(e.target.files)} />
    {homeMode ? <UnifiedHome {...briefingData} lifeProgressByDay={lifeProgressByDay} onNavigate={navigateFromHome}
      accountWarning={owner && (storageProblem || workConnection.cloudError) ? <div className="account-sync-warning" role="alert">
        {storageProblem && <p>계정의 Life 기록을 확인해 주세요. <a href="#life">Life 열기</a></p>}
        {workConnection.cloudError && <p>{workConnection.cloudError} <a href="#work">Work 열기</a></p>}
      </div> : null}
      onOpenGuide={() => { setGhostView("closed"); setReplayingGuide(true); }} /> : (
    <div className={workMode ? "app-shell work-mode" : "app-shell"} data-ghost-away={ghostAway || undefined}>
      <aside className="sidebar" inert={fullscreenOpen}>
        <a className="brand" href="#home" aria-label="모아온 홈" onClick={event => { if (busy) event.preventDefault(); else followAppLink(event); }}>
          <span className="brand-mark">
            <Duck size={36} />
          </span>
        </a>
        <nav aria-label="주 메뉴">
          {nav.map((n) => (
            <button
              key={n.id}
              disabled={busy}
              className={activeNav === n.id ? "nav-item active" : "nav-item"}
              aria-current={activeNav === n.id ? "page" : undefined}
              onClick={() => navigateTo(n.id)}
            >
              <n.icon size={20} />
              {n.label}
              {activeNav === n.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        {!workMode && <>
        <div className="sidebar-bottom">
          <div className="mini-leaf">
            <Duck size={64} />
          </div>
          <p>
            작은 오늘을 모아,
            <br />
            더 나은 나로.
          </p>
          <span>AT YOUR OWN PACE.</span>
        </div>
        <div className="profile">
          <div>나</div>
          <section>
            <strong>목표를 향해 달리는 중</strong>
          </section>
        </div>
        </>}
      </aside>
      <main className={workMode ? "work-page" : tab === "today" ? "today-page" : undefined} inert={fullscreenOpen}>
        <header className={`topbar ${workMode ? "work-topbar" : tab === "today" ? "today-topbar" : tab === "history" || momentStep === 0 ? historyStyles.topbar : ""}`}>
          <div className="topbar-start"><button ref={backRef} type="button" className="space-back" onClick={goBack} disabled={busy} aria-label="뒤로가기">
            <ChevronLeft size={19} aria-hidden="true" /><span>뒤로</span>
          </button><AccountButton className="detail-account-button" /></div>
          <div className="topbar-actions">
            {workMode && !ghostAway && <a className="work-connect" href="#work/agents" aria-label="에이전트 연결" title="에이전트 연결"
              onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault(); goTo("#work/agents");
              }}>
              <Plug size={17} aria-hidden="true" /><span><span className="connect-prefix">에이전트 </span>연결</span>
            </a>}
            {!workMode && <button className="backup-link" type="button" aria-label={backupLabel} title={backupLabel} aria-haspopup="dialog"
              data-storage-warning={todayStorageWarning || undefined} onClick={() => setModal("backup")}>
              <Settings2 size={17} aria-hidden="true" /><span>{todayStorageWarning ? "저장 중지" : "데이터 관리"}</span>
            </button>}
            {!workMode && tab === "today" && <span className="storage-announcement" role="alert">
              {todayStorageWarning && "자동 저장이 중지됐어요. 데이터 관리에서 확인해 주세요."}
            </span>}
            {!workMode && tab === "today" && <button type="button" className="manage-routines" aria-label="루틴 관리" title="루틴 관리" aria-haspopup="dialog"
              onClick={() => { setEditing(null); setModal("manage"); }}>
              <ListChecks size={17} aria-hidden="true" /><span>루틴 관리</span>
            </button>}
          </div>
          <time className="topbar-date" dateTime={ready ? todayKey : undefined}>
            {ready ? <>{new Date(now).toLocaleDateString("ko-KR", { month: "long", day: "numeric" })}<span className="header-weekday"> {new Date(now).toLocaleDateString("ko-KR", { weekday: "long" })}</span></> : "오늘"}
          </time>
        </header>
        {!workMode && tab !== "today" && storageWarning}
        <div ref={pageContentRef} className={workMode ? "page-content work-content" : tab === "history" ? `page-content ${historyStyles.content}` : "page-content"}>
          {workMode ? <WorkSpace panel={workPanel} chatKey={workChat} taskDay={taskDay} dock={workDock} connection={workConnection} onAgentSelected={closeGhost} /> : <>
          {tab === "moments" && momentStep === 0 && <div className={historyStyles.bannerFrame}><PageHeading /></div>}
          {tab === "today" && (
            <>
              <div className="today-overview">
                {ready && <TodayAction routine={focus} bannerRef={bannerRef}
                  pickerOpen={pickerOpen} onChange={showRoutinePicker}
                  timerState={sessionView && !sessionView.closing ? sessionView.bannerState : timerState} elapsed={time(elapsed)}
                  record={bannerRecord} today={todayKey} practicedDays={practicedDays}
                  momentClip={recordClips[0]} momentLoading={loadingClips}
                  onMoment={openBannerMoment} />}
                <div className="week-strip" role="group" aria-label="이번 주 날짜">
                  <div className="week-days">
                    {days.map((d, index) => {
                      const key = dateKey(d);
                      const done = logs.some((l) => l.date === key);
                      const future = key > todayKey;
                      const dayProgress = lifeProgressByDay[index];
                      const dayLabel = [
                        `${d.getMonth() + 1}월 ${d.getDate()}일`,
                        key === todayKey && "오늘",
                        future ? "예정" : done ? "기록 있음" : "기록 없음",
                        done && !future && (goal ? `주간 목표 ${formatGoalPercent(dayProgress)} 달성` : "목표 미설정"),
                      ].filter(Boolean).join(", ");
                      return (
                        <button
                          type="button"
                          key={key}
                          className={`day ${selected === key ? "selected" : ""} ${key === todayKey ? "is-today" : ""} ${key < todayKey ? "is-past" : ""}`}
                          disabled={future}
                          onClick={() => setSelected(key)}
                          aria-label={dayLabel}
                          aria-current={key === todayKey ? "date" : undefined}
                          aria-pressed={selected === key}
                        >
                          <span>
                            {d.toLocaleDateString("ko-KR", { weekday: "short" })}
                          </span>
                          <span className="day-number">
                            <CalendarGhost progress={dayProgress} />
                            <strong>{d.getDate()}</strong>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="today-tracking">
                <WeeklySummary routines={weekCards} total={total} goal={goal} progress={progress} week={currentWeek} />
                <RoutineControls state={timerState} ready={ready && !!focus} canRecord={ready && routines.length > 0}
                  hasWholeSecond={elapsed >= 1} launchRef={launchRef} onLaunch={launchSession}
                  onStop={() => setTimerRunning(false)} onFinish={finishPausedSession} onManual={() => openManual()} />
              </div>
            </>
          )}
          {tab === "history" && (
            <div className={`history-layout ${historyStyles.history}`}>
              <div ref={historyBannerRef} className={`${historyStyles.bannerFrame} ${historyStyles.pinned}`}>
                <PageHeading history />
              </div>
              <div className={historyStyles.overview}>
                <section className={`card calendar-card ${historyStyles.calendar}`} data-view={calendarView} aria-label="기록 달력">
                  <div className="calendar-header">
                    <div><span className="eyebrow">나의 기록</span><h2>한 주씩 채워가는 목표</h2></div>
                    <button className="calendar-today" onClick={() => { setCalendarYear(weekYear(dateKey())); setCalendarMonth(dateKey().slice(0, 7)); setSelected(dateKey()); }}>이번 주</button>
                  </div>
                  <div className="calendar-view-switch" role="group" aria-label="달력 보기 방식">
                    <button type="button" aria-pressed={calendarView === "week"} onClick={() => setCalendarView("week")}>주간 보기</button>
                    <button type="button" aria-pressed={calendarView === "month"} onClick={() => setCalendarView("month")}>월간 보기</button>
                  </div>
                  {calendarView === "week" ? <>
                  <div className="calendar-month-bar">
                    <button className="icon-button" aria-label="이전 해" onClick={() => moveYear(-1)}><ChevronLeft size={20} /></button>
                    <h3 aria-live="polite">{calendarYear}년</h3>
                    <button className="icon-button" aria-label="다음 해" disabled={calendarYear >= weekYear(dateKey())} onClick={() => moveYear(1)}><ChevronRight size={20} /></button>
                  </div>
                  <div className="weekly-calendar-grid" aria-label={`${calendarYear}년 주간 달성률`}>
                    {calendarWeeks.map((week) => {
                      const seconds = weeklySeconds(logs, week.start);
                      const weekGoal = goalFor(week.start);
                      const percentage = weekGoal > 0 ? Math.floor(seconds / (weekGoal * 60) * 100) : 0;
                      const future = week.start > dateKey();
                      const isSelected = week.start === historyWeek.start;
                      return <button key={week.start} className={`weekly-calendar-week ${isSelected ? "selected" : ""} ${week.end < dateKey() ? "is-past" : ""}`} disabled={future} aria-pressed={isSelected} aria-current={week.start === weekRange(dateKey()).start ? "date" : undefined} aria-label={`${week.number}주차, ${week.start}부터 ${week.end}, ${future ? "예정" : weekGoal ? `주간 목표 ${percentage}% 달성, ${Math.floor(seconds / 60)}분 기록` : "설정된 목표 없음"}`} onClick={() => setSelected(week.start > dateKey() ? dateKey() : week.start)}>
                        <span className="weekly-ghost"><CalendarGhost progress={percentage} /><span>{week.number}</span></span>
                      </button>;
                    })}
                  </div>
                  <p className="weekly-calendar-hint">유령 하나는 한 주 · 색이 찰수록 목표에 가까워져요</p>
                  </> : <>
                    <div className="calendar-month-bar">
                      <button className="icon-button" aria-label="이전 달" onClick={() => moveHistoryMonth(-1)}><ChevronLeft size={20} /></button>
                      <h3 aria-live="polite">{monthYear}년 {monthNumber}월</h3>
                      <button className="icon-button" aria-label="다음 달" disabled={calendarMonth >= dateKey().slice(0, 7)} onClick={() => moveHistoryMonth(1)}><ChevronRight size={20} /></button>
                    </div>
                    <div className="calendar-weekdays" aria-hidden="true">{["월", "화", "수", "목", "금", "토", "일"].map(day => <span key={day}>{day}</span>)}</div>
                    <div className="calendar-grid">
                      {monthCells.map((day, index) => {
                        if (day === null) return <span key={`blank-${index}`} />;
                        const key = `${calendarMonth}-${String(day).padStart(2, "0")}`;
                        const future = key > todayKey;
                        const dayGoal = goalFor(key);
                        const percentage = dayGoal ? Math.floor(weeklySeconds(logs, key, undefined, true) / (dayGoal * 60) * 100) : 0;
                        return <button key={key} className={`calendar-day ${selected === key ? "selected" : ""} ${key < todayKey ? "is-past" : ""}`} disabled={future} aria-pressed={selected === key} aria-current={key === todayKey ? "date" : undefined} aria-label={`${monthNumber}월 ${day}일, ${future ? "예정" : `주간 목표 ${percentage}% 달성`}`} onClick={() => { setSelected(key); setCalendarYear(weekYear(key)); }}>
                          <span className="calendar-date-row"><CalendarGhost progress={logs.some(log => log.date === key) ? percentage : 0} /><span className="calendar-date">{day}</span></span>
                        </button>;
                      })}
                    </div>
                  </>}
                </section>
              </div>
              <div className={`${historyStyles.overview} ${historyStyles.recordPage}`} id="history-records">
                <section className={`card history-detail ${historyStyles.detail}`} id="history-detail" aria-labelledby="history-week-title">
                  <div className="section-heading">
                    <h2 id="history-week-title" tabIndex={-1}>
                      {Number(historyWeek.start.slice(5, 7))}.{historyWeek.start.slice(8)} – {Number(historyWeek.end.slice(5, 7))}.{historyWeek.end.slice(8)} 기록
                    </h2>
                    <input
                      aria-label="기록 날짜"
                      type="date"
                      value={selected}
                      max={dateKey()}
                      onChange={(e) => {
                        if (e.target.value) {
                          setSelected(e.target.value);
                          setCalendarYear(weekYear(e.target.value));
                          setCalendarMonth(e.target.value.slice(0, 7));
                        }
                      }}
                    />
                  </div>
                  <div className={historyStyles.entries} key={historyWeek.start} role="region" aria-label="주간 기록 목록" tabIndex={0}>
                    {weekLogs.length ? (
                      <ActivityHistory logs={weekLogs} today={todayKey}
                        onDelete={id => setLogs(current => current.filter(log => log.id !== id))} />
                    ) : (
                      <div className="empty">
                        <BookOpen size={32} />
                        <h3>이 주에 저장한 기록이 없어요</h3>
                        <p>{routines.length ? "실천한 루틴이 있다면 시간을 남겨보세요." : "첫 루틴을 만들고 시간을 기록해 보세요."}</p>
                        <button
                          className="primary"
                          onClick={() => routines.length ? openManual() : openGoal()}
                        >
                          {routines.length ? "시간 기록하기" : "첫 루틴 만들기"}
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}
          {tab === "moments" && (
            <div className={`moments-layout moment-step-${momentStep}`}>
              {momentStep > 0 && <div className="moment-step-header">
                <button type="button" className="moment-step-back" aria-label="이전 단계" disabled={busy} onClick={() => setMomentStep(momentStep === 3 ? 2 : momentStep === 2 ? 1 : 0)}><ChevronLeft size={20} /></button>
                <div><span>모먼트 만들기 · {momentStep} / 3</span><h1>{momentStep === 1 ? "장면을 정리해요" : momentStep === 2 ? "영상에 분위기를 더해요" : "영상을 완성해요"}</h1></div>
              </div>}
              {momentStep !== 3 && <div className="moments-main">
                {momentStep === 0 && <>
                  <MomentSources parts={parts} clips={clips} loading={loadingClips} selectedRoutineId={focus?.id} onAdd={selectPartFiles} onRemove={removeClip}
                    onAssemble={assembleParts} onResume={canResumeEdit && clips.length ? () => enterMomentStep(1) : undefined} />
                </>}
                {momentStep === 2 && <section className="card moment-design">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">영상 디자인</span>
                      <h2>모아온의 시그니처</h2>
                    </div>
                    <span className="format-tag">첫 컷과 마지막 컷에 표지</span>
                  </div>
                  <div className="design-controls">
                    <label>
                      기록을 담을 주
                      <input
                        type="date"
                        max={dateKey()}
                        value={momentWeek}
                        disabled={busy}
                        onChange={(e) => {
                          if (e.target.value) setMomentWeek(e.target.value);
                        }}
                      />
                    </label>
                    <span>
                      {filmWeek.start.slice(5).replace("-", ".")} –{" "}
                      {filmWeek.end.slice(5).replace("-", ".")}
                      <strong>
                        {filmStats.percent}% 달성 · {filmStats.minutes}분
                      </strong>
                    </span>
                  </div>
                  <div className="theme-picker-heading"><strong>테마 선택</strong><span>영상의 분위기를 골라주세요</span></div>
                  <div className="theme-picker">
                    {momentThemes.map((t) => (
                      <button
                        key={t.id}
                        disabled={busy}
                        aria-pressed={momentTheme === t.id}
                        onClick={() => setMomentTheme(t.id)}
                        className={momentTheme === t.id ? "selected" : ""}
                      >
                        <i
                          style={{ background: `linear-gradient(145deg, ${t.bg}, ${t.accent})` }}
                        >{momentTheme === t.id && <Check size={15} strokeWidth={3} />}</i>
                        <strong>{t.name}</strong>
                        <small>{t.description}</small>
                      </button>
                    ))}
                  </div>
                  <MomentPreview clips={clips} timeline={timeline} design={filmStats} disabled={invalidCuts} onError={setToast} />
                  <p className="design-note">
                    {clips.length ? "추가한 영상의 선택 구간을 순서대로 보여줘요. 미리보기는 소리 없이 재생돼요. 완성 영상에는 음소거를 선택하지 않으면 원본 소리가 포함됩니다." : "영상을 추가하면 선택한 컷으로 미리 볼 수 있어요. 지금은 임시 장면을 보여줍니다."}
                  </p>
                  <button type="button" className="primary moment-next moment-design-next" disabled={!clips.length || busy || invalidCuts || exportSeconds > 60} onClick={() => setMomentStep(3)}>다음 <ArrowRight size={17} /></button>
                </section>}
                {momentStep === 1 && (
                  <section className="card clip-list">
                    <div className="section-heading">
                      <h2>
                        편집 순서 <span>{clips.length}</span>
                      </h2>
                      <span className="subtle">순서와 구간을 조절하세요</span>
                    </div>
                    <MomentSequence clips={clips} />
                    {!clips.length && <p className="moment-empty-cuts">영상을 추가해 첫 장면을 만들어보세요.</p>}
                    {clips.map((c, i) => (
                      <div className="clip" key={c.id}>
                        <div className="clip-head">
                          <ClipThumbnail url={c.url} start={c.start} duration={c.duration} name={c.file.name} onClick={() => setPreview(preview === c.id ? null : c.id)} />
                          <div className="clip-details">
                          <span className="clip-index">{c.routineName} · 컷 {i + 1} · {Math.max(0, c.end - c.start).toFixed(1)}초</span>
                        <div className="clip-controls">
                          <label>
                            <input aria-label={`${i + 1}번 컷 시작 시간 (초)`}
                              type="number"
                              min="0"
                              step="0.1"
                              max={c.duration}
                              value={c.start}
                              disabled={busy}
                              onChange={(e) =>
                                setClips((v) =>
                                  v.map((x) =>
                                    x.id === c.id
                                      ? { ...x, start: Number(e.target.value) }
                                      : x,
                                  ),
                                )
                              }
                            />
                          </label>
                          <span>→</span>
                          <label>
                            <input aria-label={`${i + 1}번 컷 끝 시간 (초)`}
                              type="number"
                              min="0.1"
                              step="0.1"
                              max={c.duration}
                              value={c.end}
                              disabled={busy}
                              onChange={(e) =>
                                setClips((v) =>
                                  v.map((x) =>
                                    x.id === c.id
                                      ? { ...x, end: Number(e.target.value) }
                                      : x,
                                  ),
                                )
                              }
                            />
                          </label>
                          <span className="clip-seconds">초</span>
                        </div>
                          </div>
                          <div className="clip-actions">
                          <button
                            className="icon-button"
                            aria-label={`${i + 1}번 컷 위로`}
                            disabled={!i || busy}
                            onClick={() =>
                              setClips((v) => {
                                const a = [...v];
                                [a[i - 1], a[i]] = [a[i], a[i - 1]];
                                return a;
                              })
                            }
                          >
                            <ArrowUp size={16} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`${i + 1}번 컷 아래로`}
                            disabled={i === clips.length - 1 || busy}
                            onClick={() =>
                              setClips((v) => {
                                const a = [...v];
                                [a[i + 1], a[i]] = [a[i], a[i + 1]];
                                return a;
                              })
                            }
                          >
                            <ArrowDown size={16} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`${i + 1}번 컷 삭제`}
                            disabled={busy}
                            onClick={() => removeClip(c.id)}
                          >
                            <X size={17} />
                          </button>
                          </div>
                        </div>
                        <div className="clip-trim-sliders">
                          <label>시작 <output>{c.start.toFixed(1)}초</output><input type="range" aria-label={`${i + 1}번 컷 시작 위치`} min="0" max={Math.max(0, c.duration - 0.1)} step="0.1" value={c.start} disabled={busy} onChange={(e) => { const value = Number(e.target.value); setClips((v) => v.map((x) => x.id === c.id ? { ...x, start: Math.min(value, Math.max(0, x.end - 0.1)) } : x)); }} /></label>
                          <label>끝 <output>{c.end.toFixed(1)}초</output><input type="range" aria-label={`${i + 1}번 컷 끝 위치`} min="0.1" max={c.duration} step="0.1" value={c.end} disabled={busy} onChange={(e) => { const value = Number(e.target.value); setClips((v) => v.map((x) => x.id === c.id ? { ...x, end: Math.min(x.duration, Math.max(value, x.start + 0.1)) } : x)); }} /></label>
                          <small>썸네일을 눌러 선택한 구간을 재생할 수 있어요.</small>
                        </div>
                        {preview === c.id && (
                          <video
                            key={c.url}
                            controls
                            src={`${c.url}#t=${c.start},${c.end}`}
                            className="clip-preview"
                          />
                        )}
                      </div>
                    ))}
                    <button type="button" className="moment-add-more" disabled={busy || loadingClips} onClick={() => enterMomentStep(0)}><Plus size={17} /> 루틴별 소스 관리</button>
                    <div className="moment-step-footer"><span>선택 {exportSeconds.toFixed(1)}초 / 60초 · {exportSeconds > 60 ? `${(exportSeconds - 60).toFixed(1)}초 줄여주세요` : `${Math.max(0, 60 - exportSeconds).toFixed(1)}초 남음`}</span><button type="button" className="primary moment-next" disabled={!clips.length || busy || loadingClips || invalidCuts || exportSeconds > 60} onClick={() => setMomentStep(2)}>다음 <ArrowRight size={17} /></button></div>
                    {(invalidCuts || exportSeconds > 60) && <p className="moment-step-error">{invalidCuts ? "각 컷의 시작과 끝 구간을 확인해주세요." : "선택한 영상은 합계 60초까지 담을 수 있어요."}</p>}
                  </section>
                )}
              </div>}
              {momentStep === 3 && <aside className="export-panel card">
                <div className="section-heading">
                  <h2>내보내기</h2>
                  <span className="format-tag">MP4</span>
                </div>
                <div className="export-count">
                  {exportSeconds.toFixed(1)}
                  <small> / 60초</small>
                </div>
                <div
                  className={`export-track ${exportSeconds > 60 ? "over" : ""}`}
                >
                  <i
                    style={{
                      width: `${Math.min(100, (exportSeconds / 60) * 100)}%`,
                    }}
                  />
                </div>
                <p className="subtle">
                  {exportSeconds > 60
                    ? "컷 길이의 합계를 60초 이하로 줄여주세요."
                    : invalidCuts
                      ? "각 컷의 시작과 끝 구간을 확인해주세요."
                      : `선택한 컷 ${clips.length}개 · 표지는 영상 위에 표시돼요.`}
                </p>
                <div className="export-spec">
                  <span>
                    디자인
                    <strong>
                      {momentThemes.find((t) => t.id === momentTheme)?.name} ·
                      앞뒤 표지
                    </strong>
                  </span>
                  <span>
                    화면 비율<strong>9:16 세로 영상</strong>
                  </span>
                  <span>
                    해상도<strong>{resolution === "1080" ? "1080 × 1920" : "720 × 1280"}</strong>
                  </span>
                  <span>
                    영상 보관<strong>기기에서만 처리</strong>
                  </span>
                </div>
                <fieldset className="export-quality" disabled={busy}>
                  <legend>영상 해상도</legend>
                  <label><input type="radio" name="resolution" value="720" checked={resolution === "720"} onChange={() => setResolution("720")} /><span><strong>720p</strong><small>빠르고 가볍게</small></span></label>
                  <label><input type="radio" name="resolution" value="1080" checked={resolution === "1080"} onChange={() => setResolution("1080")} /><span><strong>1080p</strong><small>더 선명하게</small></span></label>
                  <p>1080p는 더 많은 시간과 기기 메모리가 필요해요. 원본보다 높은 해상도를 선택해도 원본의 디테일이 늘어나지는 않아요.</p>
                </fieldset>
                <label className="export-mute">
                  <span><strong>영상 음소거</strong><small>{muteAudio ? "소리 없이 저장" : "원본 소리 포함"}</small></span>
                  <input type="checkbox" checked={muteAudio} disabled={busy} onChange={(event) => setMuteAudio(event.target.checked)} />
                  <span className="export-mute-switch" aria-hidden="true" />
                </label>
                <button
                  className="primary export-button"
                  onClick={exportVideo}
                  disabled={
                    !clips.length ||
                    busy ||
                    loadingClips ||
                    exportSeconds > 60 ||
                    invalidCuts
                  }
                >
                  {busy ? (
                    <LoaderCircle className="spin" size={18} />
                  ) : (
                    <Download size={18} />
                  )}
                  {busy ? "영상을 연결하고 있어요…" : "영상 만들고 다운로드"}
                </button>
                {busy && <div className="export-status" role="status"><span>{exportStage}</span><button type="button" onClick={() => { setExportStage("취소하고 있어요"); exportAbort.current?.abort(); }}>만들기 취소</button></div>}
                <p className="privacy-note">
                  <Leaf size={15} />
                  영상은 이 기기에서 처리되며 서버로 전송되지 않아요. 변환하는 동안 이 화면을 열어두세요.
                </p>
              </aside>}
            </div>
          )}
          </>}
        </div>
        {!workMode && tab === "today" && <p className="home-caption" hidden={fullscreenOpen || ghostView !== "closed" || !!modal}>
          작은 오늘이 모여 더 나은 나로
        </p>}
      </main>
      {recordPreview && <RecordMomentPreview routineName={recordPreview.name} clips={recordClips} design={filmStats}
        onClose={() => setRecordPreview(null)} onEdit={() => {
          setRecordPreview(null);
          enterMomentStep(1);
          goTo("#life/moments");
        }} />}
      {sessionView && focus && <FocusSession routineName={focus.name} elapsedLabel={time(displayedSessionSeconds)}
        running={sessionView.closing?.running ?? !!timer?.started} canSave={displayedSessionSeconds >= 1} navigation={ghostNavigation}
        initialBounds={sessionView.initialBounds} bannerRef={bannerRef} closing={!!sessionView.closing}
        closeRef={fullscreenCloseRef} onClose={closeSession} onClosed={finishSessionClose}
        onToggle={() => setTimerRunning(!timer?.started)} onSave={saveTimer} />}
      {!workMode && tab === "history" && !modal && !fullscreenOpen && (
        <div className={`scroll-tip ${historyStyles.scrollHint} ${showScrollTip ? "is-visible" : ""}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
            <path d="M7 7l5 5 5-5M7 12l5 5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby="modal-title"
        onCancel={event => {
          event.preventDefault();
          setModal(modal === "manage-goal" ? "manage" : null);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setModal(null);
        }}
      >
        <div className="modal">
          <div className="section-heading">
            {modal === "manage-goal" && <button type="button" className="icon-button manage-back" aria-label="루틴 관리로 돌아가기"
              onClick={() => setModal("manage")}><ChevronLeft size={20} aria-hidden="true" /></button>}
            <h2 id="modal-title" tabIndex={-1}>
              {modal === "manage" ? "루틴 관리" : modal === "backup" ? "내 기록 지키기" : isGoalEditor
                ? editing
                  ? "루틴 수정"
                  : "새로운 작은 약속"
                : "실천한 시간 기록"}
            </h2>
            <button
              className="icon-button"
              aria-label="닫기"
              onClick={() => setModal(null)}
            >
              <X size={22} />
            </button>
          </div>
          {modal === "manage" ? <div className="routine-manager">
            {routines.length ? <ul className="routine-list" aria-label="등록한 루틴">
              {registeredRoutines.map(r => {
                const Icon = icons[r.icon] ?? Leaf;
                const seconds = r.seconds;
                return <li className="routine-row" key={r.id}>
                  <div className={`routine-icon ${r.color}`}><Icon size={20} aria-hidden="true" /></div>
                  <div className="routine-info">
                    <h3>{r.name}{seconds >= r.minutes * 60 && <Check size={14} aria-label="목표 달성" />}</h3>
                    <span>이번 주 {Math.floor(seconds / 60)}분 · 목표 {r.minutes}분</span>
                    <div className="small-track"><i style={{ width: `${Math.min(100, seconds / (r.minutes * 60) * 100)}%` }} /></div>
                  </div>
                  <button type="button" className="icon-button muted" aria-label={`${r.name} 수정`}
                    data-return-focus={editing === r.id || undefined} onClick={() => openGoal(r)}>
                    <PenLine size={16} aria-hidden="true" />
                  </button>
                </li>;
              })}
            </ul> : <p className="subtle">아직 등록한 루틴이 없어요.</p>}
            <button type="button" className="primary" onClick={() => openGoal()}><Plus size={17} /> 루틴 추가</button>
          </div> : modal === "backup" ? <div className="backup-panel">
            {todayStorageWarning && storageWarning}
            <p>{owner ? "이 계정의 루틴과 기록을 파일로 보관하거나, 이전에 저장한 Life 백업을 이 계정으로 가져올 수 있어요." : "루틴과 기록은 이 기기에만 저장돼요. 브라우저 데이터를 지우거나 기기를 바꾸기 전에 백업해 주세요."}</p>
            <button type="button" className="primary" onClick={downloadBackup}><Download size={18} /> 백업 파일 저장</button>
            <button type="button" className="backup-restore" onClick={() => backupRef.current?.click()}>백업 파일에서 복원</button>
            <input ref={backupRef} type="file" accept="application/json,.json" hidden onChange={(e) => void restoreBackup(e.target.files?.[0])} />
            <small>복원하면 {owner ? "이 계정" : "현재 기기"}의 루틴, 기록과 타이머가 백업 내용으로 바뀝니다. 진행 중인 타이머는 백업 시점에서 일시정지된 상태로 복원되며, 영상은 포함되지 않아요.</small>
          </div> : <>
          <p className="subtle">
            {isGoalEditor
              ? "월요일부터 일요일까지, 한 주에 실천할 시간을 정해요."
              : "타이머를 켜지 않았어도 괜찮아요."}
          </p>
          <form onSubmit={submit}>
            {isGoalEditor ? (
              <>
                <label>
                  어떤 루틴을 만들까요?
                  <input
                    autoFocus
                    required
                    maxLength={40}
                    placeholder="예: 아침 스트레칭"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>루틴 아이콘</label>
                <div className="icon-picker">
                  {icons.map((Icon, i) => (
                    <button
                      type="button"
                      aria-label={["독서", "운동", "마음챙김", "음악"][i]}
                      aria-pressed={icon === i}
                      className={icon === i ? "selected" : ""}
                      key={i}
                      onClick={() => setIcon(i)}
                    >
                      <Icon size={23} />
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <label>
                  어떤 루틴을 했나요?
                  <select
                    value={recordRoutine}
                    onChange={(e) => setRecordRoutine(e.target.value)}
                    required
                  >
                    {routines.map((r) => (
                      <option value={r.id} key={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  기록할 날짜
                  <input
                    type="date"
                    required
                    max={dateKey()}
                    value={recordDate}
                    onChange={(e) => setRecordDate(e.target.value)}
                  />
                </label>
              </>
            )}
            <label>
              {isGoalEditor ? "주간 목표 시간 (분)" : "실천한 시간 (분)"}
              <input
                type="number"
                min="1"
                max={isGoalEditor ? 10080 : 1440}
                step="1"
                required
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </label>
            <div className="minute-presets">
              {(isGoalEditor ? [30, 60, 120, 180] : [10, 15, 30, 60]).map(
                (m) => (
                  <button
                    type="button"
                    onClick={() => setMinutes(String(m))}
                    key={m}
                    className={Number(minutes) === m ? "selected" : ""}
                  >
                    {m}분
                  </button>
                ),
              )}
            </div>
            <button className="primary" type="submit">
              <Check size={18} />
              {isGoalEditor ? "루틴 저장하기" : "기록 저장하기"}
            </button>
            {editing && isGoalEditor && (
              <button
                type="button"
                className="delete-button"
                disabled={timer?.routineId === editing}
                onClick={() => {
                  if (
                    confirm("이 루틴을 삭제할까요? 이전 기록은 유지됩니다.")
                  ) {
                    preservePastGoals();
                    setRoutines((v) => v.filter((r) => r.id !== editing));
                    if (selectedMissionId === editing) {
                      setSelectedMissionId(null);
                      setPreferSelectedMission(false);
                    }
                    setModal(modal === "manage-goal" ? "manage" : null);
                  }
                }}
              >
                {timer?.routineId === editing ? "타이머를 저장한 후 삭제할 수 있어요" : "이 루틴 삭제"}
              </button>
            )}
          </form>
          </>}
        </div>
      </dialog>
      {!workMode && toast && !(sessionView?.closing && toast === savedRecordToast) && (
        <div className="toast">
          <Check size={17} aria-hidden="true" />
          <span role="status">{owner && toast === savedRecordToast && (cloudLife.pending || storageProblem)
            ? (storageProblem ? "계정에 아직 저장되지 않았어요." : "계정에 기록을 저장하고 있어요.") : toast}</span>
          {tab !== "today" && toast === savedRecordToast && savedRecord && <button className="toast-moment-action" type="button"
            onClick={() => openRecordMoment(savedRecord)}>{momentActionLabel}<ArrowRight size={14} aria-hidden="true" /></button>}
        </div>
      )}
    </div>
    )}
    {!fullscreenOpen && ghostNavigation}
    {guideOpen && <YuriGuide onFinish={finishGuide} />}
  </>;
}
