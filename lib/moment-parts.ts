// Match the trimmer's 0.1-second steps. Covers share the source footage.
const CLIP_BUDGET = 600;
const MAX_PER_CLIP = 60;

type Source = {
  routineId: string | null;
  duration: number;
  start: number;
  end: number;
};

// Give each recipient the same share until it fills, then distribute the rest.
// The entire budget is only 600 ticks, so ties can be settled in display order.
function shareTicks(capacities: readonly number[], budget: number): number[] {
  const shares = capacities.map(() => 0);
  let remaining = Math.min(budget, capacities.reduce((total, capacity) => total + capacity, 0));
  while (remaining > 0) {
    for (let index = 0; index < capacities.length && remaining > 0; index++) {
      if (shares[index] < capacities[index]) {
        shares[index]++;
        remaining--;
      }
    }
  }
  return shares;
}

function capacityTicks(clip: Source): number {
  if (!Number.isFinite(clip.duration) || clip.duration < 0.1) {
    throw new RangeError('0.1초 이상인 영상을 선택해주세요.');
  }
  return Math.min(MAX_PER_CLIP, Math.floor(clip.duration * 10));
}

function centerClip<T extends Source>(clip: T, lengthTicks: number): T {
  const startTick = Math.floor((Math.floor(clip.duration * 10) - lengthTicks) / 2);
  return { ...clip, start: startTick / 10, end: (startTick + lengthTicks) / 10 };
}

export function arrangeMomentParts<T extends Source>(
  clips: readonly T[],
  routineOrder: readonly (string | null)[],
): T[] {
  if (clips.length > 12) throw new RangeError('영상은 최대 12개까지 사용할 수 있어요.');
  const groups = new Map<string | null, T[]>();
  for (const id of routineOrder) groups.set(id, []);
  for (const clip of clips) {
    if (!groups.has(clip.routineId)) groups.set(clip.routineId, []);
    groups.get(clip.routineId)!.push(clip);
  }

  const parts = Array.from(groups.values()).filter(group => group.length > 0).map(sources => {
    const capacities = sources.map(capacityTicks);
    return { sources, capacities, capacity: capacities.reduce((total, ticks) => total + ticks, 0) };
  });
  const partBudgets = shareTicks(parts.map(part => part.capacity), CLIP_BUDGET);
  return parts.flatMap(({ sources, capacities }, index) => {
    const lengths = shareTicks(capacities, partBudgets[index]);
    return sources.map((clip, i) => centerClip(clip, lengths[i]));
  });
}

export function addMomentSources<T extends Source>(existing: readonly T[], added: readonly T[]): T[] {
  if (existing.length + added.length > 12) throw new RangeError('영상은 최대 12개까지 사용할 수 있어요.');
  const capacities = added.map(capacityTicks);
  const usedSeconds = existing.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);
  const remaining = Math.floor(CLIP_BUDGET - usedSeconds * 10 + 1e-8);
  // If even minimum-length cuts won't fit, let the editor show the overage.
  const lengths = remaining >= added.length ? shareTicks(capacities, remaining) : capacities;
  const result = [...existing];
  for (const [index, clip] of added.entries()) {
    const last = result.map(cut => cut.routineId).lastIndexOf(clip.routineId);
    const position = last < 0 ? result.length : last + 1;
    result.splice(position, 0, centerClip(clip, lengths[index]));
  }
  return result;
}
