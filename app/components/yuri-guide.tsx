"use client";

import { ArrowLeft, ArrowRight, Ellipsis, MessageSquare, MessagesSquare, Pointer } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { YuriWater } from "./yuri-water";
import styles from "./yuri-guide.module.css";

const steps = [
  {
    space: "홈", title: "안녕하세요, 유리예요!",
    description: "이번 주, 나를 위해 쓴 시간은 얼마나 될까요? 홈에서 Life의 루틴 기록과 Work의 AI 작업 기록을 나란히 보며 한 주를 돌아봐요.",
  },
  {
    space: "Life", title: "나를 위해 쓴 시간",
    description: "독서든 산책이든 나를 위한 루틴을 고르고 ‘루틴 시작’을 눌러요. 저장한 시간은 ‘나의 기록’에서 돌아보고, 루틴 영상은 ‘모먼트’에 담을 수 있어요.",
  },
  {
    space: "Work", title: "일에 쓴 시간",
    description: "‘에이전트 연결’에서 업무에 쓰는 AI를 연결해요. AI가 작업한 시간은 ‘사용 현황’에 모이고, ‘작업리스트’에서 어떤 요청이었는지 볼 수 있어요.",
  },
  {
    space: "메뉴", title: "궁금할 땐 유리에게",
    description: "아래 가운데에 있는 저를 누르고 ‘이번 주에 얼마나 일했어?’ 하고 물어보세요. 대화를 이어가거나 여기서 Life와 Work로 이동할 수 있어요.",
  },
] as const;

const exampleWeek = [
  ["월", 35], ["화", 65], ["수", 85], ["목", 0], ["금", 0], ["토", 0], ["일", 0],
] as const;

function GuideScene({ step, openMenu }: { step: number; openMenu: () => void }) {
  if (step === 3) return <div className={styles.menuScene}>
    <button className={styles.tryYuri} type="button" onClick={openMenu} aria-label="유리를 눌러 메뉴 열기">
      <span className={styles.speech}><Pointer size={15} aria-hidden="true" />메뉴 열기</span>
      <span className={styles.triggerArt}>
        <YuriWater progress={28} className={styles.triggerGhost} appIcon outlined />
        <span className={styles.indicator} aria-hidden="true"><Ellipsis size={15} /></span>
      </span>
    </button>
  </div>;

  if (step === 0) return <div className={styles.welcomeScene} aria-hidden="true">
    <div className={styles.ripples} />
    <img className={styles.portrait} src="/yuri-briefing.webp" alt="" width={580} height={549} />
  </div>;

  if (step === 1) return <div className={styles.lifeScene} aria-hidden="true">
    <div className={styles.example}>
      <span className={styles.exampleTitle}>나의 기록 <small>예시</small></span>
      <div className={styles.week}>{exampleWeek.map(([day, progress]) =>
        <span key={day} data-active={progress > 0 || undefined}>
          {day}<YuriWater progress={progress} className={styles.dayGhost} appIcon outlined />
        </span>)}</div>
    </div>
  </div>;

  return <div className={styles.workScene} aria-hidden="true">
    <div className={styles.chat}>
      <div className={styles.exampleTitle}><MessagesSquare size={17} />주간 회의 준비 <small>채팅 예시</small></div>
      <div className={styles.request}><MessageSquare size={14} />회의 안건을 정리해 줘</div>
      <div className={styles.request}><MessageSquare size={14} />발표 초안도 만들어 줘</div>
    </div>
  </div>;
}

export function YuriGuide({ onFinish }: { onFinish: (openMenu: boolean) => void }) {
  const [index, setIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const step = steps[index];
  const isLast = index === steps.length - 1;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useLayoutEffect(() => {
    if (dialogRef.current) dialogRef.current.scrollTop = 0;
    headingRef.current?.focus({ preventScroll: true });
  }, [index]);

  function finish(openMenu = false) {
    dialogRef.current?.close();
    onFinish(openMenu);
  }

  return <dialog ref={dialogRef} className={styles.dialog} data-section={step.space}
    aria-label="모아온 사용 가이드" onCancel={event => { event.preventDefault(); finish(); }}>
    <div className={styles.page}>
      <div className={styles.header}>
        <span>모아온 사용 가이드</span>
        {!isLast && <button type="button" className={styles.skip} onClick={() => finish()}>건너뛰기</button>}
      </div>
      <div className={styles.progress} aria-hidden="true">
        {steps.map((item, i) => <i key={item.space} data-filled={i <= index || undefined} />)}
      </div>
      <section className={styles.slide} key={step.space} aria-labelledby={titleId}>
        <span className={styles.section}>{step.space}</span>
        <h2 ref={headingRef} tabIndex={-1} id={titleId}>
          <span className={styles.srOnly}>{steps.length}단계 중 {index + 1}단계. </span>{step.title}
        </h2>
        <p>{step.description}</p>
        <GuideScene step={index} openMenu={() => finish(true)} />
      </section>
      <div className={styles.footer}>
        {index > 0 && <button type="button" className={styles.back} onClick={() => setIndex(index - 1)}>
          <ArrowLeft size={16} aria-hidden="true" />이전
        </button>}
        <button type="button" className={styles.next} onClick={() => isLast ? finish() : setIndex(index + 1)}>
          {isLast ? "시작하기" : "다음"}<ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
  </dialog>;
}
