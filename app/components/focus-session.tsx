import { Check, Pause, Play, X } from "lucide-react";
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ClockDisplay } from "./clock-display";
import styles from "./focus-session.module.css";

type Props = {
  routineName: string;
  elapsedLabel: string;
  running: boolean;
  canSave: boolean;
  routinePicker: ReactNode;
  bannerRef: RefObject<HTMLElement | null>;
  initialBounds: DOMRectReadOnly;
  closing: boolean;
  onClosed: () => void;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onToggle: () => void;
  onSave: () => void;
};

const fullClip = "inset(0px 0px 0px 0px round 0px)";
const fadeInEnd = 0.12;
const fadeOutStart = 0.86;

function bannerClip(screen: HTMLElement, banner: HTMLElement, bounds: DOMRectReadOnly) {
  const viewport = screen.getBoundingClientRect();
  const insets = [
    bounds.top - viewport.top, viewport.right - bounds.right,
    viewport.bottom - bounds.bottom, bounds.left - viewport.left,
  ];
  const radius = getComputedStyle(banner).borderTopLeftRadius;
  return `inset(${insets.map(inset => `${inset}px`).join(" ")} round ${radius})`;
}

function singleLineBounds(element: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(element);
  const lines = range.getClientRects();
  return lines.length === 1 && lines[0].width > 0 ? lines[0] : null;
}

function headingAtBanner(banner: HTMLElement, heading: HTMLHeadingElement) {
  const source = banner.querySelector("h1");
  const text = heading.firstElementChild;
  if (!source || !(text instanceof HTMLElement) || !singleLineBounds(text)) return null;
  const sourceText = singleLineBounds(source);
  if (!sourceText) return null;
  // The flex heading stays in place as its text moves. It remains a stable
  // reference even if the viewport changes partway through the animation.
  const target = heading.getBoundingClientRect();
  const sourceLine = source.getBoundingClientRect();
  const x = sourceText.left + sourceText.width / 2 - (target.left + target.width / 2);
  const y = sourceLine.top + sourceLine.height / 2 - (target.top + target.height / 2);
  const scale = parseFloat(getComputedStyle(source).fontSize) / parseFloat(getComputedStyle(heading).fontSize);
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

export function FocusSession({
  routineName, elapsedLabel, running, canSave, routinePicker, bannerRef, initialBounds,
  closing, onClosed, closeRef, onClose, onToggle, onSave,
}: Props) {
  const screenRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const interrupted = useRef<{ clipPath: string; opacity: string; progress: number; titleTransform: string } | null>(null);
  const layout = { "--clock-units": (elapsedLabel.length - 1) * 0.66 + 0.3 } as CSSProperties;

  useLayoutEffect(() => {
    const screen = screenRef.current;
    const banner = bannerRef.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!screen || !banner || !screen.animate || motion.matches) {
      if (closing) onClosed();
      return;
    }

    const start = closing ? interrupted.current : null;
    const frames = () => {
      const anchor = bannerClip(screen, banner, closing ? banner.getBoundingClientRect() : initialBounds);
      if (closing) return [
        { clipPath: start?.clipPath ?? fullClip, opacity: start?.opacity ?? 1 },
        { offset: fadeOutStart, opacity: start?.opacity ?? 1 },
        { clipPath: anchor, opacity: 0 },
      ];
      return [
        { clipPath: anchor, opacity: 0 },
        { offset: fadeInEnd, opacity: 1 },
        { clipPath: fullClip, opacity: 1 },
      ];
    };
    const timing: KeyframeAnimationOptions = {
      duration: closing ? Math.max(100, 360 * (start?.progress ?? 1)) : 480,
      easing: "cubic-bezier(.38, 0, .18, 1)",
      fill: "both",
    };
    const animation = screen.animate(frames(), timing);
    const heading = headingRef.current;
    // Keep the two titles aligned while the overlay crossfades with the banner.
    const titleFrames = (anchor: string) => closing
      ? [{ transform: start?.titleTransform ?? "none" }, { offset: fadeOutStart, transform: anchor }, { transform: anchor }]
      : [{ transform: anchor }, { offset: fadeInEnd, transform: anchor }, { transform: "none" }];
    const titleAnchor = heading && headingAtBanner(banner, heading);
    const title = heading?.firstElementChild;
    const titleAnimation = title && titleAnchor ? title.animate(titleFrames(titleAnchor), timing) : null;
    animation.onfinish = () => {
      if (closing) onClosed();
      else {
        animation.cancel();
        titleAnimation?.cancel();
      }
    };
    const finishReducedMotion = () => {
      if (motion.matches && animation.playState === "running") animation.finish();
    };
    motion.addEventListener("change", finishReducedMotion);
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      if (animation.playState === "idle") return;
      if (closing) (animation.effect as KeyframeEffect).setKeyframes(frames());
      if (titleAnimation && heading && titleAnimation.playState !== "idle") {
        const anchor = headingAtBanner(banner, heading);
        if (anchor) (titleAnimation.effect as KeyframeEffect).setKeyframes(titleFrames(anchor));
        else titleAnimation.cancel();
      }
    }) : null;
    resize?.observe(screen);
    resize?.observe(banner);

    return () => {
      if (!closing && animation.playState !== "idle") {
        const style = getComputedStyle(screen);
        interrupted.current = {
          clipPath: style.clipPath === "none" ? fullClip : style.clipPath,
          opacity: style.opacity,
          progress: animation.effect?.getComputedTiming().progress ?? 1,
          titleTransform: title ? getComputedStyle(title).transform : "none",
        };
      } else {
        interrupted.current = null;
      }
      resize?.disconnect();
      motion.removeEventListener("change", finishReducedMotion);
      animation.onfinish = null;
      animation.cancel();
      titleAnimation?.cancel();
    };
  }, [bannerRef, closing, initialBounds, onClosed]);

  return <div ref={screenRef} className={`fullscreen-focus ${styles.screen}`} style={layout} inert={closing}
    role="dialog" aria-modal="true" aria-label="전체화면 집중 모드"
    onKeyDown={event => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }}>
    <button ref={closeRef} className={styles.close} type="button" aria-label="전체화면 닫기" onClick={onClose}>
      <X size={21} aria-hidden="true" />
    </button>
    <div className={styles.center}>
      <p className={styles.state} data-running={running} role="status">{running ? "집중 중" : "일시정지"}</p>
      <h2 ref={headingRef}><span>{routineName}</span></h2>
      <div className={styles.clock} role="timer" aria-label={`집중 시간 ${elapsedLabel}`}>
        <ClockDisplay value={elapsedLabel} />
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.toggle} onClick={onToggle}>
          {running ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {running ? "잠시 쉬기" : "이어서 집중하기"}
        </button>
        <button type="button" className={styles.save} onClick={onSave} disabled={!canSave}>
          <Check size={17} aria-hidden="true" />기록 저장
        </button>
      </div>
    </div>
    <div className={styles.ghost}>{routinePicker}</div>
  </div>;
}
