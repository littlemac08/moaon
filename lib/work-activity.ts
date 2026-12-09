export const agentNames = {
  "chatgpt-desktop": "ChatGPT 데스크톱", chatgpt: "ChatGPT 웹", gemini: "Gemini CLI", claude: "Claude Code", codex: "Codex",
} as const;
export type Provider = keyof typeof agentNames;
export type WorkPhase = "start" | "complete" | "failed" | "cancelled";
export type WorkEvent = {
  provider: Provider; runId: string; phase: WorkPhase; at: number;
  title?: string; model?: string; tokens?: number; durationKnown?: boolean;
  conversationId?: string; conversationTitle?: string;
};
export type WorkRun = {
  key: string; provider: Provider; start?: WorkEvent; end?: WorkEvent;
};
export type Period = "today" | "week" | "all";
export type WorkDay = { start: number; end: number };

export function workDateKey(at: number) {
  const date = new Date(at);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function workDayBounds(key?: string): WorkDay | undefined {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
  const start = new Date(key + "T00:00:00");
  if (workDateKey(start.getTime()) !== key) return;
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

export function parseWorkTaskRoute(hash: string): { taskDay?: string; chatKey: string } | null {
  if (hash === "#work/tasks") return { chatKey: "" };
  const dated = /^#work\/tasks\/([^/]+)(?:\/chat\/(.+))?$/.exec(hash);
  if (dated && !workDayBounds(dated[1])) return { chatKey: "" };
  if (!dated && !hash.startsWith("#work/chat/")) return null;
  const encoded = dated ? dated[2] : hash.slice("#work/chat/".length);
  let chatKey = "";
  try { chatKey = decodeURIComponent(encoded || ""); } catch { /* Keep the task list available. */ }
  return { taskDay: dated?.[1], chatKey };
}

export function peakDayIndices(totals: readonly number[]) {
  const peak = Math.max(0, ...totals);
  return peak > 0 ? totals.flatMap((total, i) => total === peak ? [i] : []) : [];
}

export type WorkConversation = {
  key: string; title: string; provider: Provider; identified: boolean;
  requests: WorkRun[]; latestAt: number; total: number; tokens: number | null; models: string[];
};

function validConversationField(value: unknown, limit: number) {
  return value === undefined || typeof value === "string" && value.trim().length > 0
    && value.length <= limit && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function isWorkEvent(value: unknown): value is WorkEvent {
  if (!value || typeof value !== "object") return false;
  const e = value as WorkEvent;
  return Object.hasOwn(agentNames, e.provider) && typeof e.runId === "string" && !!e.runId
    && ["start", "complete", "failed", "cancelled"].includes(e.phase)
    && Number.isSafeInteger(e.at) && e.at >= 0 && e.at <= 8.64e15
    && (e.durationKnown === undefined || (e.phase !== "start" && typeof e.durationKnown === "boolean"))
    && (e.title === undefined || typeof e.title === "string")
    && (e.model === undefined || typeof e.model === "string")
    && validConversationField(e.conversationId, 256) && validConversationField(e.conversationTitle, 160)
    && (e.tokens === undefined || Number.isSafeInteger(e.tokens) && e.tokens >= 0);
}

export function groupWork(events: WorkEvent[]): WorkRun[] {
  const runs = new Map<string, WorkRun>();
  for (const event of events) {
    const key = event.provider + "/" + event.runId;
    const run = runs.get(key) ?? { key, provider: event.provider } as WorkRun;
    const part = event.phase === "start" ? "start" : "end";
    if (!run[part] || event.at < run[part].at) run[part] = event;
    runs.set(key, run);
  }
  return [...runs.values()].sort((a, b) => (b.end ?? b.start).at - (a.end ?? a.start).at);
}

function measuredInterval({ start, end }: WorkRun, now: number): [number, number] | undefined {
  if (start && end && end.durationKnown !== false && start.at <= end.at && end.at <= now) {
    return [start.at, end.at];
  }
}

// A completed interval can contribute time to several days. Its tokens belong
// only to the day of completion, including a completion at exactly midnight.
export function workOnDay(run: WorkRun, day: WorkDay, now: number) {
  const inDay = (event?: WorkEvent) => !!event && event.at >= day.start && event.at < day.end && event.at <= now;
  const span = measuredInterval(run, now);
  const elapsed = span ? Math.max(0, Math.min(span[1], day.end) - Math.max(span[0], day.start)) : null;
  const ended = inDay(run.end);
  return {
    visible: inDay(run.start) || ended || (elapsed ?? 0) > 0,
    elapsed,
    tokens: ended ? run.end?.tokens ?? null : null,
  };
}

function activeTime(intervals: [number, number][]) {
  let active = 0, cursor = -Infinity;
  for (const [left, right] of intervals.sort((a, b) => a[0] - b[0])) {
    active += Math.max(0, right - Math.max(left, cursor));
    cursor = Math.max(cursor, right);
  }
  return active;
}

export function weeklyWorkReport(runs: WorkRun[], provider: string, now: number, weekOffset = 0) {
  const today = new Date(now);
  const monday = today.getDate() - (today.getDay() + 6) % 7 + 7 * weekOffset;
  const midnight = (day: number) => new Date(today.getFullYear(), today.getMonth(), day).getTime();
  const buckets = Array.from({ length: 7 }, (_, i) => ({
    start: midnight(monday + i), end: midnight(monday + i + 1), total: 0,
    requests: 0, measuredRequests: 0, intervals: [] as [number, number][],
  }));

  const week = { start: buckets[0].start, end: buckets[6].end };
  let requests = 0, measuredRequests = 0, tokens: number | null = null;
  for (const run of runs) {
    if (provider !== "all" && run.provider !== provider) continue;
    const usage = workOnDay(run, week, now);
    if (!usage.visible) continue;
    requests++;
    if (usage.elapsed !== null) measuredRequests++;
    if (usage.tokens !== null) tokens = (tokens ?? 0) + usage.tokens;
    for (const day of buckets) {
      const daily = workOnDay(run, day, now);
      if (!daily.visible) continue;
      day.requests++;
      if (daily.elapsed === null) continue;
      day.measuredRequests++;
      day.total += daily.elapsed;
      if (daily.elapsed > 0) {
        day.intervals.push([Math.max(run.start!.at, day.start), Math.min(run.end!.at, day.end)]);
      }
    }
  }
  const days = buckets.map(({ start, end, total, requests, measuredRequests, intervals }) => ({
    start, end, total, active: activeTime(intervals), durationKnown: requests === 0 || measuredRequests > 0,
    durationPartial: measuredRequests > 0 && measuredRequests < requests,
  }));
  return {
    days, total: days.reduce((sum, day) => sum + day.total, 0), active: days.reduce((sum, day) => sum + day.active, 0),
    requests, measuredRequests, durationKnown: requests === 0 || measuredRequests > 0, tokens,
  };
}

export function weeklyWorkUsage(runs: WorkRun[], provider: string, now: number, weekOffset = 0) {
  return weeklyWorkReport(runs, provider, now, weekOffset).days;
}

export function workSummary(runs: WorkRun[], period: Period, provider: string, now: number) {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  if (period === "week") day.setDate(day.getDate() - 6);
  const from = period === "all" ? 0 : day.getTime();
  const observed = runs.map(run => run.end && run.end.at > now ? { ...run, end: undefined } : run);
  const visible = observed.filter(run => {
    if (provider !== "all" && provider !== run.provider) return false;
    if (!run.start && !run.end) return false;
    const last = (run.end ?? run.start).at;
    return last >= from && (run.start ?? run.end).at <= now;
  });
  const intervals: [number, number][] = [];
  let total = 0, tokens: number | null = null;
  for (const run of visible) {
    if (run.end?.tokens != null) tokens = (tokens ?? 0) + run.end.tokens;
    const interval = measuredInterval(run, now);
    if (!interval) continue;
    const left = Math.max(from, interval[0]);
    intervals.push([left, interval[1]]);
    total += interval[1] - left;
  }
  return { visible, total, active: activeTime(intervals), tokens };
}

const chatDate = new Intl.DateTimeFormat("ko-KR", {
  month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});

export function workRunModels(run: WorkRun): string[] {
  const names = [run.start?.model?.trim(), run.end?.model?.trim()];
  return [...new Set(names.filter((model): model is string => Boolean(model)))];
}

function conversationLabel(runs: WorkRun[], conversationId: string, now: number) {
  let namedAt = -1, name = "";
  let firstTitleAt = Infinity, firstTitle = "", firstAt = Infinity;
  for (const run of runs) {
    for (const event of [run.start, run.end]) {
      if (!event || event.at > now) continue;
      firstAt = Math.min(firstAt, event.at);
      if (event.conversationId === conversationId && event.conversationTitle && event.at >= namedAt) {
        name = event.conversationTitle;
        namedAt = event.at;
      }
      if (event.title && !/^(?:데스크톱 작업 · \d{2}:\d{2}|ChatGPT 웹 작업)$/.test(event.title) && event.at < firstTitleAt) {
        firstTitleAt = event.at;
        firstTitle = event.title;
      }
    }
  }
  return name || firstTitle || chatDate.format(firstAt) + " 채팅";
}

export function groupConversations(runs: WorkRun[], period: Period | WorkDay, provider: string, now: number): WorkConversation[] {
  const chats = new Map<string, { id?: string; runs: WorkRun[] }>();
  for (const run of runs) {
    if (provider !== "all" && run.provider !== provider) continue;
    const id = run.start?.conversationId || run.end?.conversationId;
    // Keep unrelated older requests accessible without claiming they came from one chat.
    const key = id ? run.provider + "/chat/" + id : run.provider + "/unassigned";
    const chat = chats.get(key);
    if (chat) chat.runs.push(run);
    else chats.set(key, { id, runs: [run] });
  }
  const conversations: WorkConversation[] = [];
  for (const [key, chat] of chats) {
    const { visible, total, tokens } = typeof period === "string" ? workSummary(chat.runs, period, provider, now)
      : summarizeDay(chat.runs, period, now);
    if (!visible.length) continue;
    const requests = visible.sort((a, b) => (b.end ?? b.start).at - (a.end ?? a.start).at || a.key.localeCompare(b.key));
    conversations.push({
      key, provider: requests[0].provider, identified: Boolean(chat.id),
      title: chat.id ? conversationLabel(chat.runs, chat.id, now) : "채팅을 확인할 수 없는 요청",
      models: [...new Set(requests.flatMap(workRunModels))],
      requests, latestAt: (requests[0].end ?? requests[0].start).at, total, tokens,
    });
  }
  return conversations.sort((a, b) => b.latestAt - a.latestAt || a.key.localeCompare(b.key));
}

function summarizeDay(runs: WorkRun[], day: WorkDay, now: number) {
  const visible: WorkRun[] = [];
  let total = 0, tokens: number | null = null;
  for (const run of runs) {
    const observed = run.end && run.end.at > now ? { ...run, end: undefined } : run;
    const usage = workOnDay(observed, day, now);
    if (!usage.visible) continue;
    visible.push(observed);
    total += usage.elapsed ?? 0;
    if (usage.tokens !== null) tokens = (tokens ?? 0) + usage.tokens;
  }
  return { visible, total, tokens };
}

export const humanWorkdayMs = 8 * 60 * 60 * 1000;
// GDPval reported >11× output speed for GPT-5.2 Thinking. Use 11 as a reference scenario.
export const defaultWorkdayFactor = 11;

export function workdayEstimate(aiMs: number, factor = defaultWorkdayFactor) {
  const humanMs = aiMs * factor;
  const percent = humanMs / humanWorkdayMs * 100;
  return { humanMs, percent, fill: Math.min(100, Math.max(0, percent)) };
}

export function formatElapsed(ms: number) {
  if (ms > 0 && ms < 1000) return "1초 미만";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return sec + "초";
  const min = Math.floor(sec / 60);
  return min < 60 ? min + "분" + (sec % 60 ? " " + (sec % 60) + "초" : "")
    : Math.floor(min / 60) + "시간" + (min % 60 ? " " + (min % 60) + "분" : "");
}
