"use client";

import { ArrowLeft, ArrowRight, Ellipsis, MessageSquare, MessagesSquare, Pointer } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { YuriWater } from "./yuri-water";
import styles from "./yuri-guide.module.css";

const steps = [
  {
    space: "홈", title: "안녕하세요, 유리예요!",
    description: "매일 루틴에 쓴 시간과 AI가 일한 시간을 함께 모아 봐요. 홈에서는 제가 Life와 Work의 이번 주 기록을 보여 드릴게요.",
  },
  {
    space: "Life", title: "내 루틴에 시간을 쌓아요",
    description: "‘오늘’에서 루틴을 고르고 ‘루틴 시작’을 눌러요. ‘나의 기록’에선 집중한 날을 돌아보고, ‘모먼트’에선 루틴별 영상을 한 편으로 만들 수 있어요.",
  },
  {
    space: "Work", title: "AI가 일한 시간을 살펴봐요",
    description: "컴퓨터에서 ‘에이전트 연결’을 열어 AI를 연결해요. ‘사용 현황’에서는 작업 시간을, ‘작업리스트’에서는 채팅별 요청을 볼 수 있어요.",
  },
  {
    space: "메뉴", title: "유리를 톡 눌러 보세요",
    description: "화면 아래 가운데에 제가 있어요. 저를 누르면 홈에서는 Life와 Work를 고르고, 각 공간에서는 그곳의 메뉴를 열 수 있어요.",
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
      <div className={styles.exampleTitle}><MessagesSquare size={17} />독서 목록 정리 <small>채팅 예시</small></div>
      <div className={styles.request}><MessageSquare size={14} />관심사별로 묶어줘</div>
      <div className={styles.request}><MessageSquare size={14} />읽는 순서도 추천해줘</div>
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
