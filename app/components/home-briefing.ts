import { formatElapsed, peakDayIndices, workDateKey } from "../../lib/work-activity";
import { weekRange } from "../../lib/weekly.mjs";
import type { YuriCard } from "./yuri-surface";

export type RoutineSummary = {
  name: string | null;
  timerState: "running" | "paused" | null;
  elapsedSeconds: number;
  todaySeconds: number;
  weekSeconds: number;
  weekGoalMinutes: number;
  weekSessions: number;
  highlight?: { name: string; seconds: number };
  days: number[];
};

export type WorkSummary = {
  state: "loading" | "unpaired" | "online" | "offline";
  hasData: boolean;
  totalMs: number;
  activeMs: number;
  activeDays: number[];
  daysWithUnknownDuration: boolean[];
  daysWithPartialDuration: boolean[];
  requests: number;
  measuredRequests: number;
  durationKnown: boolean;
  tokens: number | null;
  synced: number;
  days: number[];
};

export type BriefingData = {
  ready: boolean;
  routineError: boolean;
  routine: RoutineSummary;
  work: WorkSummary;
  todayKey: string;
};

export type BriefingTopic = "overview" | "balance" | "todayOverview" | "lifeTime" | "workTime" | "routine" | "work" | "workPeak" | "workTimePeak" | "tokens" | "routinePeak" | "todayLife" | "todayWork" | "help";

export const weekdays = ["월", "화", "수", "목", "금", "토", "일"];
export const count = new Intl.NumberFormat("ko-KR");
export const syncFormat = new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
export const duration = (seconds: number) => formatElapsed(seconds * 1000);

const life = { id: "#life", label: "오늘의 루틴" };
const history = { id: "#life/history", label: "나의 기록 보기" };
const workList = { id: "#work/tasks", label: "작업리스트 보기" };
const connect = { id: "#work/agents", label: "에이전트 연결" };

export function outsideBriefingScope(q: string) {
  const otherPeriod = /지난|저번|다음주|어제|내일|(?:이번|다음|한|두|매)달|개월|월별|월간|올해|작년|연간|주말|[월화수목금토일]요일|\d{1,2}[월일]/.test(q);
  const specificAgent = /chatgpt|gemini|claude|codex|클로드|제미나이|코덱스|챗지피티|챗gpt/.test(q);
  return otherPeriod || specificAgent;
}

export function questionTopic(input: string): BriefingTopic {
  const q = input.trim().toLowerCase().replace(/\s+/g, "");
  if (outsideBriefingScope(q)) return "help";
  const wantsLife = /life|라이프|루틴|목표|집중|몰입|달성|(?:나를|날|자신을|스스로를)위|나에게|나한테|나를챙|나의시간|나만의시간|내시간|내게쓴/.test(q);
  const wantsWork = /work|워크|\bai|에이전트|작업|토큰|요청|채팅|업무|근무|일(?:한|했|하느라|하는|만|이랑|하고|과|을|은|(?:에)?(?:쓴|썼|얼마|몇시간))|얼마나일/.test(q);
  const today = q.includes("오늘");
  if (!today && (/워라밸|일만했|일만한|일만하|시간(?:의)?균형|일과나|나와일/.test(q) || (wantsLife && wantsWork))) return "overview";
  if (wantsWork && q.includes("토큰")) return today ? "help" : "tokens";
  if (today && wantsLife && wantsWork) return "todayOverview";
  const wantsPeak = /가장|제일|최다|최고|최장|많이.*날|많이.*요일|길.*날|오래.*날|언제/.test(q);
  if (wantsWork) {
    if (today) return "todayWork";
    if (wantsPeak) return /일(?:한|했)|업무|근무/.test(q) ? "workTimePeak" : "workPeak";
    return /요청|누적|토큰|작업별|사용량|합산/.test(q) ? "work" : "workTime";
  }
  if (wantsLife) {
    if (today) return "todayLife";
    if (wantsPeak) return "routinePeak";
    return /목표|달성|남았|남은/.test(q) ? "routine" : "lifeTime";
  }
  if (!today && /한눈에|요약|브리핑|주간현황|이번주(?:의)?(?:기록|시간)|한주(?:의)?시간/.test(q)) return "overview";
  return "help";
}

function lifeStatus(routine: RoutineSummary) {
  if (routine.timerState === "running") return `지금 ‘${routine.name}’에 집중하고 있어요.`;
  if (routine.timerState === "paused") return `‘${routine.name}’ 타이머가 잠시 쉬고 있어요.`;
  return routine.name ? `선택한 루틴은 ‘${routine.name}’이에요.` : "Life에서 첫 루틴을 만들 수 있어요.";
}

export function hasWeekSnapshot(work: WorkSummary, todayKey: string) {
  return work.hasData && (work.state === "online" || (work.synced > 0 && workDateKey(work.synced) >= weekRange(todayKey).start));
}

export function weeklyWorkStatus(work: WorkSummary, todayKey: string): { activeMs: number | null; label: string; note: string } {
  if (work.state === "unpaired") return { activeMs: null, label: "연결 전", note: "Work 기록은 AI를 연결한 컴퓨터에서 확인할 수 있어요." };
  if (!work.hasData) return work.state === "offline"
    ? { activeMs: null, label: "연결 대기", note: "연결기가 오프라인이에요. 연결이 되면 일한 시간을 확인할 수 있어요." }
    : { activeMs: null, label: "확인 중", note: "연결된 AI의 기록을 확인하고 있어요." };
  if (!hasWeekSnapshot(work, todayKey)) return { activeMs: null, label: "동기화 대기", note: "Work가 이번 주에 아직 동기화되지 않았어요. 마지막 동기화는 " + syncFormat.format(work.synced) + "예요." };
  const cached = work.state === "online" ? "" : "마지막 동기화 " + syncFormat.format(work.synced) + " 기준. ";
  if (!work.durationKnown) return { activeMs: null, label: "시간 미확인", note: cached + "AI 요청 " + count.format(work.requests) + "건이 있지만 측정된 소요 시간은 아직 없어요." };
  const coverage = work.measuredRequests < work.requests
    ? "AI 요청 " + count.format(work.requests) + "건 중 시간을 확인한 " + count.format(work.measuredRequests) + "건 기준이에요."
    : "연결된 AI의 작업이 겹친 구간은 한 번만 계산해요.";
  return { activeMs: work.activeMs, label: formatElapsed(work.activeMs), note: cached + coverage };
}

function weeklyReflection({ routine, work, ready, routineError, todayKey }: BriefingData): YuriCard {
  const status = weeklyWorkStatus(work, todayKey);
  if (!ready || routineError) return {
    title: routineError ? "나를 위한 기록을 확인할 수 없어요" : "이번 주 기록을 불러오고 있어요",
    body: status.activeMs === null ? status.note : "AI로 일한 시간 · " + status.label + (work.state === "online" ? "" : ". " + status.note),
  };
  const lifeMs = routine.weekSeconds * 1000;
  const activity = routine.highlight && lifeMs > 0 ? "‘" + routine.highlight.name + "’에 " + duration(routine.highlight.seconds) + " 동안 집중했어요." : "";
  const lifeDays = routine.days.filter(seconds => seconds > 0).length;
  const workDays = work.activeDays.filter(ms => ms > 0).length;
  const running = routine.timerState === "running" ? "지금 진행 중인 루틴은 저장하면 Life에 더해져요."
    : routine.timerState === "paused" ? "잠시 멈춘 루틴은 저장하면 Life에 더해져요." : "";
  if (status.activeMs === null) {
    const lifeDetail = activity || (lifeMs > 0 ? `루틴 ${count.format(routine.weekSessions)}회를 기록하며 나를 위해 ${duration(routine.weekSeconds)} 썼어요.` : "");
    const body = work.state === "unpaired" ? [lifeDetail, running].filter(Boolean).join(" ") || "Life에서 오늘 나를 위해 하고 싶은 루틴을 골라보세요."
      : [activity, running, status.note].filter(Boolean).join(" ");
    return { title: lifeMs > 0 ? "이번 주 " + lifeDays + "일, 나를 위한 시간을 남겼어요" : running ? "저장을 기다리는 루틴이 있어요" : "나를 위한 첫 기록을 기다리고 있어요", body };
  }
  let title: string;
  let body: string;
  if (lifeMs > 0 && status.activeMs > 0) {
    if (lifeMs === status.activeMs) title = "나를 위한 시간과 일한 시간이 같았어요";
    else if (duration(routine.weekSeconds) === status.label) title = "나를 위한 시간도, 일한 시간도 남겼어요";
    else title = lifeMs > status.activeMs ? "이번 주에는 나를 위한 시간이 더 길었어요" : "이번 주에는 일한 시간이 더 길었어요";
    body = activity ? activity + " AI 작업을 기록한 날은 " + workDays + "일이에요." : "루틴을 기록한 날은 " + lifeDays + "일, AI 작업을 기록한 날은 " + workDays + "일이에요.";
  } else if (status.activeMs > 0) {
    title = "이번 주엔 일한 시간만 기록됐어요";
    body = "AI 작업을 기록한 날은 " + workDays + "일이에요. 나를 위한 루틴은 아직 기록이 없어요.";
  } else if (lifeMs > 0) {
    title = "이번 주엔 나를 위한 시간이 쌓였어요";
    body = [activity, work.requests ? "AI 요청은 있지만 집계된 일한 시간은 0초예요." : "이번 주 AI 작업 기록은 아직 없어요."].filter(Boolean).join(" ");
  } else {
    title = running ? "저장을 기다리는 루틴이 있어요" : "이번 주엔 아직 기록된 시간이 없어요";
    body = work.requests ? "AI 요청은 있지만 집계된 일한 시간은 0초예요." : "책을 읽거나 산책한 시간도 Life에 기록할 수 있어요.";
  }
  const incomplete = work.state !== "online" || work.measuredRequests < work.requests;
  return { title, body: [body, running, incomplete ? status.note : ""].filter(Boolean).join(" ") };
}

export type DayBalance = "life" | "work" | "balanced" | "unknown" | "empty";

// With Work unpaired, the character can reflect saved Life time without inferring a Work total.
export function unpairedLifeMood(lifeMs: number | null, workState: WorkSummary["state"]) {
  if (workState !== "unpaired" || lifeMs === null) return null;
  return lifeMs > 0 ? "life" : "empty";
}

export function dayBalance(lifeMs: number | null, workMs: number | null, partialWork: boolean): DayBalance {
  if (lifeMs === null || workMs === null || partialWork) return "unknown";
  if (lifeMs === 0 && workMs === 0) return "empty";
  if (Math.min(lifeMs, workMs) >= (lifeMs + workMs) * 0.4) return "balanced";
  return lifeMs > workMs ? "life" : "work";
}

function cappedGoalProgress(percent: number | null) {
  return percent !== null && Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : null;
}

export function dailyGhostProgress(balance: DayBalance, lifeProgress: number | null, workProgress: number | null): number | null {
  if (balance === "empty") return 0;
  if (balance === "unknown") return null;
  const life = cappedGoalProgress(lifeProgress);
  const work = cappedGoalProgress(workProgress);
  if (balance === "life") return life;
  if (balance === "work") return work;
  return life === null || work === null ? null : (life + work) / 2;
}

export function weeklyDockBalance(lifeMs: number | null, work: WorkSummary, todayKey: string): DayBalance {
  if (!work.hasData || work.state === "unpaired" || !work.durationKnown || workDateKey(work.synced) !== todayKey) return "unknown";
  return dayBalance(lifeMs, work.activeMs, work.measuredRequests < work.requests);
}

export function workDayGap(work: WorkSummary, dayKey: string, index: number) {
  if (work.state !== "online" && work.synced > 0 && dayKey > workDateKey(work.synced)) return "동기화 대기";
  return work.daysWithUnknownDuration[index] ? "시간 미확인" : null;
}

function balanceBriefing({ ready, routineError, routine, work, todayKey }: BriefingData): YuriCard {
  const status = weeklyWorkStatus(work, todayKey);
  const lifeReady = ready && !routineError;
  const balance = weeklyDockBalance(lifeReady ? routine.weekSeconds * 1000 : null, work, todayKey);
  const lifeDetail = lifeReady ? `이번 주 나를 위해 ${duration(routine.weekSeconds)} 썼어요.`
    : routineError ? "Life 기록을 읽을 수 없어요." : "Life 기록을 불러오는 중이에요.";
  const workDetail = status.activeMs === null ? "" : `연결된 AI로 일한 시간은 ${status.label} 정도예요.`;
  const note = work.state !== "online" || work.measuredRequests < work.requests || status.activeMs === null ? status.note : "";
  const detail = [lifeDetail, workDetail, note].filter(Boolean).join(" ");
  switch (balance) {
    case "work":
      return { title: "이번 주 기록은 일에 더 기울었어요", body: detail + " 다음 일을 시작하기 전에 나를 위한 루틴에 5분만 써볼까요?", actions: [life] };
    case "life":
      return { title: "이번 주는 나를 위한 시간이 더 길어요", body: detail + " 가장 마음에 들었던 루틴을 다시 골라볼까요?", actions: [history] };
    case "balanced":
      return { title: "나와 일, 양쪽에 고르게 시간을 썼어요", body: detail + " 이번 주에 좋았던 루틴을 한 번 더 이어가도 좋아요.", actions: [history] };
    case "empty":
      return { title: "이번 주 기록은 이제 시작이에요", body: "아직 저장한 루틴 시간과 측정된 AI 작업 시간이 없어요. 오늘 나를 위해 하고 싶은 일 하나부터 골라볼까요?", actions: [life] };
    default:
      return { title: "지금 확인할 수 있는 이번 주 기록이에요", body: detail, actions: work.state === "unpaired" || work.state === "offline" ? [connect] : undefined };
  }
}

function peakCard(values: number[], todayKey: string, work?: WorkSummary, activeWork = false): YuriCard & { body: string } {
  const monday = new Date(weekRange(todayKey).start + "T12:00:00");
  const isWork = Boolean(work);
  const dates = weekdays.map((_, i) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + i);
    return workDateKey(date.getTime());
  });
  const days = weekdays.map((label, i) => {
    const gap = dates[i] > todayKey ? "집계 전" : work && workDayGap(work, dates[i], i);
    return { label, value: gap ? 0 : values[i], detail: gap || formatElapsed(values[i]), active: false };
  });
  const winners = peakDayIndices(days.map(day => day.value));
  for (const i of winners) days[i].active = true;
  const first = winners[0];
  if (first === undefined) {
    return { title: isWork ? "아직 비교할 AI 작업 시간이 없어요" : "아직 비교할 루틴 기록이 없어요",
      body: isWork ? "소요 시간이 기록된 작업이 생기면 가장 많이 쓴 요일을 보여 드릴게요." : "루틴 시간을 기록하면 가장 오래 집중한 요일을 보여 드릴게요.",
      actions: [isWork ? workList : life] };
  }
  const actions = isWork ? winners.map(index => ({
    id: "#work/tasks/" + dates[index], label: weekdays[index] + "요일 작업 보기",
  })) : [history];
  const names = winners.map(day => weekdays[day] + "요일").join(" · ");
  const subject = isWork ? activeWork ? "AI로 일한" : "AI 요청별 누적" : "나를 위해 쓴";
  return { title: subject + " 시간이 가장 긴 날", body: `${names} · ${formatElapsed(values[first])}`, days, actions };
}

export function homeBriefing(topic: BriefingTopic, data: BriefingData): YuriCard {
  const { routine, work, ready, routineError, todayKey } = data;
  const lifeUnavailable = routineError ? "루틴 저장 상태를 확인해 주세요." : "루틴 기록을 불러오고 있어요.";
  if (topic === "help") return {
    title: "이번 주 기록에서 무엇을 살펴볼까요?",
    body: "‘나를 위해 쓴 시간은?’, ‘일한 시간은?’, ‘이번 주에 일만 했나?’처럼 물어보세요.",
  };
  if (topic === "overview") return weeklyReflection(data);
  if (topic === "balance") return balanceBriefing(data);
  if (topic === "todayOverview") {
    const lifeDetail = ready && !routineError ? `오늘 나를 위해 ${duration(routine.todaySeconds)} 썼어요.` : lifeUnavailable;
    const workCard = homeBriefing("todayWork", data);
    const day = (new Date(todayKey + "T12:00:00").getDay() + 6) % 7;
    const dayKnown = hasWeekSnapshot(work, todayKey) && work.state !== "unpaired" && !workDayGap(work, todayKey, day);
    const workDetail = dayKnown ? `연결된 AI의 오늘 작업 시간은 ${formatElapsed(work.activeDays[day])} 정도예요.` : "";
    return { title: "오늘의 나와 일", body: [lifeDetail, workDetail, workCard.body].filter(Boolean).join(" "),
      actions: [life, ...(workCard.actions ?? [])] };
  }
  if (topic === "lifeTime" || topic === "todayLife" || topic === "routine" || topic === "routinePeak") {
    if (!ready || routineError) return { title: lifeUnavailable, actions: routineError ? [life] : undefined };
    if (topic === "routinePeak") return peakCard(routine.days.map(seconds => seconds * 1000), todayKey);
    if (topic === "lifeTime") return { title: routine.weekSeconds > 0 ? `이번 주엔 나를 위해 ${duration(routine.weekSeconds)} 썼어요.` : "이번 주 나를 위한 시간은 아직 기록 전이에요.",
      body: routine.weekSessions ? "Life에 저장한 루틴 " + count.format(routine.weekSessions) + "회의 합계예요." : lifeStatus(routine),
      actions: [routine.weekSessions ? history : life] };
    if (topic === "todayLife") return { title: routine.todaySeconds > 0 ? `오늘은 나를 위해 ${duration(routine.todaySeconds)} 썼어요.` : "오늘 저장한 루틴 시간은 아직 없어요.",
      body: lifeStatus(routine), actions: [life] };
    const left = Math.max(0, routine.weekGoalMinutes * 60 - routine.weekSeconds);
    const title = routine.weekGoalMinutes === 0 ? "이번 주 루틴 기록" : left === 0 ? "이번 주 루틴 목표를 채웠어요" : `이번 주 목표까지 ${duration(left)} 남았어요`;
    return { title, body: `이번 주 ${count.format(routine.weekSessions)}회 · 집중 ${duration(routine.weekSeconds)}`, actions: [life, history] };
  }
  const status = weeklyWorkStatus(work, todayKey);
  if (!hasWeekSnapshot(work, todayKey)) {
    return { title: "AI로 일한 시간 · " + status.label, body: status.note, actions: work.state === "loading" ? [] : [connect] };
  }
  if (status.activeMs === null && topic !== "tokens" && topic !== "work" && topic !== "todayWork") {
    return { title: "AI로 일한 시간 · " + status.label, body: status.note, actions: [workList] };
  }
  if (topic === "workTime") {
    let title = "이번 주 기록에는 AI 작업이 아직 없어요.";
    if (work.measuredRequests < work.requests) title = `이번 주 확인된 AI 작업만 ${status.label} 걸렸어요.`;
    else if (work.requests) title = `이번 주 기록을 보면 AI로 ${status.label} 일했어요.`;
    return { title, body: status.note, actions: [workList] };
  }
  const lastSync = (work.state === "offline" || work.state === "loading") && work.synced > 0 ? `${syncFormat.format(work.synced)} 저장 기록 기준. ` : "";
  if (topic === "workPeak" || topic === "workTimePeak") {
    const active = topic === "workTimePeak";
    const card = peakCard(active ? work.activeDays : work.days, todayKey, work, active);
    const coverage = work.measuredRequests < work.requests ? " 시간을 확인한 요청 기준이에요." : "";
    return { ...card, body: lastSync + card.body + coverage };
  }
  if (topic === "todayWork") {
    const day = (new Date(todayKey + "T12:00:00").getDay() + 6) % 7;
    const gap = workDayGap(work, todayKey, day);
    if (gap === "동기화 대기") return { title: "오늘 AI로 일한 시간 · 동기화 대기",
      body: lastSync + "오늘 기록은 다음 동기화에서 확인할 수 있어요.", actions: [connect] };
    if (gap) return { title: "오늘 AI로 일한 시간 · 시간 미확인",
      body: lastSync + "오늘 요청한 작업의 소요 시간이 아직 확인되지 않았어요.",
      actions: [{ id: "#work/tasks/" + todayKey, label: "오늘 작업 보기" }] };
    return { title: work.activeDays[day] > 0 ? `오늘 기록된 AI 작업은 ${formatElapsed(work.activeDays[day])} 걸렸어요.` : "오늘 기록된 AI 작업 시간은 0초예요.", body: status.note,
      actions: [{ id: "#work/tasks/" + todayKey, label: "오늘 작업 보기" }] };
  }
  if (topic === "tokens") return { title: work.tokens === null ? "이번 주에 보고된 토큰 값이 없어요" : `이번 주 보고된 토큰은 ${count.format(work.tokens)}개예요`,
    body: lastSync + "각 도구가 종료된 요청에 보고한 토큰을 합산해요.", actions: [workList] };
  return { title: "AI 요청별 누적 시간 · " + (work.durationKnown ? formatElapsed(work.totalMs) : "시간 미확인"), body: `${lastSync}요청 ${count.format(work.requests)}건 · 보고된 토큰 ${work.tokens === null ? "미확인" : count.format(work.tokens) + "개"}`, actions: [workList] };
}
