"use client";

import { ArrowUp, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { BriefingTopic } from "./home-briefing";
import { YuriSurface, type YuriCard } from "./yuri-surface";
import s from "./ghost-navigation.module.css";

export type YuriTurn = { id: number; question: string; topic: BriefingTopic; card: YuriCard };

const firstQuestions = ["나를 위해 쓴 시간은?", "일한 시간은?", "이번 주 균형은 어때?"];
const chatStarters = {
  home: firstQuestions,
  life: ["나를 위해 쓴 시간은?", "루틴 목표 얼마나 남았어?"],
  work: ["일한 시간은?", "가장 오래 일한 날은?"],
};

function followUps(topic?: BriefingTopic) {
  switch (topic) {
    case "lifeTime":
    case "workTime":
      return ["그럼 오늘은?", "균형을 맞추려면?"];
    case "todayLife":
    case "todayWork":
      return ["그럼 이번 주는?", "균형을 맞추려면?"];
    case "balance":
    case "overview":
      return ["왜?", "그럼 오늘은?", "일한 시간은?"];
    case "todayOverview":
      return ["그럼 이번 주는?", "일은?"];
    default:
      return firstQuestions;
  }
}

export function YuriComposer({ draft, onDraft, onAsk, chat, typing, lastTopic, onResume, space = "home" }: {
  draft: string; onDraft: (text: string) => void; onAsk: (text: string) => void;
  chat: boolean; typing: boolean; lastTopic?: BriefingTopic; onResume: () => void; space?: keyof typeof chatStarters;
}) {
  const firstQuestion = useRef<HTMLButtonElement>(null);
  const questionInput = useRef<HTMLTextAreaElement>(null);
  const continuing = chat && lastTopic !== undefined;
  const questions = continuing ? followUps(lastTopic) : chatStarters[chat ? space : "home"];
  useLayoutEffect(() => {
    if (chat && !lastTopic) firstQuestion.current?.focus({ preventScroll: true });
  }, [chat, lastTopic]);

  return <div className={s.composer} data-chat-composer>
    {!chat && <div className={s.composerHeader}>
      <h3>유리와 대화</h3>
      {lastTopic && <button type="button" data-submenu="chat" onClick={onResume}>
        이전 대화 보기 <ChevronRight size={13} aria-hidden="true" />
      </button>}
    </div>}
    <div className={s.questions} role="group" aria-label={continuing ? "이어서 물어보기" : "추천 질문"}>
      {questions.map((question, index) =>
        <button ref={index === 0 ? firstQuestion : undefined} key={question} type="button" disabled={typing} onClick={() => onAsk(question)}>{question}</button>)}
    </div>
    <form className={s.inputRow} onSubmit={event => {
      event.preventDefault();
      if (typing || !draft.trim()) return;
      questionInput.current?.focus({ preventScroll: true });
      onAsk(draft);
    }}>
      <label className={s.questionField}>
        <span className={s.draftBox} data-draft={draft}>
          <textarea ref={questionInput} rows={1} aria-label="유리에게 질문" placeholder={continuing ? "이어서 물어보세요" : "유리에게 물어보세요"}
            maxLength={300} autoComplete="off" enterKeyHint="send" value={draft} onChange={event => onDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key !== "Enter" || event.shiftKey) return;
              event.preventDefault();
              if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.repeat) return;
              event.currentTarget.form?.requestSubmit();
            }} />
        </span>
      </label>
      <button type="submit" disabled={typing || !draft.trim()} aria-label="질문 보내기">
        <ArrowUp size={20} strokeWidth={2.25} aria-hidden="true" />
      </button>
    </form>
  </div>;
}

export function YuriTranscript({ turns, typing, tone, onAction }: {
  turns: YuriTurn[]; typing: boolean; tone: "home" | "life" | "work"; onAction: (id: string) => void;
}) {
  const log = useRef<HTMLDivElement>(null);
  const followingLatest = useRef(true);
  // Preserve keyboard entry when asking from the input and give shortcut users a stable focus target.
  useLayoutEffect(() => {
    const el = log.current;
    if (!el || !turns.length) return;
    if (!document.activeElement?.matches("[data-chat-composer] textarea")) el.focus({ preventScroll: true });
    followingLatest.current = true;
  }, [turns]);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el || !turns.length || !followingLatest.current) return;
    const frame = requestAnimationFrame(() => {
      const latest = el.lastElementChild;
      if (latest) el.scrollTop += latest.getBoundingClientRect().top - el.getBoundingClientRect().top;
    });
    return () => cancelAnimationFrame(frame);
  }, [turns, typing]);

  return <div ref={log} className={s.transcript} data-empty={!turns.length || undefined} role="log" aria-label="유리와 나눈 대화" aria-live="polite" tabIndex={turns.length ? 0 : -1}
    onScroll={event => {
      const el = event.currentTarget;
      followingLatest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 16;
    }}>
    {!turns.length && <p className={s.chatGreeting}>이번 주 기록에서 어떤 게 궁금해요?</p>}
    {turns.map((turn, index) => <div key={turn.id} className={s.turn}>
      <p className={s.myMessage}><span className={s.readerOnly}>나 · </span>{turn.question}</p>
      <div className={s.reply}>
        <span className={s.speaker}>유리</span>
        {typing && index === turns.length - 1 ? <span className={s.typingBubble} data-yuri-typing>
          <span className={s.typingDots} aria-hidden="true"><i /><i /><i /></span>
          답변 쓰는 중
        </span> : <YuriSurface card={turn.card} onAction={onAction} tone={tone} />}
      </div>
    </div>)}
  </div>;
}
