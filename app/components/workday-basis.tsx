"use client";

import { useEffect, useState } from "react";
import { defaultWorkdayFactor, formatElapsed, humanWorkdayMs } from "../../lib/work-activity";
import s from "./work-space.module.css";

const preferenceKey = "moaon-work-day-factor-v1";
const factors = [defaultWorkdayFactor, 5, 2, 1];

function savedFactor(value: string | null) {
  const factor = Number(value);
  return factors.includes(factor) ? factor : defaultWorkdayFactor;
}

export function useWorkdayFactor() {
  const [factor, setFactor] = useState(defaultWorkdayFactor);
  useEffect(() => {
    try { setFactor(savedFactor(localStorage.getItem(preferenceKey))); } catch { /* Storage is optional. */ }
    const sync = (event: StorageEvent) => {
      if (event.key === preferenceKey || event.key === null) setFactor(savedFactor(event.newValue));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function change(value: number) {
    if (!factors.includes(value)) return;
    setFactor(value);
    try { localStorage.setItem(preferenceKey, String(value)); } catch { /* Keep the selection for this visit. */ }
  }
  return [factor, change] as const;
}

export function WorkdayBasis({ factor, onChange }: { factor: number; onChange: (value: number) => void }) {
  const target = formatElapsed(Math.round(humanWorkdayMs / factor / 1000) * 1000);
  return <details className={s.workdayBasis}>
    <summary>환산 기준 <span>AI {target} ≈ 사람 8시간</span></summary>
    <div>
      <label>시간 환산 배율
        <select value={factor} onChange={event => onChange(Number(event.target.value))}>
          {factors.map(value => <option key={value} value={value}>{value}배{value === defaultWorkdayFactor ? " (GDPval 참고값)" : ""}</option>)}
        </select>
      </label>
      <p>AI 누적 시간에 선택한 배율을 곱해 사람의 하루 8시간과 비교해요. 같은 배율이 모든 에이전트에 적용돼요.</p>
      <p>OpenAI는 44개 직종의 정형 과제에서 GPT‑5.2 Thinking의 산출물 생성 속도를 전문가의 11배 초과로 추정했어요. 기본값은 11배예요. 실제 소요 시간은 모델, 업무, 검수 과정에 따라 달라져요. <a href="https://openai.com/index/introducing-gpt-5-2/" target="_blank" rel="noopener noreferrer">OpenAI 평가 결과</a></p>
    </div>
  </details>;
}
