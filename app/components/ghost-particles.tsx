"use client";

import { useState, type CSSProperties } from "react";
import effects from "./calendar-ghost.module.css";

type Mood = "life" | "work" | "balanced";
const travelSeconds = { work: 1.9, life: 2.5, balanced: 3.3 };

function nextFlight(mood: Mood, seed: number, previousLane?: number) {
  const sample = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Four open spaces around the silhouette: above the hands and beside the waist.
  const lane = previousLane === undefined ? Math.floor(sample() * 4) : (previousLane + 1 + Math.floor(sample() * 3)) % 4;
  const upper = lane < 2;
  const right = lane % 2 === 1;
  const margin = (upper ? 17 : 15) + sample() * 5;
  const x = right ? 100 - margin : margin;
  const y = (upper ? 24 : 67) + sample() * 8;
  const inward = right ? -1 : 1;
  const lift = (mood === "work" ? 20 : 14) + sample() * 8;
  const bend = inward * (mood === "life" ? 5 + sample() * 4 : -2 - sample() * 2);
  const endX = inward * (upper ? 2 + sample() * 8 : sample() * 4);
  const seconds = travelSeconds[mood] + sample() * .9;
  const delay = previousLane === undefined ? -seconds * (.2 + sample() * .4) : .25 + sample() * 1.1;
  const size = .8 + sample() * .3;
  const style = {
    "--travel-time": `${seconds}s`, "--travel-delay": `${delay}s`,
    "--bend-x": `${bend}px`, "--bend-y": `${-lift * .45}px`,
    "--end-x": `${endX}px`, "--end-y": `${-lift}px`,
    "--tilt": `${inward * (6 + sample() * 14)}deg`,
  } as CSSProperties;
  return { seed, lane, x, y, size, style };
}

export function GhostParticles({ mood, date }: { mood: Mood; date: string }) {
  const [flight, setFlight] = useState(() => nextFlight(mood, Math.imul(Date.parse(date) / 86_400_000, 2654435761)));
  return <g transform={`translate(${flight.x} ${flight.y})`} pointerEvents="none" data-particle={mood}>
    <g key={flight.seed} className={effects.traveler} style={flight.style}
      onAnimationEnd={event => {
        if (event.target === event.currentTarget) setFlight(last => nextFlight(mood, last.seed, last.lane));
      }}>
      <g transform={`scale(${flight.size})`}>
        {mood === "work" && <g fill="#c45e62">
          <path className={effects.flame} fillRule="evenodd" d="M-1 9C-7 9 -10 4 -9 0C-8.4 -3.4 -6.3 -6.6 -4.3 -8.6C-5 -5.2 -4 -3.6 -2.8 -2.6C-2.5 -7.8 5.4 -10.2 2.5 -16C10 -12 9 -6.7 7.1 -2.7C6.4 -.9 8.6 1.3 7.3 4.1C5.9 7.5 2.9 9 -1 9ZM-1 5.8C2.2 6.5 4.4 3.7 3.3 1.3C2.8 .2 2.5 -1.1 3.1 -2.7C.5 -.8 -2.1 .8 -2.8 3C-3.2 4.3 -2.4 5.5 -1 5.8Z" />
          <path className={effects.cinder} d="M-5 -10Q-7.2 -13.5 -3.4 -17Q-1.6 -13.6 -5 -10Z" />
        </g>}
        {mood === "life" && <g className={effects.glint} fill="#c39748">
          <path d="M0 -7Q1 -1.5 6 0Q1 1.5 0 7Q-1 1.5 -6 0Q-1 -1.5 0 -7Z" />
          <circle cx="-5" cy="7" r="1.8" />
        </g>}
        {mood === "balanced" && <g fill="#74a88a">
          <path fillRule="evenodd" d="M-5 5Q-7 -3 6 -7Q9 3 -5 5ZM-3 3Q-.8 -.6 3 -2Q.5 .8 -3 3Z" />
          <circle cx="-6" cy="9" r="1.6" />
        </g>}
      </g>
    </g>
  </g>;
}
