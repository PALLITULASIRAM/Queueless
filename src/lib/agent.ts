import type { QueueToken, Counter, ServiceCenter, WaitingHistoryRow } from '@/lib/types';

export interface AgentInsight {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  explanation: string;
  evidence: string[];
  action?: {
    label: string;
    kind: 'open_counter' | 'close_counter' | 'none';
    counterId?: string;
  };
}

export interface AgentContext {
  center: ServiceCenter;
  tokens: QueueToken[];     // today's tokens for the center
  counters: Counter[];      // counters for the center
  history: WaitingHistoryRow[]; // all history rows (already filtered client-side if needed)
}

export function runAgent(ctx: AgentContext): AgentInsight[] {
  const insights: AgentInsight[] = [];
  const { tokens, counters } = ctx;

  const waiting = tokens.filter((t) => t.status === 'waiting');
  const open = counters.filter((c) => c.is_open);
  const closed = counters.filter((c) => !c.is_open);
  const serving = tokens.filter((t) => t.status === 'called' || t.status === 'serving');

  // 1. Overloaded queue vs counters
  const loadPerCounter = waiting.length / Math.max(1, open.length);
  if (waiting.length >= 6 && loadPerCounter >= 3 && closed.length > 0) {
    const target = closed[0];
    insights.push({
      id: 'overloaded',
      severity: loadPerCounter >= 5 ? 'critical' : 'warning',
      title: `${waiting.length} waiting with only ${open.length} open ${open.length === 1 ? 'counter' : 'counters'}`,
      explanation:
        `Each open counter currently has about ${loadPerCounter.toFixed(1)} waiting customers. ` +
        `Opening one more counter would split the queue to roughly ` +
        `${(waiting.length / (open.length + 1)).toFixed(1)} per counter.`,
      evidence: [
        `${waiting.length} customers waiting right now`,
        `${open.length} of ${counters.length} counters open`,
        `Average historical wait at this center: ${avgWait(ctx.history).toFixed(0)} min`,
      ],
      action: {
        label: `Open ${target.name}`,
        kind: 'open_counter',
        counterId: target.id,
      },
    });
  }

  // 2. Long-running serving token (likely stuck or long service)
  for (const s of serving) {
    if (!s.called_at) continue;
    const mins = (Date.now() - new Date(s.called_at).getTime()) / 60000;
    const base = baseDurationOf(tokens, s);
    if (mins > Math.max(25, base * 2.5)) {
      insights.push({
        id: `stuck-${s.id}`,
        severity: 'warning',
        title: `Token ${s.token_number} has been at the counter for ${Math.round(mins)} min`,
        explanation:
          `This is about ${Math.round(mins / Math.max(1, base))}x the usual service time for this ` +
          `service category. Customers behind are accumulating delay.`,
        evidence: [
          `Called at ${new Date(s.called_at).toLocaleTimeString()}`,
          `Typical service for this category: ${base} min`,
          `${waiting.length} customers waiting behind`,
        ],
        action: { label: 'Review at the counter', kind: 'none' },
      });
    }
  }

  // 3. Idle queue: counters open but nobody waiting (cost signal)
  if (waiting.length === 0 && open.length > 1) {
    const target = open[open.length - 1];
    insights.push({
      id: 'idle',
      severity: 'info',
      title: 'Queue is empty while multiple counters are open',
      explanation:
        `${open.length} counters are staffed and open, but no customers are waiting. ` +
        `Closing one counter reallocates staff without affecting anyone's wait.`,
      evidence: [
        `${open.length} counters open`,
        `0 customers waiting`,
        `Peak historical load is ${peakHour(ctx.history) ?? 'n/a'}:00`,
      ],
      action: {
        label: `Close ${target.name}`,
        kind: 'close_counter',
        counterId: target.id,
      },
    });
  }

  // 4. Peak-hour pattern
  const peak = peakHour(ctx.history);
  const currentHour = new Date().getHours();
  if (peak != null && currentHour >= peak - 1 && currentHour <= peak + 1) {
    insights.push({
      id: 'peak',
      severity: 'info',
      title: `Peak period now (around ${peak}:00)`,
      explanation:
        `Historical data shows the busiest arrivals happen around ${peak}:00. ` +
        `Keeping all counters open during this window minimizes queue buildup.`,
      evidence: [
        `Current hour: ${currentHour}:00`,
        `${open.length} counters open, ${waiting.length} waiting`,
      ],
      action: { label: 'Monitor', kind: 'none' },
    });
  }

  // 5. Priority backlog
  const emergencyWaiting = waiting.filter((t) => t.priority === 'emergency');
  if (emergencyWaiting.length > 0) {
    insights.push({
      id: 'emergency',
      severity: 'critical',
      title: `${emergencyWaiting.length} emergency ${emergencyWaiting.length === 1 ? 'case' : 'cases'} waiting`,
      explanation:
        'Emergency-priority customers are still in the queue. They are served first automatically, ' +
        'but consider opening a dedicated counter if this recurs.',
      evidence: emergencyWaiting.map((t) => `Token ${t.token_number} (emergency)`),
      action: { label: 'Monitor', kind: 'none' },
    });
  }

  if (insights.length === 0) {
    insights.push({
      id: 'healthy',
      severity: 'info',
      title: 'Queue is healthy',
      explanation:
        `No action needed: ${open.length} open ${open.length === 1 ? 'counter' : 'counters'}, ` +
        `${waiting.length} waiting, and service times are within normal range.`,
      evidence: [`Load per counter: ${loadPerCounter.toFixed(1)}`],
      action: { label: 'Monitor', kind: 'none' },
    });
  }

  return insights;
}

function baseDurationOf(_tokens: QueueToken[], _token: QueueToken): number {
  // conservative default; per-service base durations live in the services table
  return 12;
}

function avgWait(history: WaitingHistoryRow[]): number {
  if (history.length === 0) return 0;
  return history.reduce((a, r) => a + r.wait_minutes, 0) / history.length;
}

function peakHour(history: WaitingHistoryRow[]): number | null {
  if (history.length === 0) return null;
  const byHour = new Map<number, number>();
  for (const r of history) {
    byHour.set(r.hour_of_day, (byHour.get(r.hour_of_day) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = -1;
  for (const [h, c] of byHour) {
    if (c > bestCount) { best = h; bestCount = c; }
  }
  return best;
}
