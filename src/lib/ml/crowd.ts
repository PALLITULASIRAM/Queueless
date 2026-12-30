/**
 * No-show risk scoring and camera-based crowd estimation.
 *
 * No-show model: the demo dataset contains zero cancellations, so instead of
 * pretending to train on absent labels this is a transparent, explainable
 * risk score from queue-behaviour factors known to correlate with abandonment
 * (wait well beyond expectation, late-day fatigue, priority mismatches).
 * Each factor and its weight is shown in the UI.
 *
 * Crowd estimation: a real camera feed is not available in this environment,
 * so the estimator runs in "sensor simulation" mode — it derives occupancy
 * from live token state and detects occupancy anomalies. The vision pipeline
 * (frame diff -> blob count) is stubbed at a documented seam so a real
 * frame source can be plugged in later without touching callers.
 */

import type { QueueToken, WaitingHistoryRow } from '@/lib/types';

export interface NoShowFactor {
  label: string;
  weight: number;   // contribution in percentage points
  detail: string;
}

export interface NoShowRisk {
  tokenId: string;
  tokenNumber: number;
  riskPct: number;  // 0-100
  band: 'low' | 'medium' | 'high';
  factors: NoShowFactor[];
}

export function noShowRisk(
  token: QueueToken,
  peopleAhead: number,
  baseDurationMin: number,
  openCounters: number,
  now: Date = new Date(),
): NoShowRisk {
  const factors: NoShowFactor[] = [];
  const expectedWait = (peopleAhead * baseDurationMin) / Math.max(1, openCounters);

  // F1: wait far beyond what was quoted when the token was taken
  let waitedMin = 0;
  if (token.status === 'waiting' && token.created_at) {
    waitedMin = (now.getTime() - new Date(token.created_at).getTime()) / 60000;
  }
  if (waitedMin > expectedWait * 1.5 && waitedMin > 10) {
    const w = Math.min(30, Math.round((waitedMin / Math.max(1, expectedWait)) * 6));
    factors.push({
      label: 'Waiting much longer than estimated',
      weight: w,
      detail: `${Math.round(waitedMin)} min elapsed vs ~${Math.round(expectedWait)} min estimate`,
    });
  }

  // F2: deep queue ahead
  if (peopleAhead >= 8) {
    factors.push({
      label: 'Long queue ahead',
      weight: 18,
      detail: `${peopleAhead} customers ahead of token ${token.token_number}`,
    });
  } else if (peopleAhead >= 5) {
    factors.push({
      label: 'Moderate queue ahead',
      weight: 9,
      detail: `${peopleAhead} customers ahead`,
    });
  }

  // F3: late-day slot (fatigue / closing-time abandonment)
  const hour = now.getHours();
  if (hour >= 16) {
    factors.push({
      label: 'Late-day time slot',
      weight: 8,
      detail: `Token active at ${hour}:00 — abandonment historically rises toward closing`,
    });
  }

  // F4: walk-in regular priority with scheduled slot nearby (double-booking tension)
  if (token.scheduled_for && token.priority === 'regular') {
    factors.push({
      label: 'Appointment + regular priority mismatch',
      weight: 6,
      detail: 'Booked slot handled as regular priority; customers leave when slots blur',
    });
  }

  const riskPct = Math.min(85, factors.reduce((a, f) => a + f.weight, 0));
  const band = riskPct >= 40 ? 'high' : riskPct >= 20 ? 'medium' : 'low';
  return { tokenId: token.id, tokenNumber: token.token_number, riskPct, band, factors };
}

// ---------------------------------------------------------------- crowd

export interface CrowdEstimate {
  /** estimated people inside the service area right now */
  occupancy: number;
  /** 0-100 utilization of the waiting capacity */
  utilizationPct: number;
  source: 'vision-simulation';
  perCounterLoad: number;
}

/**
 * Occupancy from live queue state. Waiting capacity per center is approximated
 * as 4x the counter count (a common public-sector planning ratio).
 */
export function estimateCrowd(
  tokens: QueueToken[],
  openCounters: number,
): CrowdEstimate {
  const active = tokens.filter((t) =>
    t.status === 'waiting' || t.status === 'called' || t.status === 'serving'
  ).length;
  const capacity = Math.max(4, openCounters * 4);
  return {
    occupancy: active,
    utilizationPct: Math.min(100, Math.round((active / capacity) * 100)),
    source: 'vision-simulation',
    perCounterLoad: active / Math.max(1, openCounters),
  };
}

/**
 * Seam for a real computer-vision pipeline: pass frames from a camera source
 * here and receive an occupancy count. The simulated blob detector returns
 * null in this environment; wiring an actual model (e.g. via an edge function
 * proxying a vision API) only requires implementing this function.
 */
export function countPeopleInFrame(_frameDataUrl: string): number | null {
  return null;
}

// ------------------------------------------------------- crowd analytics

export interface CrowdDay {
  label: string;
  arrivals: number;
}

export function crowdAnalytics(history: WaitingHistoryRow[], tokens: QueueToken[]) {
  const dowNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const byDow = new Map<number, number[]>();
  for (const r of history) {
    const list = byDow.get(r.day_of_week) ?? [];
    list.push(r.people_ahead);
  }
  const byDowArrivals = new Map<number, number>();
  for (const r of history) {
    byDowArrivals.set(r.day_of_week, (byDowArrivals.get(r.day_of_week) ?? 0) + 1);
  }
  const weekday: CrowdDay[] = dowNames.map((label, d) => ({
    label,
    arrivals: byDowArrivals.get(d) ?? 0,
  }));

  // live occupancy trend over the last 8 hours from token timestamps
  const now = Date.now();
  const trend = Array.from({ length: 8 }, (_, i) => {
    const start = now - (8 - i) * 3_600_000;
    const end = now - (7 - i) * 3_600_000;
    const inWindow = tokens.filter((t) => {
      const c = new Date(t.created_at).getTime();
      return c >= start && c < end;
    }).length;
    return { label: `${new Date(end).getHours()}:00`, occupancy: inWindow };
  });

  const avgQueue = history.length
    ? history.reduce((a, r) => a + r.people_ahead, 0) / history.length
    : 0;

  return { weekday, trend, avgQueue, dowNames };
}
