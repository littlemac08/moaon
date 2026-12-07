import { FFmpeg } from '@ffmpeg/ffmpeg';
import { momentThemes } from './moment-design.mjs';
import { coverSvgAt, planMomentTimeline } from './moment-timeline.mjs';
import { cutTransitions } from './cut-transitions.mjs';
import { chapterOverlay } from './moment-chapter.mjs';

type Clip = { file: File; start: number; end: number; routineId?: string | null; routineName?: string };
export async function renderVideo(clips: Clip[], design: any, options: { signal?: AbortSignal; onStage?: (message: string) => void } = {}) {
  if (!Array.isArray(clips) || !clips.length || clips.length > 12) throw new Error('1~12개 영상을 선택해주세요.');
  if (clips.some(c => !(c.file instanceof File)) || clips.reduce((sum, c) => sum + c.file.size, 0) > 250 * 1024 * 1024) throw new Error('파일 크기 합계는 250MB 이하여야 합니다.');
  const total = clips.reduce((sum, c) => sum + c.end - c.start, 0);
  if (clips.some(c => !Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.end - c.start < 0.1 - 1e-6) || !Number.isFinite(total) || total > 60 + 0.001) throw new Error('각 컷은 0.1초 이상, 원본 컷 합계는 60초 이하여야 합니다.');
  if (!design || !momentThemes.some((theme: { id: string }) => theme.id === (design.theme || 'sage'))) throw new Error('디자인 필터를 다시 선택해주세요.');
  const width = design.resolution === '1080' ? 1080 : 720;
  const height = width === 1080 ? 1920 : 1280;
  const timeline = planMomentTimeline(clips);
  const cardFps = 15;
  const videoFps = 30;
  const ff = new FFmpeg();
  let coreBlob = '';
  let wasmBlob = '';
  let terminated = false;
  const terminate = () => { if (!terminated) { terminated = true; ff.terminate(); } };
  const checkCancelled = () => { if (options.signal?.aborted) throw new Error('영상 만들기를 취소했어요.'); };
  const onAbort = () => terminate();
  options.signal?.addEventListener('abort', onAbort, { once: true });
  const run = async (args: string[]) => {
    checkCancelled();
    const code = await ff.exec(args);
    checkCancelled();
    if (code !== 0) throw new Error('영상 변환에 실패했어요. 다른 MP4 영상으로 다시 시도해주세요.');
  };
  try {
    checkCancelled();
    options.onStage?.('영상 변환 도구를 준비하고 있어요');
    const parts = await Promise.all(['aa','ab','ac','ad'].map(async suffix => {
      const r = await fetch(`/ffmpeg/core.wasm.part-${suffix}`, { signal: options.signal });
      if (!r.ok) throw new Error('영상 변환 도구를 불러오지 못했어요.');
      return r.arrayBuffer();
    }));
    const coreResponse = await fetch('/ffmpeg/core.js', { signal: options.signal });
    if (!coreResponse.ok) throw new Error('영상 변환 도구를 불러오지 못했어요.');
    coreBlob = URL.createObjectURL(new Blob([await coreResponse.text()], {type:'text/javascript'}));
    wasmBlob = URL.createObjectURL(new Blob(parts, {type:'application/wasm'}));
    checkCancelled();
    await ff.load({coreURL:coreBlob, wasmURL:wasmBlob});
    checkCancelled();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('이 브라우저에서 영상 합성을 지원하지 않아요.');
    const writeOverlay = async (path: string, svg: string) => {
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('영상 디자인 생성 실패'));
          img.src = url;
        });
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
          image => image ? resolve(image) : reject(new Error('영상 디자인 생성 실패')), 'image/png',
        ));
        await ff.writeFile(path, new Uint8Array(await blob.arrayBuffer()));
      } finally { URL.revokeObjectURL(url); }
    };
    const videoCodec = ['-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p'];
    for (let i=0; i<clips.length; i++) {
      checkCancelled();
      options.onStage?.(`장면 ${i + 1} / ${clips.length}을 변환하고 있어요`);
      const input = `input-${i}`;
      await ff.writeFile(input, new Uint8Array(await clips[i].file.arrayBuffer()));
      let hasAudio = false;
      const listen = ({message}: {message:string}) => { if (/Audio:/.test(message)) hasAudio = true; };
      ff.on('log', listen);
      try { await ff.exec(['-i', input]); }
      finally { ff.off('log', listen); }
      const args = ['-y', '-ss', String(clips[i].start), '-i', input];
      if (!hasAudio) args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
      const cut = timeline.cuts[i];
      const duration = cut.duration;
      const transition = cutTransitions(duration, i, clips.length);
      const videoFilters = [
        `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`,
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x141c18`, 'setsar=1', 'fps=30', ...transition.video,
      ].join(',');
      const overlays: { input: number; offset: number; start: number; end: number }[] = [];
      const overlayFiles: string[] = [];
      const firstImageInput = hasAudio ? 1 : 2;
      for (const kind of ['intro', 'outro'] as const) {
        const length = cut[kind];
        if (!length) continue;
        const start = kind === 'intro' ? 0 : duration - length;
        // Align a half-open overlay interval to actual output frames, even on a very short single cut.
        const first = Math.ceil(start * videoFps - 1e-6);
        const end = Math.ceil((start + length) * videoFps - 1e-6);
        if (end <= first) continue;
        for (let frame = first; frame < end; frame += videoFps / cardFps) {
          checkCancelled();
          const index = (frame - first) / (videoFps / cardFps);
          const path = `${kind}-${String(index).padStart(3, '0')}.png`;
          const svg = coverSvgAt(cut, frame / videoFps, design);
          await writeOverlay(path, svg || '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
          overlayFiles.push(path);
        }
        args.push('-framerate', String(cardFps), '-i', `${kind}-%03d.png`);
        overlays.push({ input: firstImageInput + overlays.length, offset: first / videoFps, start: first / videoFps, end: end / videoFps });
      }
      if (cut.chapterName && cut.chapterEnd > cut.chapterStart) {
        await writeOverlay('chapter.png', chapterOverlay(cut.chapterName));
        overlayFiles.push('chapter.png');
        args.push('-i', 'chapter.png');
        overlays.push({ input: firstImageInput + overlays.length, offset: 0, start: cut.chapterStart, end: cut.chapterEnd });
      }
      if (overlays.length) {
        const graph = [`[0:v:0]${videoFilters}[layer0]`];
        overlays.forEach(({ input, offset, start, end }, index) => {
          graph.push(`[${input}:v]settb=AVTB,setpts=PTS-STARTPTS+${offset}/TB[graphic${index}]`);
          graph.push(`[layer${index}][graphic${index}]overlay=0:0:enable='gte(t,${start})*lt(t,${end})'[layer${index + 1}]`);
        });
        args.push('-filter_complex', graph.join(';'), '-map', `[layer${overlays.length}]`);
      } else {
        args.push('-vf', videoFilters, '-map', '0:v:0');
      }
      const audioFilters = ['apad', `atrim=duration=${duration}`, ...transition.audio];
      if (design.muteAudio === true) audioFilters.push('volume=0');
      args.push('-t', String(duration), '-map', hasAudio ? '0:a:0' : '1:a:0', ...videoCodec,
        '-c:a','aac','-b:a','192k','-ar','44100','-ac','2','-af', audioFilters.join(','),
        '-video_track_timescale','90000',`cut-${i}.mp4`);
      await run(args);
      for (const path of overlayFiles) await ff.deleteFile(path);
      await ff.deleteFile(input);
    }
    checkCancelled();
    options.onStage?.('장면을 하나로 연결하고 있어요');
    const list = clips.map((_, i) => `file 'cut-${i}.mp4'`).join('\n');
    await ff.writeFile('list.txt', new TextEncoder().encode(list));
    await run(['-y', '-f', 'concat', '-safe', '0', '-i', 'list.txt', '-t', String(Math.min(60, timeline.total)),
      '-c', 'copy', '-movflags', '+faststart', 'result.mp4']);
    const result = await ff.readFile('result.mp4');
    if (typeof result === 'string') throw new Error('영상 결과를 읽을 수 없어요.');
    return new Blob([new Uint8Array(result)],{type:'video/mp4'});
  } finally { options.signal?.removeEventListener('abort', onAbort); terminate(); if(coreBlob) URL.revokeObjectURL(coreBlob); if(wasmBlob) URL.revokeObjectURL(wasmBlob); }
}
