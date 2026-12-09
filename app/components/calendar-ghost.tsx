"use client";

import { useId, type ReactNode } from "react";
import type { DayBalance } from "./home-briefing";
import { YuriWaterSurface } from "./yuri-water";
import { GhostParticles } from "./ghost-particles";

const outline = "M24 44C24 39 23 36 24 31C25 17 35 10 50 10C65 10 75 17 76 31C77 36 76 39 76 44C76 49 81 42 84 39C90 33 96 39 91 46C88 52 80 56 79 62C78 69 83 77 80 82C77 88 71 83 67 82C62 80 59 89 50 89C41 89 38 80 33 82C29 83 23 88 20 82C17 77 22 69 21 62C20 56 12 52 9 46C4 39 10 33 16 39C19 42 24 49 24 44Z";

type BalanceGhostProps = {
  date: string;
  balance: DayBalance;
  lifeMs: number | null;
  workMs: number | null;
  peakMs: number;
  partialWork: boolean;
  className: string;
};

const bubbleOrigins = { body: [34, 58], left: [29, 39], right: [53, 63] };

function BalanceGhostFace({ balance }: { balance: DayBalance }) {
  if (balance === "work") return <g fill="currentColor">
    <ellipse cx="39" cy="40" rx="3.1" ry="3.7" /><ellipse cx="61" cy="40" rx="3.1" ry="3.7" />
    <g fill="none" stroke="currentColor" strokeLinecap="round">
      <path d="M34 32.5Q37 32.5 40 34.5M60 34.5Q63 32.5 66 32.5" strokeWidth="2.5" />
      <path d="M44 51Q46.5 55 50 51.5Q53.5 55 56 51" strokeWidth="3" />
    </g>
    <g opacity=".28">
      <ellipse cx="31" cy="47" rx="4" ry="2" /><ellipse cx="69" cy="47" rx="4" ry="2" />
    </g>
  </g>;
  if (balance === "balanced") return <g fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
    <path d="M32 35Q37 42 43 36M57 36Q63 42 68 35" />
    <path d="M43 50Q50 56 57 50" />
  </g>;
  return <g fill="currentColor">
    <circle cx="39" cy="37" r="3.2" /><circle cx="61" cy="37" r="3.2" />
    <path d="M41 49Q50 58 59 49" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </g>;
}

type CharacterProps = {
  balance: DayBalance;
  className: string;
  children: ReactNode;
  definitions?: ReactNode;
  particles?: ReactNode;
};

function BalanceGhostCharacter({ balance, className, children, definitions, particles }: CharacterProps) {
  const id = `balance-yuri-${useId().replace(/:/g, "")}`;
  const horns = "M30 23C23 20 19 10 22 -4C25 4 30 9 39 13Z";
  return <svg className={className} data-balance={balance} viewBox="3 -12 94 106" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id={id}><path d={outline} /></clipPath>
      {definitions}
    </defs>
    {particles}
    {balance === "life" && <g>
      <ellipse cx="50" cy="-2" rx="19" ry="4.6" fill="none" stroke="#f3cd68" strokeWidth="8" opacity=".24" />
      <ellipse cx="50" cy="-2" rx="19" ry="4.6" fill="#fff9d9" stroke="#a37828" strokeWidth="3.4" />
    </g>}
    {balance === "work" && <g fill="#d96965" stroke="#96504e" strokeWidth="2.8" strokeLinejoin="round">
      <path d={horns} /><path d={horns} transform="translate(100) scale(-1 1)" />
    </g>}
    <g clipPath={`url(#${id})`}>
      <rect width="100" height="100" fill="var(--ghost-body)" />
      {children}
    </g>
    <path d={outline} fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinejoin="round" />
    <BalanceGhostFace balance={balance} />
  </svg>;
}

export function WeeklyDockGhost({ balance, progress, className }: {
  balance: DayBalance; progress: number; className: string;
}) {
  const value = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0;
  return <BalanceGhostCharacter balance={balance} className={className}>
    <YuriWaterSurface level={84 - value * .9} color="var(--dock-water)" />
  </BalanceGhostCharacter>;
}

export function DailyBalanceGhost({ date, balance, lifeMs, workMs, peakMs, partialWork, className }: BalanceGhostProps) {
  const id = `daily-yuri-${useId().replace(/:/g, "")}`;
  const split = balance === "mixed" || balance === "unknown";
  const hatch = `url(#${id}-unknown)`;
  function water(ms: number | null, color: string, area: keyof typeof bubbleOrigins = "body") {
    if (ms === 0) return null;
    if (ms === null) return <rect width="100" height="100" fill={hatch} />;
    if (ms >= peakMs) return <>
      <rect width="100" height="100" fill={color} />
      <g data-water-bubbles="" fill="#fff" fillOpacity=".23" stroke="#fff" strokeWidth="1.7">
        {bubbleOrigins[area].map(x => <g key={x} transform={`translate(${x} 0)`}>
          <circle cx="0" cy="85" r="3.2" />
          <circle cx="7" cy="87" r="2.1" />
          <circle cx="2" cy="89" r="2.6" />
        </g>)}
      </g>
    </>;
    const level = 89 - Math.max(5, 79 * ms / peakMs);
    return <YuriWaterSurface level={level} color={color} />;
  }
  return <BalanceGhostCharacter balance={balance} className={className}
    particles={(balance === "life" || balance === "work" || balance === "balanced") &&
      <GhostParticles key={date + balance} date={date} mood={balance} />}
    definitions={<>
      {split && <clipPath id={id + "-life"} clipPathUnits="userSpaceOnUse">
        <path d="M50 0Q54 14 50 28T50 56T50 84T50 112H0V0Z" />
      </clipPath>}
      {balance === "unknown" && <pattern id={id + "-unknown"} width="10" height="10" patternUnits="userSpaceOnUse">
        <path d="M-2 2L2 -2 M0 10L10 0 M8 12L12 8" stroke="#b1becd" strokeWidth="1.8" />
      </pattern>}
    </>}>
    {split ? <>
      {water(workMs, "var(--work-fill)", "right")}
      {partialWork && <rect width="100" height="100" fill={hatch} />}
      <g clipPath={`url(#${id}-life)`}>
        <rect width="100" height="100" fill="var(--ghost-body)" />
        {water(lifeMs, "var(--life-fill)", "left")}
      </g>
    </> : balance !== "empty" && water(Math.max(lifeMs ?? 0, workMs ?? 0), "var(--ghost-fill)")}
  </BalanceGhostCharacter>;
}

export function CalendarGhost({ progress }: { progress: number }) {
  const id = `calendar-yuri-${useId().replace(/:/g, "")}`;
  const value = Math.max(0, Math.min(100, progress));
  return (
    <svg className="calendar-date-ghost" viewBox="0 0 100 100" aria-hidden="true">
      <defs><clipPath id={id}><path d={outline} /></clipPath></defs>
      <path d={outline} fill="#f7faff" />
      <g clipPath={`url(#${id})`}>
        <g className="yuri-water-level" style={{ "--wave-y": `${80 - value * .74}px` } as React.CSSProperties}>
          <path className="yuri-wave yuri-wave-front" d="M-100 0 C-75 5 -75 -5 -50 0 S-25 5 0 0 S25 -5 50 0 S75 5 100 0 S125 -5 150 0 S175 5 200 0 V120 H-100 Z" />
        </g>
      </g>
      <path d={outline} fill="none" stroke="#648bc0" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}
