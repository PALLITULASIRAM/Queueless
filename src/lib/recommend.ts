import type { ServiceCenter, ServiceCategory, QueueToken, Counter } from '@/lib/types';

export interface Recommendation {
  center: ServiceCenter;
  service: ServiceCategory | null;
  waiting: number;
  openCounters: number;
  distanceKm: number | null;
  distanceKnown: boolean;
  predictedWaitMin: number;
  lower: number;
  upper: number;
  score: number; // 0-100, higher is better
  reasons: string[];
}

export interface RecoInput {
  centers: ServiceCenter[];
  services: ServiceCategory[]; // services with the chosen name, across all centers
  tokens: QueueToken[];        // today's tokens across all centers
  counters: Counter[];         // all counters
  userPos: { lat: number; lng: number } | null;
  predict: (input: {
    peopleAhead: number; activeCounters: number;
    hourOfDay: number; dayOfWeek: number; baseDuration: number;
  }) => { minutes: number; lower: number; upper: number };
  now?: Date;
}

/** Approximate coordinates per city when a center has no exact lat/lng stored. */
export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Springfield: { lat: 39.7817, lng: -89.6501 },
  Shelbyville: { lat: 39.4061, lng: -88.7903 },
};

/** Resolve a center's position: exact coordinates if stored, else its city anchor. */
export function centerPosition(c: { lat: number | null; lng: number | null; city: string }): { lat: number; lng: number } | null {
  if (c.lat != null && c.lng != null) return { lat: c.lat, lng: c.lng };
  return CITY_COORDS[c.city] ?? null;
}

/** Great-circle distance in km between two coordinates (Haversine). */
export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function recommend(input: RecoInput): Recommendation[] {
  const now = input.now ?? new Date();
  const hour = now.getHours();
  const dow = now.getDay();

  const waitingByCenter = new Map<string, number>();
  for (const t of input.tokens) {
    if (t.status !== 'waiting') continue;
    waitingByCenter.set(t.center_id, (waitingByCenter.get(t.center_id) ?? 0) + 1);
  }

  return input.centers
    .map((center) => {
      const waiting = waitingByCenter.get(center.id) ?? 0;
      const countersHere = input.counters.filter((c) => c.center_id === center.id);
      const open = countersHere.filter((c) => c.is_open).length;
      const service = input.services.find((s) => s.center_id === center.id) ?? null;
      const base = service?.base_duration_min ?? 10;

      const p = input.predict({
        peopleAhead: waiting,
        activeCounters: Math.max(1, open),
        hourOfDay: hour,
        dayOfWeek: dow,
        baseDuration: base,
      });

      const centerPos = centerPosition(center);
      const distance =
        input.userPos && centerPos ? distanceKm(input.userPos, centerPos) : null;
      const effectiveDistance =
        distance ?? (centerPos ? 1.5 : null); // fallback: same-city nominal distance

      // ---- scoring: wait 50%, distance 30%, counter capacity 20% ----
      const waitScore = Math.max(0, 100 - p.minutes * 2);
      const counterScore = Math.min(100, open * 25);
      const distScore = effectiveDistance == null
        ? 50
        : Math.max(0, 100 - effectiveDistance * 6);
      const score = Math.round(
        waitScore * 0.5 + distScore * 0.3 + counterScore * 0.2
      );

      const reasons: string[] = [];
      reasons.push(
        p.minutes < 15 ? `short wait (~${p.minutes} min)`
        : p.minutes < 35 ? `moderate wait (~${p.minutes} min)`
        : `long wait (~${p.minutes} min)`
      );
      reasons.push(open > 1 ? `${open} counters open`
        : open === 1 ? 'only 1 counter open'
        : 'no counters open right now');
      if (distance != null) {
        reasons.push(
          distance < 2 ? `very close (${distance.toFixed(1)} km)`
          : distance < 8 ? `${distance.toFixed(1)} km away`
          : `${Math.round(distance)} km away`
        );
      }
      if (waiting === 0) reasons.push('no queue right now');

      return {
        center, service, waiting, openCounters: open,
        distanceKm: distance,
        distanceKnown: distance != null,
        predictedWaitMin: p.minutes,
        lower: p.lower, upper: p.upper, score, reasons,
      } satisfies Recommendation;
    })
    .sort((a, b) => b.score - a.score);
}
