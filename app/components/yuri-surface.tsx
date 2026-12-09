"use client";

import { A2uiSurface, createComponentImplementation, type ReactCatalogComponent } from "@a2ui/react";
import { Catalog, type ResolvedChildRef, type SurfaceModel } from "@a2ui/web_core";
import { MessageProcessor } from "@a2ui/web_core/processing";
import { CommonSchemas } from "@a2ui/web_core/v1_0";
import { ArrowRight } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { YuriWater } from "./yuri-water";
import styles from "./yuri-surface.module.css";

export type YuriCard = {
  title: string;
  body?: string;
  days?: { label: string; value: number; detail: string; active?: boolean; actionId?: string }[];
  actions?: { id: string; label: string }[];
};

function renderChildren(children: (string | ResolvedChildRef)[], buildChild: (id: string, basePath?: string) => ReactNode) {
  return children.map(child => typeof child === "string" ? buildChild(child) : buildChild(child.id, child.basePath));
}

const briefing = createComponentImplementation({
  name: "YuriBriefing",
  schema: z.object({
    title: CommonSchemas.DynamicString,
    body: CommonSchemas.DynamicString,
    week: CommonSchemas.ComponentId,
    actions: CommonSchemas.ChildList,
  }),
}, ({ props, buildChild }) => <div className={styles.card}>
  <h3 className={styles.title}>{props.title}</h3>
  {props.body && <p className={styles.body}>{props.body}</p>}
  {buildChild(props.week)}
  {props.actions.length > 0 && <div className={styles.actions}>{renderChildren(props.actions, buildChild)}</div>}
</div>);

const week = createComponentImplementation({
  name: "YuriWeek",
  schema: z.object({ days: CommonSchemas.ChildList }),
}, ({ props, buildChild }) => props.days.length > 0
  ? <div role="list" aria-label="요일별 기록" className={styles.week}>{renderChildren(props.days, buildChild)}</div>
  : null);

const day = createComponentImplementation({
  name: "YuriDay",
  schema: z.object({
    label: CommonSchemas.DynamicString,
    detail: CommonSchemas.DynamicString,
    fill: CommonSchemas.DynamicNumber,
    active: CommonSchemas.DynamicBoolean,
    actionId: CommonSchemas.DynamicString,
    action: CommonSchemas.Action,
  }),
}, ({ props }) => {
  const content = <>
    <span>{props.label}</span>
    <YuriWater progress={props.fill} className={styles.ghost} appIcon outlined />
    <small>{props.detail}</small>
  </>;
  if (props.actionId) return <div role="listitem">
    <button type="button" className={styles.day} data-active={props.active || undefined}
      aria-label={props.label + "요일 작업 보기"} aria-description={props.detail}
      onClick={() => { if (typeof props.action === "function") void props.action(); }}>{content}</button>
  </div>;
  return <div role="listitem" aria-label={props.label + "요일 · " + props.detail}
    className={styles.day} data-active={props.active || undefined}>{content}</div>;
});

const button = createComponentImplementation({
  name: "YuriAction",
  schema: z.object({ label: CommonSchemas.DynamicString, action: CommonSchemas.Action }),
}, ({ props }) => <button className={styles.action} type="button" onClick={() => { if (typeof props.action === "function") void props.action(); }}>
  {props.label}<ArrowRight size={14} aria-hidden="true" />
</button>);

// This catalog URI identifies the local implementations. The renderer never fetches it.
const catalog = new Catalog<ReactCatalogComponent>("urn:moaon:yuri:1", "1.0", [briefing, week, day, button]);
const surfaceId = "briefing";
const version = "1.0" as const;
const bind = (path: string) => ({ "@path": path });
const components = [
  { id: "root", component: "YuriBriefing", title: bind("/title"), body: bind("/body"), week: "week",
    actions: { componentId: "action", path: "/actions" } },
  { id: "week", component: "YuriWeek", days: { componentId: "day", path: "/days" } },
  { id: "day", component: "YuriDay", label: bind("label"), detail: bind("detail"), fill: bind("fill"), active: bind("active"),
    actionId: bind("actionId"), action: { event: { name: "select", context: { id: bind("actionId") } } } },
  { id: "action", component: "YuriAction", label: bind("label"),
    action: { event: { name: "select", context: { id: bind("id") } } } },
];

function cardData(card: YuriCard) {
  const days = card.days ?? [];
  const peak = Math.max(0, ...days.map(day => day.value));
  return {
    title: card.title,
    body: card.body ?? "",
    actions: card.actions ?? [],
    days: days.map(day => ({
      label: day.label, detail: day.detail, active: day.active ?? false, actionId: day.actionId ?? "",
      fill: peak > 0 ? 100 * day.value / peak : 0,
    })),
  };
}

export function YuriSurface({ card, onAction, tone = "life" }: {
  card: YuriCard; onAction: (id: string) => void; tone?: "life" | "work" | "home";
}) {
  const [surface, setSurface] = useState<SurfaceModel<ReactCatalogComponent>>();
  const processor = useRef<MessageProcessor<ReactCatalogComponent> | null>(null);
  const latest = useRef({ card, onAction });
  useLayoutEffect(() => { latest.current = { card, onAction }; }, [card, onAction]);

  useLayoutEffect(() => {
    const instance = new MessageProcessor([catalog], event => {
      const { id } = event.context;
      const { card, onAction } = latest.current;
      if (event.name !== "select" || typeof id !== "string" || !id) return;
      if (card.actions?.some(action => action.id === id) || card.days?.some(day => day.actionId === id)) onAction(id);
    });
    instance.processMessages([
      { version, createSurface: { surfaceId, catalogId: catalog.id } },
      { version, updateComponents: { surfaceId, components } },
    ]);
    processor.current = instance;
    setSurface(instance.getSurface(surfaceId));
    return () => { processor.current = null; instance.dispose(); };
  }, []);

  // Callers refresh timers frequently. Publish data only when the visible answer changes.
  const signature = JSON.stringify(card);
  useLayoutEffect(() => {
    processor.current?.processMessages({
      version, updateDataModel: { surfaceId, path: "/", value: cardData(latest.current.card) },
    });
  }, [signature]);

  return <div className={styles.surface} data-tone={tone} data-yuri-surface="">
    {surface ? <A2uiSurface surface={surface} /> : <div className={styles.card}>
      <h3 className={styles.title}>{card.title}</h3>
      {card.body && <p className={styles.body}>{card.body}</p>}
    </div>}
  </div>;
}
