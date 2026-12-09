import type { MouseEvent } from "react";
import { parseWorkTaskRoute } from "./work-activity";

// Each link records its predecessor on the new history entry. Reloading a deep
// link or moving forward in browser history doesn't invent a previous screen.
function changeRoute(target: string, replace: boolean) {
  if (!target.startsWith("#") || target === window.location.hash) return;
  const oldURL = window.location.href;
  const from = replace ? null : window.location.hash || "#home";
  const state = { moaonReturn: { route: target, from } };
  if (replace) window.history.replaceState(state, "", target);
  else window.history.pushState(state, "", target);
  // pushState and replaceState do not emit the hashchange used by the app.
  window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL: window.location.href }));
}

export function navigateAppRoute(target: string) {
  changeRoute(target, false);
}

export function followAppLink(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  navigateAppRoute(event.currentTarget.hash);
}

export function previousAppRoute(): string | null {
  const entry = window.history.state?.moaonReturn;
  if (entry?.route !== window.location.hash || typeof entry.from !== "string" || !entry.from.startsWith("#") ||
      entry.from === entry.route || window.history.length < 2) return null;
  return entry.from;
}

function parentRoute(hash: string) {
  const task = parseWorkTaskRoute(hash);
  if (task?.chatKey) return task.taskDay ? "#work/tasks/" + task.taskDay : "#work/tasks";
  if (task?.taskDay) return "#work/tasks";
  if (task || hash === "#work/agents") return "#work";
  if (hash.startsWith("#life/") || hash.startsWith("#routine/")) return "#life";
  return "#home";
}

export function backWithinApp() {
  if (previousAppRoute()) window.history.back();
  else changeRoute(parentRoute(window.location.hash), true);
}
