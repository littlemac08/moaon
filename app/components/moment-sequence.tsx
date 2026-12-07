import styles from './moment-sequence.module.css';
import { planMomentTimeline } from '../../lib/moment-timeline.mjs';

type Cut = { routineId: string | null; routineName: string; start: number; end: number };
type Section = { id: string | null; label: string; seconds: number; count: number };
const secondsText = (seconds: number) => `${Number(seconds.toFixed(2))}초`;

export function MomentSequence({ clips }: { clips: Cut[] }) {
  if (!clips.length) return null;
  const { cuts, total } = planMomentTimeline(clips);
  const sections: Section[] = [];
  for (const [index, clip] of clips.entries()) {
    const previous = sections[sections.length - 1];
    if (previous && previous.id === clip.routineId) {
      previous.seconds += cuts[index].duration;
      previous.count++;
    } else {
      sections.push({ id: clip.routineId, label: clip.routineName, seconds: cuts[index].duration, count: 1 });
    }
  }
  const closing = cuts[cuts.length - 1];
  return <div className={styles.sequence} aria-label="영상 구성">
    <div className={styles.heading}><strong>영상 구성</strong><span>총 {secondsText(total)}</span></div>
    <div className={styles.track} aria-hidden="true">{sections.map((section, i) =>
      <i key={i} style={{ flexGrow: section.seconds }} />)}
    </div>
    <ol className={styles.legend}>{sections.map((section, i) =>
      <li key={i}><i aria-hidden="true" />{section.label} <span>· {section.count}컷 · {secondsText(section.seconds)}</span></li>)}
    </ol>
    {total > 0 && <p className={styles.covers}>앞표지 0–{secondsText(cuts[0].intro)} · 뒷표지 {Number((total - closing.outro).toFixed(2))}–{secondsText(total)}</p>}
  </div>;
}
