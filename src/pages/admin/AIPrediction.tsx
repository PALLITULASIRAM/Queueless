import { useEffect, useMemo, useState } from 'react';
import {
  BrainCircuit, RefreshCw, Play, CheckCircle2, AlertCircle, Gauge, Target, Ruler,
} from 'lucide-react';
import {
  Card, Button, Loading, StatCard,
} from '@/components/ui';
import {
  trainFromHistory, predictionMetricsFromLogs,
} from '@/lib/ml/predictor';
import type { TrainedModel } from '@/lib/ml/predictor';
import { getPredictionLogs } from '@/lib/api';
import type { PredictionLog } from '@/lib/types';
import {
  ScatterChart, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ZAxis,
} from 'recharts';

export default function AIPrediction() {
  const [trained, setTrained] = useState<TrainedModel | null>(null);
  const [logs, setLogs] = useState<PredictionLog[]>([]);
  const [busy, setBusy] = useState(true);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      const [model, l] = await Promise.all([
        trainFromHistory(),
        getPredictionLogs(3000),
      ]);
      setTrained(model);
      setLogs(l);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Training failed');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { run(); }, []);

  const metrics = useMemo(() => predictionMetricsFromLogs(logs), [logs]);

  const scatter = useMemo(() => {
    return logs
      .filter((l) => l.actual_min != null)
      .slice(0, 400)
      .map((l) => ({
        actual: Number(Number(l.actual_min).toFixed(1)),
        predicted: Number(Number(l.predicted_min).toFixed(1)),
      }));
  }, [logs]);

  const errHistogram = useMemo(() => {
    const errs = logs.filter((l) => l.absolute_error != null).map((l) => Number(l.absolute_error));
    const bins = [0, 2, 5, 10, 15, 30, 60];
    const labels = ['0–2', '2–5', '5–10', '10–15', '15–30', '30+'];
    const counts = new Array(labels.length).fill(0);
    for (const e of errs) {
      let placed = false;
      for (let b = 0; b < bins.length - 1; b++) {
        if (e >= bins[b] && e < bins[b + 1]) { counts[b]++; placed = true; break; }
      }
      if (!placed) counts[labels.length - 1]++;
    }
    return labels.map((label, i) => ({ bin: label, count: counts[i] }));
  }, [logs]);

  if (busy && !trained) return <Loading label="Training prediction model on historical data…" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <BrainCircuit className="h-6 w-6 text-teal-600" /> AI prediction analytics
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Gradient boosted regression trees trained on your own queue history, evaluated on a held-out test set.
          </p>
        </div>
        <Button onClick={run} disabled={busy}>
          {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          Retrain model
        </Button>
      </div>

      {error && (
        <p className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-600 dark:bg-rose-950 dark:text-rose-400">
          <AlertCircle className="h-4 w-4" /> {error}
        </p>
      )}

      {trained && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="MAE (test set)"
              value={`${trained.metrics.mae.toFixed(1)} min`}
              hint="mean absolute error"
              icon={<Ruler className="h-5 w-5" />}
            />
            <StatCard
              label="RMSE (test set)"
              value={`${trained.metrics.rmse.toFixed(1)} min`}
              hint="root mean squared error"
              icon={<Gauge className="h-5 w-5" />}
              accent="amber"
            />
            <StatCard
              label="R² (test set)"
              value={trained.metrics.r2.toFixed(3)}
              hint="variance explained"
              icon={<Target className="h-5 w-5" />}
              accent="emerald"
            />
            <StatCard
              label="Training samples"
              value={trained.sampleCount.toLocaleString()}
              hint={`${trained.metrics.trainSize} train / ${trained.metrics.testSize} test`}
              icon={<BrainCircuit className="h-5 w-5" />}
              accent="sky"
            />
          </div>

          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-medium text-slate-900 dark:text-white">Model quality</h2>
                <p className="text-xs text-slate-500">
                  {trained.metrics.testSize >= 30
                    ? 'Test set is statistically meaningful; prediction ranges shown to customers reflect model uncertainty.'
                    : 'Test set is small; treat metrics as indicative only.'}
                </p>
              </div>
              <p className="text-xs text-slate-400">
                Trained {trained.trainedAt.toLocaleTimeString()} · {trained.model.treeCount} trees · depth 4
              </p>
            </div>
            <div className="mt-4 grid gap-6 lg:grid-cols-2">
              <div>
                <h3 className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Predicted vs actual (min)
                </h3>
                <div className="mt-2 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="actual" name="actual" tick={{ fontSize: 10 }} />
                      <YAxis dataKey="predicted" name="predicted" tick={{ fontSize: 10 }} width={32} />
                      <ZAxis range={[30, 30]} />
                      <Tooltip />
                      <Scatter data={scatter} fill="#0d9488" fillOpacity={0.6} />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Points close to the diagonal indicate accurate predictions.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Logged prediction error distribution
                </h3>
                <div className="mt-2 space-y-2">
                  {errHistogram.map((h) => {
                    const max = Math.max(...errHistogram.map((x) => x.count), 1);
                    return (
                      <div key={h.bin} className="flex items-center gap-3">
                        <span className="w-12 text-right text-xs text-slate-500">{h.bin} min</span>
                        <div className="h-6 flex-1 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-lg bg-teal-500 transition-all"
                            style={{ width: `${(h.count / max) * 100}%` }}
                          />
                        </div>
                        <span className="w-10 text-xs text-slate-500">{h.count}</span>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  From {metrics.count} prediction logs with known outcomes.
                  {metrics.accuracy != null && ` ${Math.round(metrics.accuracy * 100)}% within tolerance.`}
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" /> How predictions are made
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Each token is predicted from five features: people ahead, open counters, hour of day,
              day of week and the service's base duration. The model is retrained from the
              waiting-time history table whenever this page loads or a customer takes a token —
              never hardcoded. When fewer than 50 historical samples exist, the system falls back
              to a transparent baseline (people ahead × service duration ÷ open counters) and says so
              in the interface.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
