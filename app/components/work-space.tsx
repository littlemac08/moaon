"use client";

import { createPortal } from "react-dom";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowUpRight, ChevronRight, CircleHelp, Clock3, Cpu,
  Download, FileKey2, Layers3, Link2, MessageSquare, Monitor, Plug, RefreshCw, Sparkles, Terminal, Unplug,
} from "lucide-react";
import { backWithinApp, followAppLink, navigateAppRoute, previousAppRoute } from "../../lib/app-navigation";
import { agentNames, formatElapsed, groupConversations, weeklyWorkReport, workDayBounds, workOnDay, workRunModels, type Period, type Provider, type WorkDay, type WorkRun } from "../../lib/work-activity";
import type { WorkConnection } from "./use-work-connection";
import { WorkOverview } from "./work-overview";
import { WorkAgentPicker } from "./work-agent-picker";
import { YuriWater } from "./yuri-water";
import s from "./work-space.module.css";

export type WorkPanel = "activity" | "tasks" | "agents";
const providers = Object.keys(agentNames) as Provider[];
const marks = { "chatgpt-desktop": Monitor, chatgpt: MessageSquare, gemini: Sparkles, claude: Terminal, codex: Cpu };
const descriptions = {
  "chatgpt-desktop": "Mac 앱의 Work·Codex 작업",
  chatgpt: "Chrome에서 응답 생성 구간 감지",
  gemini: "터미널의 요청 시작과 종료",
  claude: "코딩 작업의 시작과 종료",
  codex: "로컬 Codex 작업의 시작과 종료",
};
const shortTime = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
const shortDate = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric" });
const dateFilterLabel = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "short", day: "numeric", weekday: "short" });
function ProviderMark({ provider }: { provider: Provider }) {
  const Icon = marks[provider];
  return <span className={s.mark} data-agent={provider} aria-hidden="true"><Icon size={18} strokeWidth={1.7} /></span>;
}

function ModelLine({ models }: { models: string[] }) {
  return <span className={s.modelLine}>{models.length ? "요청 모델 " + models.join(" · ") : "모델 미확인"}</span>;
}

function WorkRow({ run, observedAt, day, now }: { run: WorkRun; observedAt: number; day?: WorkDay; now: number }) {
  const { start, end } = run;
  const stamp = (start ?? end).at;
  const labels = { complete: "완료", failed: "실패", cancelled: "중단", start: "종료 미수신" };
  const waiting = !end && start && observedAt >= start.at && observedAt - start.at < 24 * 3600000;
  const usage = day && workOnDay(run, day, now);
  const status = end?.durationKnown === false ? "종료 시각 미확인" : waiting && !day ? "시작 후 경과" : labels[end?.phase ?? "start"];
  const elapsed = usage ? usage.elapsed : start && end && end.durationKnown !== false && end.at >= start.at ? end.at - start.at : waiting ? observedAt - start.at : null;
  const tokens = usage ? usage.tokens : end?.tokens;
  const differentDate = start && end && new Date(start.at).toDateString() !== new Date(end.at).toDateString();
  return <li className={s.entry}>
    <ProviderMark provider={run.provider} />
    <div className={s.entryText}>
      <strong>{start?.title || end?.title || agentNames[run.provider] + " 작업"}</strong>
      <span>{agentNames[run.provider]} · {shortDate.format(stamp)} {start ? shortTime.format(start.at) : "시작 미수신"}{end && end.durationKnown !== false && " – " + (differentDate ? shortDate.format(end.at) + " " : "") + shortTime.format(end.at)}
        {end && (!day || end.at >= day.start && end.at < day.end) && (tokens == null ? " · 토큰 미확인" : " · " + tokens.toLocaleString("ko-KR") + " 토큰")}</span>
      <ModelLine models={workRunModels(run)} />
    </div>
    <div className={s.entryEnd}><strong>{elapsed === null ? "—" : formatElapsed(elapsed)}</strong><span data-phase={end?.phase ?? "start"}>{status}</span></div>
  </li>;
}

export const WorkSpace = memo(function WorkSpace({ panel, chatKey, taskDay, dock, connection, onAgentSelected }: {
  panel: WorkPanel; chatKey: string; taskDay?: string; dock: HTMLDivElement | null; connection: WorkConnection;
  onAgentSelected: () => void;
}) {
  const { state, activity, runs, currentWeek, now, synced, notice, paired, pairing, pairError, pair, pairFile, refresh, disconnect } = connection;
  const { events } = activity;
  const [draftKey, setDraftKey] = useState("");
  const [origin, setOrigin] = useState("");
  const pairFileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const [period, setPeriod] = useState<Period>("all");
  const [agent, setAgent] = useState<Provider | "all">("all");
  const [weekOffset, setWeekOffset] = useState(0);
  const [limit, setLimit] = useState(25);
  const [requestLimit, setRequestLimit] = useState(25);
  const day = useMemo(() => workDayBounds(taskDay), [taskDay]);
  const taskListHash = day ? "#work/tasks/" + taskDay : "#work/tasks";
  const taskChatHash = day ? taskListHash + "/chat/" : "#work/chat/";
  const previousChat = useRef("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setRequestLimit(25);
    if (panel === "tasks") {
      if (chatKey) {
        headingRef.current?.focus({ preventScroll: true });
      } else if (previousChat.current) {
        (document.getElementById("work-chat-" + previousChat.current) ?? headingRef.current)?.focus();
      } else {
        headingRef.current?.focus({ preventScroll: true });
      }
    }
    previousChat.current = chatKey;
  }, [panel, chatKey, taskDay]);
  useEffect(() => { setLimit(25); }, [taskDay]);
  const [guide, setGuide] = useState<Provider>("chatgpt-desktop");
  useEffect(() => { setDraftKey(""); setAgent("all"); }, [paired]);
  const available = useMemo(() => {
    const seen = new Set([...activity.registeredProviders, ...events.map(event => event.provider)]);
    return providers.filter(provider => seen.has(provider));
  }, [activity.registeredProviders, events]);
  const filter = agent !== "all" && available.includes(agent) ? agent : "all";
  const overallWeek = useMemo(() => weekOffset === 0 ? currentWeek : weeklyWorkReport(runs, "all", now, weekOffset), [currentWeek, runs, now, weekOffset]);
  const week = useMemo(() => filter === "all" ? overallWeek : weeklyWorkReport(runs, filter, now, weekOffset),
    [filter, overallWeek, runs, now, weekOffset]);
  const weekShare = overallWeek.total ? 100 * week.total / overallWeek.total : 0;
  const scope = chatKey ? "all" : filter;
  const chats = useMemo(() => panel === "tasks" ? groupConversations(runs, day ?? period, scope, now) : [], [panel, runs, day, period, scope, now]);
  const selected = chatKey ? chats.find(chat => chat.key === chatKey) : undefined;
  const chat = useMemo(() => selected ?? (chatKey
    ? groupConversations(runs, "all", "all", now).find(item => item.key === chatKey) : undefined),
    [selected, chatKey, runs, now]);
  const inChat = panel === "tasks" && !!chatKey;
  const chatCount = chats.filter(item => item.identified).length;
  const connectionLabel = { unpaired: "연결 전", loading: "연결 확인 중", online: "연결됨", offline: "오프라인" }[state];
  const hasData = synced > 0;
  const statusText = paired && synced ? "마지막 동기화 " + shortDate.format(synced) + " " + shortTime.format(synced) : "이 컴퓨터의 로컬 연결기";
  const syncNote = connection.cloud && !paired && hasData ? "계정에 저장된 기록 · 마지막 동기화 " + shortDate.format(synced) + " " + shortTime.format(synced)
    : state === "offline" ? hasData ? "오프라인 · " + statusText : "연결기를 확인해 주세요"
    : state === "loading" && !hasData ? "기록을 불러오는 중" : state === "unpaired" ? "에이전트를 연결해 주세요" : undefined;
  const lastAgentRun = useMemo(() => {
    const latest = new Map<Provider, number>();
    for (const run of runs) {
      if (!latest.has(run.provider)) latest.set(run.provider, (run.end ?? run.start).at);
    }
    return latest;
  }, [runs]);
  const periodControl = day ? <div className={s.dateFilter}>
    <time dateTime={taskDay}>{dateFilterLabel.format(day.start)}</time>
    <a href={inChat ? "#work/chat/" + encodeURIComponent(chatKey) : "#work/tasks"} onClick={followAppLink}>날짜 해제</a>
  </div> : <div className={s.period} role="group" aria-label="집계 기간">{([["today","오늘"],["week","최근 7일"],["all","전체"]] as const).map(([id,label]) =>
    <button key={id} aria-pressed={period === id} onClick={() => { setPeriod(id); setLimit(25); setRequestLimit(25); }}>{label}</button>)}</div>;
  return <div className={s.workspace}>
    {connection.cloudError && <div className={s.card} role="alert"><p>{connection.cloudError}</p>
      <button className={s.secondary} type="button" onClick={refresh}>다시 시도</button></div>}
    {dock && panel !== "agents" && createPortal(<WorkAgentPicker providers={available} value={filter} progress={weekShare}
      onChange={value => {
        setAgent(value);
        setLimit(25);
        onAgentSelected();
        if (inChat) navigateAppRoute(taskListHash);
      }} />, dock)}
    {inChat && <a className={s.backLink} href={taskListHash} onClick={event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (previousAppRoute() === taskListHash) {
        event.preventDefault();
        backWithinApp();
      } else followAppLink(event);
    }}><ArrowLeft size={16} aria-hidden="true" />채팅 목록</a>}
    {panel !== "activity" && <div className={s.banner}>
      <div><span>{inChat && chat ? agentNames[chat.provider] : panel === "tasks" ? filter === "all" ? "전체 에이전트" : agentNames[filter] : "Work"}</span>
        <h1 ref={headingRef} tabIndex={-1}>{inChat ? chat?.title ?? "채팅 기록" : panel === "tasks" ? "작업리스트" : "에이전트 연결"}</h1>
        <p>{inChat ? chat ? `요청 ${selected?.requests.length ?? 0}건 · ${day ? "이날" : "누적"} ${formatElapsed(selected?.total ?? 0)}` : connection.cloud ? "계정에 저장된 채팅 기록" : "이 기기의 채팅 기록"
          : panel === "tasks" ? "채팅별 요청과 소요 시간" : "이 컴퓨터에서 쓰는 AI를 연결해요."}</p>
        {inChat && selected?.tokens != null && <p>보고된 토큰 {selected.tokens.toLocaleString("ko-KR")}개</p>}
        {inChat && selected && <ModelLine models={selected.models} />}</div>
      <YuriWater appIcon progress={30} className={s.yuri} />
    </div>}
    {inChat ? <section className={s.card} aria-labelledby="work-requests-title">
      <div className={s.sectionTop}><h2 id="work-requests-title">요청 내역</h2>{periodControl}</div>
      {selected ? <>
        <ul className={s.entries}>{selected.requests.slice(0, requestLimit).map(run =>
          <WorkRow key={run.key} run={run} day={day} now={now} observedAt={state === "online" ? synced : 0} />)}</ul>
        {selected.requests.length > requestLimit && <button className={s.more} onClick={() => setRequestLimit(n => n + 25)}>요청 더 보기</button>}
      </> : <div className={s.empty}><MessageSquare size={27} strokeWidth={1.4} aria-hidden="true" />
        <strong>{chat ? "이 기간에 기록된 요청이 없어요." : connection.recordState === "loading" ? "채팅을 불러오는 중이에요." : "채팅 기록을 찾을 수 없어요."}</strong>
      </div>}
    </section> : panel === "activity" ? <WorkOverview report={week} syncNote={syncNote} state={connection.recordState} provider={filter} now={now} lastSyncedAt={synced}
      weekOffset={weekOffset} onWeekChange={setWeekOffset} /> : panel === "tasks" ? (
      <section className={s.card} aria-labelledby="work-list-title">
        <div className={s.sectionTop}><h2 id="work-list-title">채팅 목록{chatCount > 0 && <small>{chatCount.toLocaleString()}개</small>}</h2>{periodControl}</div>
        {chats.length ? <>
          <ul className={s.chats}>{chats.slice(0, limit).map(item => <li key={item.key}>
            <a id={"work-chat-" + item.key} className={s.chatLink} href={taskChatHash + encodeURIComponent(item.key)} onClick={followAppLink}>
              <ProviderMark provider={item.provider} />
              <span className={s.entryText}><strong>{item.title}</strong>
                <span>{agentNames[item.provider]} · 요청 {item.requests.length}건{!day && <> · {shortDate.format(item.latestAt)} {shortTime.format(item.latestAt)}</>}</span>
                <ModelLine models={item.models} />
                {item.tokens != null && <span>보고된 토큰 {item.tokens.toLocaleString("ko-KR")}개</span>}</span>
              <span className={s.chatDuration}><small>{day ? "이날" : "누적"}</small>{formatElapsed(item.total)}</span><ChevronRight size={17} aria-hidden="true" />
            </a></li>)}</ul>
          {chats.length > limit && <button className={s.more} onClick={() => setLimit(n => n + 25)}>채팅 더 보기</button>}
          <p className={s.note}><Clock3 size={14} />시간 합계에는 시작과 종료가 확인된 구간을 반영해요.</p>
        </> : <div className={s.empty}><Layers3 size={27} strokeWidth={1.4} /><strong>{hasData ? "이 조건에 해당하는 작업이 없어요." : "아직 수신한 작업이 없어요."}</strong>
            <p>{hasData ? "다른 기간이나 에이전트를 선택해 보세요." : "에이전트를 연결하면 다음 요청부터 여기에 쌓여요."}</p></div>}
      </section>
    ) : <>
      <section className={s.card} aria-labelledby="work-link-title">
        <div className={s.sectionTop}><h2 id="work-link-title"><Link2 size={19} />로컬 연결기</h2><span className={s.signal} data-state={state}>{connectionLabel}</span></div>
        {paired ? <div className={s.paired}><p>{notice || statusText}</p><div>
          <button className={s.secondary} onClick={refresh}><RefreshCw size={15} />다시 확인</button>
          <button className={s.secondary} onClick={disconnect}><Unplug size={15} />이 브라우저 연결 해제</button></div></div>
          : <>
            <p className={s.bodyText}>AI 도구와 같은 컴퓨터에서 모아온을 열고 연결기를 실행하세요. {connection.cloud ? "연결하면 연결기의 기존 작업과 새 작업이 이 계정에 저장돼요. 수집하도록 선택한 제목·모델·토큰도 포함돼요." : "작업 기록은 이 컴퓨터에 저장돼요."}</p>
            <a className={s.secondary} href="/work/moaon-work.mjs" download><Download size={15} />연결기 다운로드</a>
            <p className={s.step}>Node.js 20 이상에서 다운로드한 폴더를 열고 실행하세요.</p>
            <code className={s.command}>node moaon-work.mjs --origin {origin}</code>
            <form onSubmit={event => { event.preventDefault(); void pair(draftKey.trim()); }} className={s.form}><label htmlFor="work-pair-key">터미널에 표시된 연결 키</label>
              <div><input id="work-pair-key" type="password" autoComplete="off" value={draftKey} onChange={e => setDraftKey(e.target.value)} placeholder="연결 키 붙여넣기" required/>
              <button className={s.primary} disabled={!draftKey.trim() || pairing}>{pairing ? "확인 중…" : "연결"}</button></div>
              <input ref={pairFileInput} type="file" accept=".json,application/json" aria-label="모아온 연결 파일" hidden
                onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void pairFile(file); }} />
              <button type="button" className={s.filePicker} disabled={pairing} onClick={() => pairFileInput.current?.click()}>
                <FileKey2 size={15} />연결 파일 선택
              </button>
              {pairError && <p role="alert" className={s.error}>{pairError}</p>}</form>
          </>}
      </section>
      <section className={s.card} aria-labelledby="work-agents-title"><div className={s.sectionTop}><h2 id="work-agents-title"><Plug size={19} />에이전트 설정</h2></div>
        <div className={s.agentGrid} role="group" aria-label="설정할 에이전트">{providers.map(provider =>
          <button key={provider} className={s.agent} aria-pressed={guide === provider} onClick={() => setGuide(provider)}>
            <ProviderMark provider={provider}/><span>{agentNames[provider]}<small>{lastAgentRun.has(provider) ? shortDate.format(lastAgentRun.get(provider)) + " 작업 수신" : activity.registeredProviders.includes(provider) ? "등록됨 · 첫 요청 대기" : "수신 기록 없음"}</small></span><ChevronRight size={14}/></button>)}</div>
        <div className={s.guide}><h3>{agentNames[guide]} <span>{descriptions[guide]}</span></h3>
          {guide === "chatgpt-desktop" ? <>
            <p>Mac용 ChatGPT 앱에서 기록할 Work 또는 Codex 대화를 고르세요. 아래 명령으로 요청 제목, 모델명, 앱이 보고한 토큰 수를 이 Mac에 기록해요. 토큰은 요청이 끝나면 집계하고, 이전 요청도 사용량 기록이 남아 있으면 반영해요.</p>
            <a className={s.secondary} href="/work/moaon-desktop.mjs" download><Download size={15}/>Mac 앱 연결 파일 다운로드</a>
            <code className={s.command}>node moaon-desktop.mjs --thread {"<대화 ID>"} --titles --models --tokens</code>
            <details><summary>기록할 항목 선택</summary><p>제목은 <code>--titles</code>, 모델은 <code>--models</code>, 토큰은 <code>--tokens</code>로 선택해요. 세 옵션을 모두 빼면 새 요청의 시각과 상태만 기록해요.</p></details>
          </> : guide === "chatgpt" ? <>
            <p>데스크톱 Chrome에서 ZIP을 풀고 확장 프로그램 관리 → 개발자 모드 → 압축해제된 확장 프로그램을 로드합니다. 확장에 같은 연결 키를 입력하고 기록을 켠 뒤 ChatGPT 탭을 새로고침하세요.</p>
            <a className={s.secondary} href="/work/moaon-chatgpt.zip" download><Download size={15}/>Chrome 확장 다운로드</a>
            <p className={s.note}><CircleHelp size={15} />화면에서 관찰한 응답 시간을 기록해요. 모바일 앱과 토큰 사용량은 이 연결의 측정 범위 밖이에요.</p>
          </> : <>
            <p>최신 {agentNames[guide]}가 설치된 컴퓨터에서 훅 설치 파일을 내려받고 같은 폴더에서 명령을 실행하세요. 도구를 다시 열고 훅 실행을 허용하면 새 작업부터 기록돼요.</p>
            <a className={s.secondary} href="/work/moaon-hooks.mjs" download><Download size={15}/>훅 설치 파일 다운로드</a>
            <code className={s.command}>node moaon-hooks.mjs install {guide}</code>
            {guide === "codex" && <details><summary>토큰 사용량도 기록하기</summary><p>모델 요청 훅을 지원하는 Codex에서는 아래 명령으로 보고된 토큰 수도 기록할 수 있어요.</p>
              <code className={s.command}>node moaon-hooks.mjs install codex --tokens</code></details>}
            <details><summary>수집 항목과 해제 방법</summary><p>요청 첫 줄을 작업 제목으로 최대 100자 저장해요. 에이전트와 시작·종료 시각도 기록해요. 해제 후에도 저장된 기록은 남아요.</p>
              <code className={s.command}>node moaon-hooks.mjs uninstall {guide}</code></details>
          </>}</div>
      </section>
      {state === "online" && <a className={s.toActivity} href="#work/tasks" onClick={followAppLink}>작업리스트 보기<ArrowUpRight size={16}/></a>}
    </>}
  </div>;
});
