"use client";

import { Film, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type ClipFrameSource = { url: string; start: number; duration: number };
type Props = ClipFrameSource & { name: string; onClick: () => void };

export function ClipFrame({ url, start, duration }: ClipFrameSource) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failedUrl, setFailedUrl] = useState("");
  // Seek just inside the first frame so a clip starting at zero paints on iOS too.
  const position = Math.min(Math.max(.001, Number.isFinite(start) ? start : 0), Math.max(0, duration - .05));
  useEffect(() => {
    const video = videoRef.current;
    if (!video || video.readyState < 1) return;
    try { video.currentTime = position; } catch { /* A frame will appear once seeking is available. */ }
  }, [url, position]);

  if (failedUrl === url) return <Film size={20} aria-hidden="true" />;
  return <video ref={videoRef} src={url} muted playsInline preload="auto" aria-hidden="true"
    onLoadedMetadata={(event) => {
      try { event.currentTarget.currentTime = position; } catch { /* Keep the default frame. */ }
    }} onError={() => setFailedUrl(url)} />;
}

export function ClipThumbnail({ url, start, duration, name, onClick }: Props) {
  return (
    <button type="button" className="clip-thumbnail" onClick={onClick} aria-label={`${name} 영상 미리보기`}>
      <ClipFrame url={url} start={start} duration={duration} />
      <span className="clip-thumbnail-play" aria-hidden="true"><Play size={11} fill="currentColor" /></span>
    </button>
  );
}
