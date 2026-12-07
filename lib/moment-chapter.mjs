export const CHAPTER_SECONDS = 1.5;

export function chapterSecondsAt(clips, index) {
  const id = clips[index]?.routineId;
  if (!id) return 0;
  let remaining = CHAPTER_SECONDS;
  for (let previous = index - 1; previous >= 0 && clips[previous].routineId === id; previous--) {
    remaining -= Math.max(0, clips[previous].end - clips[previous].start);
    if (remaining <= 0) return 0;
  }
  return Number(remaining.toFixed(6));
}

export function chapterNameAt(clips, index) {
  return chapterSecondsAt(clips, index) > 0 ? (clips[index].routineName?.trim() || '') : '';
}

// Fit both single-width letters and Korean characters inside the same safe area.
function fitName(value) {
  let text = '';
  let width = 0;
  for (const char of value.replace(/[\u0000-\u001f\u007f]/g, ' ').normalize()) {
    const advance = char.charCodeAt(0) < 128 ? (/[A-ZMW@%]/.test(char) ? 27 : 19) : 32;
    if (width + advance > 420) return { text: text + '…', width: width + 32 };
    width += advance;
    text += char;
  }
  return { text, width };
}

export function chapterOverlay(name) {
  const { text, width } = fitName(name);
  const title = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 720 1280">
    <g transform="translate(56 944)">
      <rect width="${width + 54}" height="62" rx="7" fill="#162b40" fill-opacity=".86"/>
      <rect x="15" y="19" width="3" height="24" rx="1.5" fill="#abd1f7"/>
      <text x="30" y="42" fill="#fff8eb" font-family="Apple SD Gothic Neo,Malgun Gothic,Noto Sans CJK KR,Noto Sans KR,Arial,sans-serif" font-size="30" font-weight="600">${title}</text>
    </g></svg>`;
}
