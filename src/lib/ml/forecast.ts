/**
 * Time-series forecasting for hourly arrivals.
 *
 * Decomposes the hourly arrival series into a weekly-seasonal profile
 * (average arrivals per hour-of-day) and a level+trend component fitted with
 * Holt's double exponential smoothing over daily totals. Produces a 24-hour
 * forecast with prediction bands derived from residual standard deviation.
 * Pure functions, no dependencies.
 */

export interface HourlyPoint {
  hour: string;         // "14:00"
  actual: number | null;
  forecast: number | null;
  lower: number | null;
  upper: number | null;
}

export interface ForecastResult {
  series: HourlyPoint[];
  peakHour: number;
  peakValue: number;
  totalTomorrow: number;
  method: 'holt-seasonal' | 'profile-average';
  dataPoints: number;
}

interface Timestamped { created_at: string }

/**
 * Build an hourly arrival forecast from historical token timestamps.
 * @param records timestamps of arrivals (any rows with created_at)
 * @param historyHours how many past hours of actuals to plot alongside
 */
export function forecastArrivals(
  records: Timestamped[],
  historyHours = 24,
  now: Date = new Date(),
): ForecastResult {
  // Bucket arrivals into hour slots (ms epoch / 3600s)
  const HOUR = 3_600_000;
  const countsByHourSlot = new Map<number, number>();
  for (const r of records) {
    const slot = Math.floor(new Date(r.created_at).getTime() / HOUR);
    countsByHourSlot.set(slot, (countsByHourSlot.get(slot) ?? 0) + 1);
  }

  // Seasonal profile: average arrivals for each hour-of-day across all days
  const profile = new Array<number>(24).fill(0);
  const profileDays = new Array<number>(24).fill(0);
  for (const [slot, count] of countsByHourSlot) {
    const hod = ((slot % 24) + 24) % 24;
    profile[hod] += count;
    profileDays[hod] += 1;
  }
  for (let h = 0; h < 24; h++) {
    profile[h] = profileDays[h] > 0 ? profile[h] / profileDays[h] : 0;
  }

  // Daily totals -> Holt level+trend
  const dayTotals = new Map<number, number>();
  for (const [slot, count] of countsByHourSlot) {
    const day = Math.floor(slot / 24);
    dayTotals.set(day, (dayTotals.get(day) ?? 0) + count);
  }
  const days = [...dayTotals.keys()].sort((a, b) => a - b);
  let level = dayTotals.get(days[0] ?? 0) ?? 0;
  let trend = 0;
  const ALPHA = 0.4, BETA = 0.2;
  for (let i = 1; i < days.length; i++) {
    const d = dayTotals.get(days[i]) ?? 0;
    const prevLevel = level;
    level = ALPHA * d + (1 - ALPHA) * (level + trend);
    trend = BETA * (level - prevLevel) + (1 - BETA) * trend;
  }

  // Residual std of recent actual hours vs their hour-of-day profile (for bands)
  const currentSlot = Math.floor(now.getTime() / HOUR);
  const residuals: number[] = [];
  for (let k = 1; k <= 24 * 14; k++) {
    const slot = currentSlot - k;
    const actual = countsByHourSlot.get(slot);
    if (actual == null) continue;
    residuals.push(actual - profile[((slot % 24) + 24) % 24]);
  }
  const residStd = residuals.length > 4
    ? Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / residuals.length)
    : null;

  const dayScale = days.length >= 3 ? Math.max(0.2, (level + trend) / Math.max(1, level)) : 1;
  const method: ForecastResult['method'] = days.length >= 3 ? 'holt-seasonal' : 'profile-average';

  const series: HourlyPoint[] = [];
  let totalTomorrow = 0;
  const startHour = now.getHours() - historyHours + 1;

  for (let k = 0; k < historyHours + 24; k++) {
    const hourAbs = startHour + k;
    const hod = ((hourAbs % 24) + 24) % 24;
    const slot = currentSlot - (historyHours - 1) + k;
    const actual = k < historyHours ? countsByHourSlot.get(slot) ?? 0 : null;
    const base = profile[hod] * dayScale;
    const forecast = k >= historyHours ? Math.max(0, Math.round(base)) : null;
    const band = residStd != null ? Math.round(1.96 * residStd) : Math.round(Math.max(2, base * 0.5));
    if (forecast != null) totalTomorrow += forecast;
    series.push({
      hour: `${String(((hod + 24) % 24)).padStart(2, '0')}:00`,
      actual,
      forecast,
      lower: forecast != null ? Math.max(0, forecast - band) : null,
      upper: forecast != null ? forecast + band : null,
    });
  }

  const peakHour = series
    .map((s, i) => ({ i, v: s.forecast ?? 0 }))
    .reduce((a, b) => (b.v > a.v ? b : a), { i: 0, v: 0 }).i;
  const peakValue = series[peakHour]?.forecast ?? 0;

  return { series, peakHour: (startHour + historyHours + peakHour - historyHours + 24) % 24, peakValue, totalTomorrow, method, dataPoints: records.length };
}

export interface Anomaly {
  hourLabel: string;
  kind: 'spike' | 'drop';
  expected: number;
  actual: number;
  z: number;
  when: string;
}

/**
 * Detect arrival anomalies in the trailing week: hours where observed
 * arrivals deviate more than `sigma` standard deviations from the
 * hour-of-day seasonal profile.
 */
export function detectAnomalies(
  records: Timestamped[],
  sigma = 2.5,
  maxWeeks = 2,
  now: Date = new Date(),
): Anomaly[] {
  const HOUR = 3_600_000;
  const currentSlot = Math.floor(now.getTime() / HOUR);

  // seasonal profile from everything older than the detection window
  const old = new Map<number, number>();
  const oldDays = new Map<number, number>();
  const recent = new Map<number, number>();
  const cutoff = currentSlot - 24 * 7;
  for (const r of records) {
    const slot = Math.floor(new Date(r.created_at).getTime() / HOUR);
    if (slot >= currentSlot - 24 * 7 * maxWeeks && slot < cutoff) continue;
    if (slot >= cutoff) continue;
    const hod = ((slot % 24) + 24) % 24;
    old.set(hod, (old.get(hod) ?? 0) + 1);
    oldDays.set(hod, (oldDays.get(hod) ?? 0) + 1);
  }
  // recent week counts per slot
  for (const r of records) {
    const slot = Math.floor(new Date(r.created_at).getTime() / HOUR);
    if (slot >= cutoff && slot < currentSlot) recent.set(slot, (recent.get(slot) ?? 0) + 1);
  }

  const anomalies: Anomaly[] = [];
  const slotDays = Math.max(1, Math.min(maxWeeks, 2));
  for (const [slot, actual] of recent) {
    if (actual < 3) continue; // too sparse to judge
    const hod = ((slot % 24) + 24) % 24;
    const expectedPerDay = (old.get(hod) ?? 0) / Math.max(1, oldDays.get(hod) ?? 1);
    // residual std across recent slots for this hod
    const siblings: number[] = [];
    for (const [s2, c2] of recent) {
      if (((s2 % 24) + 24) % 24 === hod) siblings.push(c2 - expectedPerDay);
    }
    const std = Math.sqrt(
      siblings.reduce((a, x) => a + x * x, 0) / Math.max(1, siblings.length)
    );
    if (std < 1) continue;
    const z = (actual - expectedPerDay * slotDays) / (std * Math.SQRT2);
    if (Math.abs(z) >= sigma) {
      anomalies.push({
        hourLabel: `${String(hod).padStart(2, '0')}:00`,
        kind: z > 0 ? 'spike' : 'drop',
        expected: Math.round(expectedPerDay * slotDays),
        actual,
        z: Number(z.toFixed(1)),
        when: new Date(slot * HOUR).toLocaleString([], {
          weekday: 'short', hour: '2-digit', minute: '2-digit',
        }),
      });
    }
  }
  return anomalies.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 8);
}
