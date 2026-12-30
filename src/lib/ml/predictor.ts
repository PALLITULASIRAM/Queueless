import type { Sample, PredictionInput, EvalMetrics } from '@/lib/ml/model';
import {
  GBTRegressor, featureSchema, evaluate, trainTestSplit,
} from '@/lib/ml/model';
import type { WaitingHistoryRow, QueueToken, PredictionLog } from '@/lib/types';
import { getWaitingHistory } from '@/lib/api';

export function rowsToSamples(rows: WaitingHistoryRow[]): Sample[] {
  return rows.map((r) => ({
    features: featureSchema.build({
      peopleAhead: r.people_ahead,
      activeCounters: r.active_counters,
      hourOfDay: r.hour_of_day,
      dayOfWeek: r.day_of_week,
      baseDuration: r.base_duration,
    }),
    label: r.wait_minutes,
  }));
}

export interface TrainedModel {
  model: GBTRegressor;
  metrics: EvalMetrics;
  trainedAt: Date;
  sampleCount: number;
}

/** Baseline estimator used when history is too small to train reliably. */
export function baselineEstimate(input: PredictionInput): number {
  return Math.max(1, input.peopleAhead * input.baseDuration / Math.max(1, input.activeCounters));
}

export async function trainFromHistory(): Promise<TrainedModel> {
  const rows = await getWaitingHistory();
  const samples = rowsToSamples(rows);
  const model = new GBTRegressor(featureSchema);
  let metrics: EvalMetrics = { mae: 0, rmse: 0, r2: 0, trainSize: 0, testSize: 0 };

  if (samples.length >= 50) {
    const { train, test } = trainTestSplit(samples, 0.2);
    model.fit(train);
    metrics = evaluate(model, test);
    metrics.trainSize = train.length;
    metrics.testSize = test.length;
  } else if (samples.length > 0) {
    model.fit(samples);
    metrics = evaluate(model, samples);
  }

  return { model, metrics, trainedAt: new Date(), sampleCount: samples.length };
}

export interface TokenPrediction {
  minutes: number;
  lower: number;
  upper: number;
  basis: 'model' | 'baseline';
  predictedAt: Date;
}

export function predictToken(
  trained: TrainedModel,
  input: PredictionInput,
): TokenPrediction {
  const trained_ = trained.model.trained;
  const minutes = trained_ ? trained.model.predict(input) : baselineEstimate(input);
  const basis = trained_ ? 'model' : 'baseline';
  // spread widens with queue depth: statistical uncertainty grows down the queue
  const spread = Math.max(2, minutes * 0.25);
  return {
    minutes: Math.round(minutes),
    lower: Math.max(1, Math.round(minutes - spread)),
    upper: Math.round(minutes + spread),
    basis,
    predictedAt: new Date(),
  };
}

export function predictionMetricsFromLogs(logs: PredictionLog[]) {
  const scored = logs.filter((l) => l.actual_min != null && l.absolute_error != null);
  if (scored.length === 0) {
    return { mae: null, rmse: null, accuracy: null, count: 0 };
  }
  const errs = scored.map((l) => l.absolute_error as number);
  const mae = errs.reduce((a, b) => a + b, 0) / errs.length;
  const rmse = Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / errs.length);
  const within = errs.filter((e) => e <= Math.max(5, mae * 2)).length / errs.length;
  return { mae, rmse, accuracy: within, count: scored.length };
}

/** People ahead of this token in its center queue right now. */
export function peopleAheadOf(token: QueueToken, allToday: QueueToken[]): number {
  const prioRank: Record<string, number> = {
    emergency: 1, disability: 2, elderly: 3, appointment: 4, regular: 5,
  };
  return allToday.filter((t) =>
    t.center_id === token.center_id &&
    t.status === 'waiting' &&
    (prioRank[t.priority] < prioRank[token.priority] ||
      (prioRank[t.priority] === prioRank[token.priority] && t.created_at < token.created_at))
  ).length;
}
