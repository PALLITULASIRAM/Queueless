import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BrainCircuit, AlertTriangle, TrendingUp, Users, Eye, Bell, Plus, Trash2,
  Calendar, Activity, Loader2,
} from 'lucide-react';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Legend, ReferenceLine,
} from 'recharts';
import { Card, StatCard, Loading, ErrorState, Badge, Button } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import CrowdCamera from '@/components/CrowdCamera';
import { getCenters, getTokens, getCounters, getServices, getWaitingHistory, getAllUsers } from '@/lib/api';
import { forecastArrivals, detectAnomalies } from '@/lib/ml/forecast';
import { noShowRisk, estimateCrowd, crowdAnalytics } from '@/lib/ml/crowd';
import {
  getAlertRules, createAlertRule, toggleAlertRule, deleteAlertRule,
  breachedRules, dispatchCrowdAlerts,
} from '@/lib/crowdAlerts';
import type { CrowdAlertRule } from '@/lib/crowdAlerts';
import type { ServiceCenter, QueueToken, Counter, ServiceCategory, WaitingHistoryRow } from '@/lib/types';

export default function AIIntelligence() {
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [centerId, setCenterId] = useState<string>('');
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [services, setServices] = useState<ServiceCategory[]>([]);
  const [history, setHistory] = useState<WaitingHistoryRow[]>([]);
  const [rules, setRules] = useState<CrowdAlertRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [cs, all, hist] = await Promise.all([
          getCenters(), getTokens({ limit: 2000 }), getWaitingHistory(8000),
        ]);
        setCenters(cs);
        setCenterId(cs[0]?.id ?? '');
        const [tks, ctrs, svcs] = await Promise.all([
          getTokens({ centerId: cs[0]?.id ?? '', limit: 1000 }),
          getCounters(cs[0]?.id),
          getServices(cs[0]?.id ?? ''),
        ]);
        setTokens(all);
        setCounters(ctrs);
        setServices(svcs);
        setHistory(hist);
        if (cs[0]) setRules(await getAlertRules(cs[0].id));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load AI intelligence');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const centerTokens = useMemo(
    () => tokens.filter((t) => t.center_id === centerId),
    [tokens, centerId]
  );
  const centerCounters = useMemo(
    () => counters.filter((c) => c.center_id === centerId),
    [counters, centerId]
  );
  const centerHistory = useMemo(
    () => history.filter((h) => h.center_id === centerId),
    [history, centerId]
  );

  const forecast = useMemo(
    () => forecastArrivals(centerTokens, 24),
    [centerTokens]
  );
  const anomalies = useMemo(
    () => detectAnomalies(tokens, 2.5),
    [tokens]
  );
  const open = centerCounters.filter((c) => c.is_open).length;
  const crowd = useMemo(
    () => estimateCrowd(centerTokens, open),
    [centerTokens, open]
  );
  useEffect(() => {
    if (!centerId) return;
    getAlertRules(centerId).then(setRules).catch(() => setRules([]));
  }, [centerId]);

  const analytics = useMemo(
    () => crowdAnalytics(centerHistory, centerTokens),
    [centerHistory, centerTokens]
  );

  const noShows = useMemo(() => {
    const svcsById = new Map(services.map((s) => [s.id, s]));
    return centerTokens
      .filter((t) => t.status === 'waiting')
      .map((t) => {
        const ahead = centerTokens.filter((x) =>
          x.status === 'waiting' &&
          (x.priority !== 'regular' || t.priority === 'regular' ? x.priority !== 'regular' && t.priority !== 'regular' : true) &&
          x.created_at < t.created_at
        ).length;
        const base = svcsById.get(t.service_id)?.base_duration_min ?? 12;
        return noShowRisk(t, ahead, base, open);
      })
      .sort((a, b) => b.riskPct - a.riskPct);
  }, [centerTokens, services, open]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  const highRisk = noShows.filter((n) => n.band === 'high');
  const chartData = forecast.series.map((s) => ({
    hour: s.hour,
    actual: s.actual,
    forecast: s.forecast,
    band: s.forecast != null ? [s.lower as number, s.upper as number] : undefined as unknown as [number, number],
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <BrainCircuit className="h-6 w-6 text-teal-600" /> AI Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            No-show risk, 24-hour arrival forecasting, anomaly detection and crowd analytics.
          </p>
        </div>
        <select
          value={centerId}
          onChange={(e) => setCenterId(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="High no-show risk" value={highRisk.length} icon={<AlertTriangle className="h-5 w-5" />} accent="rose" />
        <StatCard label="Tomorrow's arrivals" value={forecast.totalTomorrow} icon={<Calendar className="h-5 w-5" />} accent="sky" />
        <StatCard label="Anomalies (7d)" value={anomalies.length} icon={<Activity className="h-5 w-5" />} accent="amber" />
        <StatCard label="Occupancy now" value={`${crowd.utilizationPct}%`} icon={<Users className="h-5 w-5" />} accent="emerald" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
              <TrendingUp className="h-4 w-4 text-teal-600" /> 24-hour arrival forecast
            </h2>
            <span className="text-xs text-slate-400">
              {forecast.method === 'holt-seasonal' ? 'Holt seasonal model' : 'seasonal profile'} · {forecast.dataPoints} data points
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Solid line: observed arrivals. Dashed: forecast with 95% band. Peak around {String(forecast.peakHour).padStart(2, '0')}:00.
          </p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={2} />
                <YAxis tick={{ fontSize: 10 }} width={28} />
                <Tooltip />
                <Legend />
                <Bar dataKey="actual" name="actual" fill="#0d9488" opacity={0.6} radius={[3, 3, 0, 0]} />
                <Line type="monotone" dataKey="forecast" name="forecast" stroke="#f59e0b" strokeDasharray="6 3" dot={false} strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
            <Activity className="h-4 w-4 text-rose-500" /> Anomaly detection
          </h2>
          <p className="text-xs text-slate-500">
            Hours where arrivals deviated more than 2.5 standard deviations from the hour-of-day profile.
          </p>
          {anomalies.length === 0 ? (
            <p className="mt-8 text-center text-sm text-slate-400">No anomalies in the last week.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {anomalies.map((a, i) => (
                <li key={i} className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-3 dark:border-slate-800">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {a.kind === 'spike' ? 'Arrival spike' : 'Unusual drop'} · {a.hourLabel}
                    </p>
                    <p className="text-xs text-slate-500">{a.when} — expected ~{a.expected}, saw {a.actual}</p>
                  </div>
                  <Badge kind={a.kind === 'spike' ? 'error' : 'warning'}>{a.z}σ</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
            <AlertTriangle className="h-4 w-4 text-amber-500" /> No-show risk — waiting tokens
          </h2>
          <p className="text-xs text-slate-500">
            Transparent factor-based risk score. The demo history has no recorded no-shows, so this is a rule-based score with visible factors, not a fitted model.
          </p>
          {noShows.length === 0 ? (
            <p className="mt-8 text-center text-sm text-slate-400">Nobody is waiting right now.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {noShows.slice(0, 6).map((n) => (
                <li key={n.tokenId} className="rounded-xl border border-slate-100 px-4 py-3 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">Token {n.tokenNumber}</p>
                    <span className={`text-sm font-semibold ${
                      n.band === 'high' ? 'text-rose-600' : n.band === 'medium' ? 'text-amber-600' : 'text-emerald-600'
                    }`}>{n.riskPct}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        n.band === 'high' ? 'bg-rose-500' : n.band === 'medium' ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.max(4, n.riskPct)}%` }}
                    />
                  </div>
                  {n.factors.length > 0 && (
                    <p className="mt-1.5 text-xs text-slate-500">{n.factors.map((f) => f.label).join(' · ')}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-6 lg:col-span-2">
          <CrowdCamera occupancy={crowd.occupancy} capacity={Math.max(4, open * 4)} />
        </Card>

        <div className="lg:col-span-2">
          <CrowdAlertRules
            rules={rules}
            utilization={crowd.utilizationPct}
            centerId={centerId}
            onChanged={async () => setRules(await getAlertRules(centerId))}
          />
        </div>
      </div>
    </div>
  );
}

function CrowdAlertRules({
  rules, utilization, centerId, onChanged,
}: {
  rules: CrowdAlertRule[];
  utilization: number;
  centerId: string;
  onChanged: () => Promise<void>;
}) {
  const { profile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [threshold, setThreshold] = useState(80);
  const [channel, setChannel] = useState<CrowdAlertRule['channel']>('in_app');
  const [cooldown, setCooldown] = useState(15);
  const [users, setUsers] = useState<Awaited<ReturnType<typeof getAllUsers>>>([]);
  const alertedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    getAllUsers().then(setUsers).catch(() => setUsers([]));
  }, []);

  // evaluate + fire alerts while this page is open
  useEffect(() => {
    if (utilization <= 0) return;
    const evals = breachedRules(rules, utilization);
    if (evals.length === 0) return;
    const fresh = evals.filter((e) => !alertedKeysRef.current.has(e.key));
    if (fresh.length === 0) return;
    (async () => {
      try {
        // mark keys first to avoid concurrent double-fire
        for (const e of fresh) alertedKeysRef.current.add(e.key);
        const full = await getCenters();
        const c = full.find((x) => x.id === centerId);
        if (!c) return;
        await dispatchCrowdAlerts(fresh, c, users);
      } catch { /* best effort */ }
    })();
  }, [utilization, rules, centerId, users]);

  async function addRule() {
    if (!profile || !centerId || !name.trim()) return;
    setBusy(true);
    try {
      await createAlertRule({
        centerId, createdBy: profile.id, name: name.trim(),
        thresholdPct: threshold, channel, cooldownMin: cooldown,
      });
      setName('');
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function toggle(r: CrowdAlertRule) {
    await toggleAlertRule(r.id, !r.active);
    await onChanged();
  }

  async function remove(r: CrowdAlertRule) {
    await deleteAlertRule(r.id);
    await onChanged();
  }

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
            <Bell className="h-4 w-4 text-amber-500" /> Crowd alert rules
          </h2>
          <p className="text-xs text-slate-500">
            Staff get notified when occupancy utilization exceeds a threshold. Alerts respect cooldown windows and are deduplicated by the database.
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${
          rules.some((r) => r.active && utilization > r.threshold_pct)
            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
        }`}>
          now: {utilization}%
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {rules.length === 0 && (
          <p className="text-sm text-slate-400">No rules yet — add one below.</p>
        )}
        {rules.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 px-4 py-3 dark:border-slate-800">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                {r.name} · &gt;{r.threshold_pct}%
              </p>
              <p className="text-xs text-slate-500">
                via {r.channel.replace('_','-')} · cooldown {r.cooldown_min} min
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => toggle(r)} className={`rounded-full px-2.5 py-1 text-xs font-medium ${r.active ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}`}>
                {r.active ? 'active' : 'paused'}
              </button>
              <button onClick={() => remove(r)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Rule name, e.g. Seating over 80%"
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        />
        <select value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white">
          {[50,60,70,80,90,100].map((v) => <option key={v} value={v}>{v}%</option>)}
        </select>
        <select value={channel} onChange={(e) => setChannel(e.target.value as CrowdAlertRule['channel'])} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white">
          <option value="in_app">In-app</option>
          <option value="email">Email</option>
          <option value="sms">SMS</option>
          <option value="whatsapp">WhatsApp</option>
        </select>
        <select value={cooldown} onChange={(e) => setCooldown(Number(e.target.value))} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white">
          {[5,15,30,60].map((v) => <option key={v} value={v}>{v}m cooldown</option>)}
        </select>
        <Button onClick={addRule} disabled={busy || !name.trim()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
        </Button>
      </div>
    </Card>
  );
}
