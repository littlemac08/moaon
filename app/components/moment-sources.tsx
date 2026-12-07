"use client";

import { useId } from "react";
import { ArrowRight, BookOpen, Film, Flame, Headphones, Leaf, Paperclip, X } from "lucide-react";
import styles from "./moment-sources.module.css";

export type SourcePart = { id: string | null; name: string; icon: number };
type SourceClip = { id: string; routineId: string | null; file: File };

type MomentSourcesProps = {
  parts: SourcePart[];
  clips: SourceClip[];
  loading: boolean;
  onAdd: (id: string | null) => void;
  onRemove: (id: string) => void;
  onAssemble: () => void;
  onResume?: () => void;
};

const routineIcons = [BookOpen, Flame, Leaf, Headphones];

export function MomentSources({ parts, clips, loading, onAdd, onRemove, onAssemble, onResume }: MomentSourcesProps) {
  const headingId = useId();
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
