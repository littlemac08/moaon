import { INTRO_SECONDS, OUTRO_SECONDS, momentCard, momentCardOpacity } from './moment-design.mjs';
import { CHAPTER_SECONDS } from './moment-chapter.mjs';

const seconds = value => Math.round(value * 1e6) / 1e6;

// start/end are output timestamps. Overlay ranges are relative to the cut.
export function planMomentTimeline(clips) {
  let total = 0;
  const cuts = clips.map((clip, index) => {
    const duration = seconds(Math.max(0, clip.end - clip.start));
    const start = total;
    total = seconds(total + duration);
    const single = clips.length === 1;
    const intro = index === 0
      ? Math.min(INTRO_SECONDS, single ? seconds(duration * INTRO_SECONDS / (INTRO_SECONDS + OUTRO_SECONDS)) : duration)
      : 0;
    const outro = index === clips.length - 1 ? Math.min(OUTRO_SECONDS, seconds(duration - intro)) : 0;
    return { start, end: total, duration, intro, outro, chapterStart: 0, chapterEnd: 0, chapterName: '' };
  });
  for (let i = 0; i < cuts.length;) {
    const first = i;
    const id = clips[first].routineId;
    while (i < clips.length && clips[i].routineId === id) i++;
    const name = clips[first].routineName?.trim();
    if (!id || !name) continue;
    const head = cuts[first], tail = cuts[i - 1];
    const length = Math.min(CHAPTER_SECONDS, seconds(tail.end - head.start));
    // Prefer clear footage after the opening, keeping the full label for short routines.
    const start = Math.min(head.start + head.intro, tail.end - length);
    for (let j = first; j < i; j++) {
      const cut = cuts[j];
      const from = seconds(Math.max(cut.start, start) - cut.start);
      const to = seconds(Math.min(cut.end, start + length) - cut.start);
      if (to <= from) continue;
      cut.chapterStart = from;
      cut.chapterEnd = to;
      cut.chapterName = name;
    }
  }
  return { total, cuts };
}

export function locateMomentTime({ cuts, total }, requestedTime) {
  // Avoid sending 0.3 - 0.2 to the cut before the 0.1s boundary.
  const time = Math.max(0, Math.min(total, Math.round(requestedTime * 1e12) / 1e12 || 0));
  const index = cuts.findIndex(cut => cut.duration > 0 &&
    (time < cut.end || (time === total && cut.end === total)));
  if (index < 0) return { index: -1, time: 0, localTime: 0 };
  const cut = cuts[index];
  // The thumb reaches the end; the picture stays on the last included 30fps frame.
  const localTime = time === total ? Math.max(0, cut.duration - 1 / 30) : time - cut.start;
  return { index, time, localTime };
}

export function coverFrameAt(cut, localTime) {
  if (!cut || localTime < 0 || localTime >= cut.duration) return null;
  const outroStart = seconds(cut.duration - cut.outro);
  let kind, time;
  if (localTime < cut.intro) {
    kind = 'intro';
    time = localTime / cut.intro * INTRO_SECONDS;
  } else if (cut.outro > 0 && localTime >= outroStart) {
    kind = 'outro';
    time = (localTime - outroStart) / cut.outro * OUTRO_SECONDS;
  } else return null;
  return { kind, time, opacity: momentCardOpacity(kind, time) };
}

export function coverSvgAt(cut, localTime, design) {
  const frame = coverFrameAt(cut, localTime);
  return frame ? momentCard({ ...design, kind: frame.kind, time: frame.time }) : null;
}
