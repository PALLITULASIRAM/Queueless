import type { QueueToken, Counter, ServiceCategory, AppUser } from '@/lib/types';

export interface CounterLane {
  counter: Counter;
  staff: AppUser | null;
  serving: QueueToken | null;
  servingMinutes: number | null; // minutes since called
  assigned: QueueToken[];       // waiting tokens simulated/queued to this counter
  load: number;                 // assigned.length for open counters
  state: 'overloaded' | 'busy' | 'normal' | 'idle' | 'closed';
  predictedWaitMin: number;     // wait for the last assigned token
}

export interface FloorState {
  lanes: CounterLane[];
  unassigned: QueueToken[];     // waiting tokens when no counters are open
  openCount: number;
  waiting: number;
  overloadedCount: number;
  idleCount: number;
  avgPredictedWait: number;
}

export interface SimResult {
  baseline: FloorState;
  simulated: FloorState;
  openedCounter: Counter;
  avgWaitBefore: number;
  avgWaitAfter: number;
  improvementPct: number;
}

const PRIORITY_RANK: Record<string, number> = {
  emergency: 1, disability: 2, elderly: 3, appointment: 4, regular: 5,
};

export function sortQueue(tokens: QueueToken[]): QueueToken[] {
  return [...tokens].sort(
    (a, b) =>
      (PRIORITY_RANK[a.priority] ?? 5) - (PRIORITY_RANK[b.priority] ?? 5) ||
      a.created_at.localeCompare(b.created_at)
  );
}

function baseOf(token: QueueToken, services: ServiceCategory[]): number {
  return services.find((s) => s.id === token.service_id)?.base_duration_min ?? 10;
}

/**
 * Distributes the waiting queue across open counters the way the real system
 * serves it: tokens are taken in priority order and handed to whichever open
 * counter has the least accumulated work. Predicted wait per counter is the
 * accumulated work before its last assigned token.
 */
function buildFloor(
  counters: Counter[],
  tokens: QueueToken[],
  services: ServiceCategory[],
  staff: AppUser[],
  now: number
): FloorState {
  const waiting = sortQueue(tokens.filter((t) => t.status === 'waiting'));
  const open = counters.filter((c) => c.is_open);
  const work = new Map<string, number>(open.map((c) => [c.id, 0]));
  const assigned = new Map<string, QueueToken[]>(open.map((c) => [c.id, []]));

  const unassigned: QueueToken[] = [];
  for (const t of waiting) {
    if (open.length === 0) { unassigned.push(t); continue; }
    // least-work counter wins
    let target = open[0];
    let min = Infinity;
    for (const c of open) {
      const w = work.get(c.id) ?? 0;
      if (w < min) { min = w; target = c; }
    }
    assigned.get(target.id)!.push(t);
    work.set(target.id, (work.get(target.id) ?? 0) + baseOf(t, services));
  }

  const lanes: CounterLane[] = counters.map((counter) => {
    const serving = tokens.find(
      (t) => t.counter_id === counter.id && (t.status === 'called' || t.status === 'serving')
    ) ?? null;
    const queue = assigned.get(counter.id) ?? [];
    const accumulated = work.get(counter.id) ?? 0;
    const lastWait = queue.length
      ? accumulated - baseOf(queue[queue.length - 1], services)
      : 0;

    let state: CounterLane['state'] = 'normal';
    if (!counter.is_open) state = 'closed';
    else if (queue.length >= 5) state = 'overloaded';
    else if (queue.length === 0 && !serving) state = 'idle';
    else if (serving || queue.length > 0) state = 'busy';

    return {
      counter,
      staff: staff.find((u) => u.id === counter.assigned_staff) ?? null,
      serving,
      servingMinutes: serving?.called_at
        ? Math.max(0, Math.round((now - new Date(serving.called_at).getTime()) / 60000))
        : null,
      assigned: queue,
      load: queue.length,
      state,
      predictedWaitMin: Math.round(lastWait),
    };
  });

  const waits = lanes.filter((l) => l.counter.is_open).map((l) => l.predictedWaitMin);

  return {
    lanes,
    unassigned,
    openCount: open.length,
    waiting: waiting.length,
    overloadedCount: lanes.filter((l) => l.state === 'overloaded').length,
    idleCount: lanes.filter((l) => l.state === 'idle').length,
    avgPredictedWait: waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : 0,
  };
}

export function computeFloor(args: {
  counters: Counter[];
  tokens: QueueToken[];
  services: ServiceCategory[];
  staff: AppUser[];
}): FloorState {
  return buildFloor(args.counters, args.tokens, args.services, args.staff, Date.now());
}

/** "What happens if another counter opens" — compares before/after floors. */
export function simulateOpenCounter(args: {
  counters: Counter[];
  tokens: QueueToken[];
  services: ServiceCategory[];
  staff: AppUser[];
  counterId: string;
}): SimResult | null {
  const target = args.counters.find((c) => c.id === args.counterId);
  if (!target || target.is_open) return null;

  const baseline = buildFloor(args.counters, args.tokens, args.services, args.staff, Date.now());
  const simulatedCounters = args.counters.map((c) =>
    c.id === args.counterId ? { ...c, is_open: true } : c
  );
  const simulated = buildFloor(simulatedCounters, args.tokens, args.services, args.staff, Date.now());

  const before = baseline.avgPredictedWait;
  const after = simulated.avgPredictedWait;
  const improvementPct = before > 0 ? Math.round(((before - after) / before) * 100) : 0;

  return { baseline, simulated, openedCounter: target, avgWaitBefore: before, avgWaitAfter: after, improvementPct };
}
