"use client";

import { ArrowRight, X } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { planMomentTimeline } from "../../lib/moment-timeline.mjs";
import { MomentPreview } from "./moment-preview";
import styles from "./record-moment-preview.module.css";

type Props = Pick<ComponentProps<typeof MomentPreview>, "clips" | "design"> & {
  routineName: string;
  onClose: () => void;
  onEdit: () => void;
};

export function RecordMomentPreview({ routineName, clips, design, onClose, onEdit }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [error, setError] = useState("");
  const timeline = useMemo(() => planMomentTimeline(clips), [clips]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function close() {
    dialogRef.current?.close();
    onClose();
  }

  return <dialog className={styles.dialog} ref={dialogRef} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className={styles.content}>
      <header className={styles.header}>
        <h2 id={titleId}><small>모먼트 미리보기 · 무음</small>{routineName}</h2>
        <button type="button" className={styles.close} onClick={close} aria-label="미리보기 닫기"><X size={20} /></button>
      </header>
      <MomentPreview clips={clips} timeline={timeline} design={design} autoPlay disabled={!timeline.total} onError={setError} />
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <button type="button" className={styles.edit} onClick={onEdit}>모먼트 편집하기 <ArrowRight size={17} aria-hidden="true" /></button>
    </div>
  </dialog>;
}
