"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CUT_FADE_SECONDS } from "../../lib/cut-transitions.mjs";
import { chapterOverlay } from "../../lib/moment-chapter.mjs";
import { coverFrameAt, coverSvgAt, locateMomentTime, planMomentTimeline } from "../../lib/moment-timeline.mjs";
import { MomentScrubber } from "./moment-scrubber";

type Clip = { id: string; url: string; file: File; routineName: string; start: number; end: number };
type Design = { theme: string; percent: number; minutes: number; goal: number; start: string; end: string };
type Mode = "ready" | "playing" | "paused" | "ended";
type Playback = { from: number; mode: Mode };
type Props = {
  clips: Clip[];
  timeline: ReturnType<typeof planMomentTimeline>;
  design: Design;
  disabled: boolean;
  autoPlay?: boolean;
  onError: (message: string) => void;
};

const demo = planMomentTimeline([3, 1.8, 2].map(end => ({ start: 0, end })));

export function MomentPreview({ clips, timeline, design, disabled, autoPlay = false, onError }: Props) {
  const film = clips.length ? timeline : demo;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playback, setPlayback] = useState<Playback>({ from: 0, mode: autoPlay && !disabled ? "playing" : "ready" });
  const [time, setTime] = useState(0);
  const latest = useRef(playback);
  const playing = playback.mode === "playing";

  // A command seeks the media once. Clock updates only move the playhead and overlays.
  const moveTo = useCallback((seconds: number, mode: Mode) => {
    const position = locateMomentTime(film, seconds).time;
    const next: Playback = { from: position, mode: position >= film.total ? "ended" : mode };
    latest.current = next;
    setTime(position);
    setPlayback(next);
  }, [film]);

  const target = locateMomentTime(film, playback.from);
  const cut = film.cuts[target.index];
  const clip = clips[target.index];
  const localTime = locateMomentTime(film, time).localTime;
  const marks = useMemo(() => film.cuts.map((part, i) => ({
    start: part.start, end: part.end,
    label: clips[i]?.file.name ?? `임시 장면 ${i + 1}`,
  })), [film, clips]);

  useEffect(() => {
    if (!cut) return;
    const video = videoRef.current;
    const trimStart = clip?.start ?? 0;
    let frame = 0;
    let disposed = false;
    const current = () => !disposed && latest.current === playback;

    function start() {
      if (!current()) return;
      if (video) {
        const sourceTime = trimStart + target.localTime;
        if (Math.abs(video.currentTime - sourceTime) > 0.001) video.currentTime = sourceTime;
      }
      if (!playing) return;
      video?.play().catch(() => {
        if (!current()) return;
        moveTo(playback.from, "paused");
        onError("영상을 미리 볼 수 없어요. 다시 재생해 주세요.");
      });
      const started = performance.now();
      function tick() {
        if (!current()) return;
        const elapsed = video
          ? Math.max(0, video.currentTime - trimStart)
          : target.localTime + (performance.now() - started) / 1000;
        if (!video?.seeking && (video?.ended || elapsed >= cut.duration - 0.00001)) {
          moveTo(cut.end, "playing");
          return;
        }
        if (!video?.seeking) setTime(cut.start + Math.max(target.localTime, Math.floor(elapsed * 30) / 30));
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }

    if (video && video.readyState < HTMLMediaElement.HAVE_METADATA) {
      video.addEventListener("loadedmetadata", start, { once: true });
    } else {
      start();
    }
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      video?.removeEventListener("loadedmetadata", start);
      video?.pause();
    };
  }, [playback, playing, target.localTime, cut, clip, moveTo, onError]);

  function togglePlayback() {
    if (playing) {
      const video = videoRef.current;
      video?.pause();
      const position = video && clip && video.readyState >= 2 && !video.seeking
        ? cut.start + Math.max(0, Math.min(cut.duration, video.currentTime - clip.start)) : time;
      moveTo(position, "paused");
    } else {
      moveTo(playback.mode === "ended" ? 0 : time, "playing");
    }
  }

  const cover = coverFrameAt(cut, localTime);
  const chapter = cut && localTime >= cut.chapterStart && localTime < cut.chapterEnd ? cut.chapterName : "";
  const fadeSpan = cut ? Math.min(CUT_FADE_SECONDS, cut.duration / 2) : 0;
  const fade = fadeSpan > 0 ? Math.max(0,
    target.index > 0 ? 1 - localTime / fadeSpan : 0,
    target.index < film.cuts.length - 1 ? 1 - (cut.duration - localTime) / fadeSpan : 0,
  ) : 0;
  const last = film.cuts[film.cuts.length - 1];
  const controlText = { ready: "전체 미리보기", playing: "일시정지", paused: "이어보기", ended: "다시 재생" }[playback.mode];
  const ControlIcon = playing ? Pause : playback.mode === "ended" ? RotateCcw : Play;

  return <>
    <div className="moment-preview-layout">
      <div className="design-stage">
        {clip ? <video key={clip.id} ref={videoRef} className="design-footage" src={clip.url}
          preload="auto" muted playsInline aria-hidden="true" />
          : playback.mode === "ready" ? <div className="design-demo-light"><span>영상 추가 시 내 영상 위에 적용됩니다</span></div>
          : <div className={`design-dummy design-dummy-${target.index + 1}`} aria-label={`미리보기 임시 장면 ${target.index + 1}`}>
            <span className="dummy-orb" /><span className="dummy-shape" /><small>임시 장면 {target.index + 1}</small>
          </div>}
        {fade > 0 && <span className="preview-transition" style={{ opacity: fade }} aria-hidden="true" />}
        {cover && <img className="motion-overlay" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(coverSvgAt(cut, localTime, design))}`}
          alt={cover.kind === "intro" ? `시작 표지. 이번 주 내가 모은 ${design.minutes}분` : `종료 표지. 이번 주의 시간표, ${design.minutes}분. 다음 주에도, 내 속도로.`} />}
        {chapter && <img className="motion-overlay" alt={chapter} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(chapterOverlay(chapter))}`} />}
      </div>
      <div className="scene-controls">
        <button type="button" className="preview-playback-toggle" disabled={disabled || !cut} onClick={togglePlayback}>
          <ControlIcon size={15} aria-hidden="true" /> {controlText}
        </button>
        <button type="button" className={cover?.kind === "intro" ? "selected" : ""} aria-pressed={!playing && cover?.kind === "intro"}
          disabled={disabled || !cut} onClick={() => moveTo(film.cuts[0].intro * 0.55, "paused")}>시작 장면</button>
        <button type="button" className={cover?.kind === "outro" ? "selected" : ""} aria-pressed={!playing && cover?.kind === "outro"}
          disabled={disabled || !cut} onClick={() => moveTo(last.end - last.outro * 0.5, "paused")}>종료 장면</button>
      </div>
    </div>
    <MomentScrubber cuts={marks} time={time} total={film.total} activeIndex={target.index} disabled={disabled}
      onSeek={seconds => moveTo(seconds, playing ? "playing" : "paused")} />
  </>;
}
