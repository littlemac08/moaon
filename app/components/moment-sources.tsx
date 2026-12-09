"use client";

import { useId, useState } from "react";
import { ArrowRight, BookOpen, ChevronDown, Film, Flame, Headphones, Leaf, Paperclip, X } from "lucide-react";
import { arrangeMomentParts } from "../../lib/moment-parts";
import { planMomentTimeline } from "../../lib/moment-timeline.mjs";
import { YuriSurface, type YuriCard } from "./yuri-surface";
import styles from "./moment-sources.module.css";

export type SourcePart = { id: string | null; name: string; icon: number };
type SourceClip = { id: string; routineId: string | null; routineName: string; file: File; duration: number; start: number; end: number };

type MomentSourcesProps = {
  parts: SourcePart[];
  clips: SourceClip[];
  loading: boolean;
  selectedRoutineId?: string;
  onAdd: (id: string | null) => void;
  onRemove: (id: string) => void;
  onAssemble: () => void;
  onResume?: () => void;
};

const routineIcons = [BookOpen, Flame, Leaf, Headphones];

function editBriefing(clips: SourceClip[], parts: SourcePart[], resume: boolean, firstPart: SourcePart | undefined): YuriCard {
  if (!clips.length) return { title: "첫 장면은 어떤 루틴으로 할까요?", body: "영상을 담으면 컷 수와 예상 길이, 이어지는 파트를 여기서 확인할 수 있어요.",
    actions: firstPart ? [{ id: "add", label: firstPart.name + "에 영상 담기" }] : [] };
  const ordered = resume ? clips : arrangeMomentParts(clips, parts.map(part => part.id));
  const sections: { id: string | null; name: string; count: number }[] = [];
  for (const clip of ordered) {
    const last = sections[sections.length - 1];
    if (last && last.id === clip.routineId) last.count++;
    else sections.push({ id: clip.routineId, name: clip.routineName, count: 1 });
  }
  const { total } = planMomentTimeline(ordered);
  return { title: ordered.length + "컷 · " + total.toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "초",
    body: sections.map(part => part.name + " " + part.count + "컷").join(" → "),
    actions: [{ id: "edit", label: resume ? "현재 컷 구간 확인" : "이 구성으로 편집" }] };
}

export function MomentSources({ parts, clips, loading, selectedRoutineId, onAdd, onRemove, onAssemble, onResume }: MomentSourcesProps) {
  const headingId = useId();
  const briefingId = useId();
  const [briefingOpen, setBriefingOpen] = useState(false);
  const firstPart = parts.find(part => part.id === selectedRoutineId) ?? parts[0];
  const attachedParts = new Set(clips.map((clip) => clip.routineId)).size;
  const atLimit = clips.length >= 12;

  return (
    <section className={styles.sources} aria-labelledby={headingId}>
      <header className={styles.header}>
        <h2 id={headingId}>루틴별로 영상 담기</h2>
        <p>{onResume
          ? "새 영상은 같은 루틴의 마지막 컷 뒤에, 새 루틴은 영상 맨 끝에 추가돼요."
          : "담고 싶은 루틴에 영상을 넣어주세요. 영상이 있는 파트만 순서대로 연결해요."}</p>
      </header>
      <button type="button" className={styles.briefingToggle} aria-expanded={briefingOpen} aria-controls={briefingId}
        onClick={() => setBriefingOpen(open => !open)}>예상 컷 구성 보기<ChevronDown size={15} aria-hidden="true" /></button>
      <div id={briefingId} hidden={!briefingOpen}>
        {briefingOpen && <YuriSurface tone="life" card={loading ? { title: "영상 정보를 읽고 있어요" } : editBriefing(clips, parts, !!onResume, firstPart)}
          onAction={id => {
            if (loading) return;
            if (id === "add" && firstPart) onAdd(firstPart.id);
            if (id === "edit" && clips.length) (onResume ?? onAssemble)();
          }} />}
      </div>
      <ul className={styles.parts}>
        {parts.map((part) => {
          const Icon = part.id === null ? Film : routineIcons[part.icon] ?? Film;
          const files = clips.filter((clip) => clip.routineId === part.id);
          return (
            <li key={part.id === null ? "generic" : `routine:${part.id}`} className={styles.part}>
              <div className={styles.row}>
                <span className={styles.icon} aria-hidden="true"><Icon size={20} /></span>
                <div className={styles.partInfo}>
                  <h3>{part.name}</h3>
                  <small>{files.length ? `첨부한 영상 ${files.length}개` : "첨부한 영상 없음"}</small>
                </div>
                <button type="button" className={styles.attach} aria-label={`${part.name} 소스 첨부`} disabled={loading || atLimit} onClick={() => onAdd(part.id)}>
                  <Paperclip size={15} aria-hidden="true" /> 소스 첨부
                </button>
              </div>
              {files.length > 0 && (
                <ul className={styles.files} aria-label={`${part.name} 첨부 목록`}>
                  {files.map((clip) => (
                    <li key={clip.id}>
                      <Film size={14} aria-hidden="true" />
                      <span title={clip.file.name}>{clip.file.name}</span>
                      <button type="button" aria-label={`${part.name} ${clip.file.name} 첨부 해제`} disabled={loading} onClick={() => onRemove(clip.id)}>
                        <X size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div className={styles.footer}>
        <div className={styles.summary} aria-live="polite" aria-atomic="true">
          <strong>{loading ? "영상 불러오는 중…" : `파트 ${attachedParts}개 · 영상 ${clips.length}/12개`}</strong>
          <span>합계 250MB까지</span>
        </div>
        <button type="button" className={styles.assemble} disabled={loading || !clips.length} onClick={onResume ?? onAssemble}>
          {onResume ? "현재 편집 이어가기" : "자동으로 편집하기"} <ArrowRight size={17} aria-hidden="true" />
        </button>
        {onResume && <button type="button" className={styles.rearrange} disabled={loading} onClick={onAssemble}>전체 다시 자동 편집</button>}
      </div>
    </section>
  );
}
