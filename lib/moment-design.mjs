// Preview and video export sample this same transparent 720 × 1280 composition.
export const momentThemes = [
  { id: 'sage', name: '블루', description: '맑고 차분한', bg: '#263f61', ink: '#f6faff', accent: '#a6d0fa', stamp: '#193f77' },
  { id: 'night', name: '나이트', description: '깊고 선명한', bg: '#1f2636', ink: '#f7f8fc', accent: '#c2cbee', stamp: '#383959' },
  { id: 'warm', name: '포레스트', description: '부드러운 초록', bg: '#314d4c', ink: '#f4faf6', accent: '#b2d9ca', stamp: '#254c45' },
];
export const INTRO_SECONDS = 3, OUTRO_SECONDS = 2;
const silhouette = 'M24 44C24 39 23 36 24 31C25 17 35 10 50 10C65 10 75 17 76 31C77 36 76 39 76 44C76 49 81 42 84 39C90 33 96 39 91 46C88 52 80 56 79 62C78 69 83 77 80 82C77 88 71 83 67 82C62 80 59 89 50 89C41 89 38 80 33 82C29 83 23 88 20 82C17 77 22 69 21 62C20 56 12 52 9 46C4 39 10 33 16 39C19 42 24 49 24 44Z';
const cream = '#fff5df';
const clamp = value => Math.max(0, Math.min(value, 1));
const ease = fraction => 1 - (1 - clamp(fraction)) ** 3;
const shortDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.slice(5).replace('-', '.') : '';
const number = value => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;

function yuri(ink, water, percent, time) {
  const level = 85 - 76 * clamp(percent / 100);
  const ripple = 3 * Math.sin(time * 4);
  return `<path d="${silhouette}" fill="${ink}" opacity=".11"/>
    <g clip-path="url(#ghost-mask)"><path d="M0 ${level} Q24 ${level - 6 + ripple} 49 ${level} T100 ${level} V100 H0Z" fill="${water}" opacity=".86"/></g>
    <path d="${silhouette}" stroke="${ink}" stroke-width="2.3" fill="none"/>
    <g fill="${ink}"><circle cx="42" cy="36" r="2.3"/><circle cx="58" cy="36" r="2.3"/></g>
    <path d="M42 48Q50 56 58 48 M78 20l4 -7 M85 24l7 -4" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`;
}

function opening({ label, period, percent, time, theme }) {
  const size = Math.min(155, 680 / (label.length * .75 + 1));
  const reveal = ease(time / .6);
  return `<text x="68" y="570" font-size="27" letter-spacing="2.4">${period}</text>
    <text x="67" y="663" font-size="45" font-weight="550">이번 주 내가 모은</text>
    <text x="60" y="817" font-size="${size}" font-weight="750" letter-spacing="-5">${label}<tspan dx="6" font-size="${size * .68}">분</tspan></text>
    <g transform="translate(0 ${8 * (1 - reveal)})">
      <path d="M66 869 C152 824 241 846 320 865 S437 899 507 858 C442 910 385 891 316 873 S153 835 67 876Z" fill="${theme.accent}" opacity="${.90 * reveal}"/>
      <g transform="translate(477 ${776 + 3 * Math.sin(time * 3)}) scale(1.3)">${yuri(cream, theme.accent, percent, time)}</g>
    </g>`;
}

// The small semicircular notches cut into the paper, showing the actual footage through the edge.
const ticketWidth = 444;
const ticketPath = `M0 0H${ticketWidth}V294${'h-3a6 6 0 0 0 -12 0h-3'.repeat(24)}H0Z`;
function closing({ label, period, percent, time, theme }) {
  const settle = ease(time / .36);
  const size = Math.min(105, 490 / (label.length * .78 + 1));
  return `<g transform="translate(86 ${516 + 12 * (1 - settle)}) rotate(${-5 - 2 * (1 - settle)} 220 147)">
      <path d="${ticketPath}" transform="translate(3 6)" fill="#0c1823" opacity=".26"/>
      <path d="${ticketPath}" fill="url(#paper)"/>
      <path d="${ticketPath}" fill="url(#fibres)"/>
      <g fill="${theme.stamp}">
        <path d="M29 69H310 M29 123H415 M29 228H415" fill="none" stroke="${theme.stamp}" stroke-width="1.6" opacity=".82"/>
        <text x="30" y="107" font-size="31" font-weight="590">이번 주의 시간표</text>
        <text x="27" y="211" font-size="${size}" font-weight="720" letter-spacing="-4">${label}<tspan dx="5" font-size="${size * .73}">분</tspan></text>
        <text x="31" y="264" font-size="25" letter-spacing="2">${period}</text>
        <g transform="translate(330 12) scale(.84)">${yuri(theme.stamp, theme.accent, percent, time)}</g>
      </g>
    </g>
    <text x="70" y="936" font-size="35" font-weight="550">다음 주에도, 내 속도로.</text>`;
}

export function momentCardOpacity(kind, time) {
  const duration = kind === 'outro' ? OUTRO_SECONDS : INTRO_SECONDS;
  return (kind === 'outro' ? ease(time / .18) : 1) * clamp((duration - time) / .30);
}

export function momentCard({ theme = 'sage', kind = 'intro', percent = 0, minutes = 0, start = '', end = '', time = 1.65 } = {}) {
  const palette = momentThemes.find(item => item.id === theme) || momentThemes[0];
  const isOpening = kind !== 'outro';
  const opacity = momentCardOpacity(kind, time);
  const data = { theme: palette, label: number(minutes).toLocaleString('en-US'), period: [shortDate(start), shortDate(end)].filter(Boolean).join(' — '), percent: number(percent), time };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 720 1280">
    <defs>
      <clipPath id="ghost-mask"><path d="${silhouette}"/></clipPath>
      <linearGradient id="shade" x2="0" y2="1"><stop stop-color="${palette.bg}" stop-opacity=".55"/><stop offset=".2" stop-color="${palette.bg}" stop-opacity=".12"/><stop offset=".42" stop-color="#101d29" stop-opacity=".42"/><stop offset=".64" stop-color="#101d29" stop-opacity=".80"/><stop offset=".78" stop-color="${palette.bg}" stop-opacity=".80"/><stop offset="1" stop-color="${palette.bg}" stop-opacity=".46"/></linearGradient>
      <linearGradient id="paper" x2=".83" y2="1"><stop stop-color="#fff3d9"/><stop offset=".55" stop-color="#f3e8d4"/><stop offset="1" stop-color="#e8dac2"/></linearGradient>
      <pattern id="fibres" width="21" height="17" patternUnits="userSpaceOnUse"><path d="M2 4l2 -.4m8 8l3 1m4 -10l1 -.5M6 15l1 .3" fill="none" stroke="#92795a" stroke-width=".8" opacity=".18"/></pattern>
    </defs>
    <g opacity="${opacity}" font-family="Apple SD Gothic Neo,Malgun Gothic,Noto Sans CJK KR,Noto Sans KR,Arial,sans-serif" fill="${cream}">
      <rect width="720" height="1280" fill="url(#shade)"/>
      <text x="60" y="112" font-family="Arial,sans-serif" font-size="38" letter-spacing="-1" font-weight="650">moaon.</text>
      ${isOpening ? opening(data) : closing(data)}
    </g>
  </svg>`;
}
