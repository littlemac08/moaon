"use client";

import { Bot, Check, Layers3 } from "lucide-react";
import { useEffect, useRef } from "react";
import { agentNames, type Provider } from "../../lib/work-activity";
import dock from "./routine-picker.module.css";
import s from "./work-agent-picker.module.css";

type AgentFilter = Provider | "all";

export function WorkAgentPicker({ providers, value, onChange, progress }: {
  providers: Provider[];
  value: AgentFilter;
  onChange: (next: AgentFilter) => void;
  progress: number;
}) {
  const selectedButton = useRef<HTMLButtonElement>(null);
  const choices: AgentFilter[] = ["all", ...providers];
  const share = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0;
  const shareText = share > 0 && share < 1 ? "1% 미만" : Math.round(share) + "%";

  useEffect(() => {
    selectedButton.current?.focus({ preventScroll: true });
    selectedButton.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return <div className={dock.picker + " " + s.picker}>
    <p className={s.share}>주간 사용 시간 비중 <strong>{shareText}</strong></p>
    <ul className={dock.choices} aria-label="조회할 에이전트">
      {choices.map(agent => {
        const selected = value === agent;
        const Icon = agent === "all" ? Layers3 : Bot;
        return <li key={agent}>
          <button type="button" ref={selected ? selectedButton : undefined} className={dock.choice + " " + s.choice}
            aria-pressed={selected} onClick={() => onChange(agent)}>
            <span className={dock.icon + " " + s.icon}><Icon size={17} aria-hidden="true" /></span>
            <span className={dock.details}><strong>{agent === "all" ? "전체 에이전트" : agentNames[agent]}</strong></span>
            {selected && <Check size={17} className={dock.check} aria-hidden="true" />}
          </button>
        </li>;
      })}
    </ul>
    {providers.length === 0 && <p className={s.empty}>에이전트를 연결하면 여기에서 선택할 수 있어요.</p>}
  </div>;
}
