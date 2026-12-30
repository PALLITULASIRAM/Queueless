import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users, Ticket, CheckCircle2, Timer, Monitor, BrainCircuit, Bot, TrendingUp,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  LineChart, Line, Legend,
} from 'recharts';
import { Card, StatCard, Loading, ErrorState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { getCenters, getAllUsers, getTokens, getCounters, getWaitingHistory, getPredictionLogs, } from '@/lib/api';
import { predictionMetricsFromLogs } from '@/lib/ml/predictor';
import type { ServiceCenter, AppUser, QueueToken, WaitingHistoryRow, PredictionLog } from '@/lib/types';

export default function AdminDashboard() {
  const { profile } = useAuth();
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [counters, setCounters] = useState<Record<string, number>>({});
  const [history, setHistory] = useState<WaitingHistoryRow[]>([]);
  const [predLogs, setPredLogs] = useState<PredictionLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [cs, us, ks, hist, preds] = await Promise.all([
          getCenters(), getAllUsers(), getTokens({ limit: 2000 }),
          getWaitingHistory(8000), getPredictionLogs(2000),
        ]);
        setCenters(cs); setUsers(us); setHistory(hist); setPredLogs(preds);
        setTokens(ks);
        const openByCenter: Record<string, number> = {};
        await Promise.all(cs.map(async (c) => {
          const rows = await getCounters(c.id);
          openByCenter[c.id] = rows.filter((r) => r.is_open).length;
        }));
        setCounters(openByCenter);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load analytics');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const stats = useMemo(() => {
    const today = tokens.filter((t) => new Date(t.created_at) >= new Date(new Date().setHours(0, 0, 0, 0)));
    const completed = tokens.filter((t) => t.status === 'completed' && t.created_at && t.called_at);
    const avgWaitMin = completed.length
      ? completed.reduce((a, t) => a + (new Date(t.called_at as string).getTime() - new Date(t.created_at).getTime()) / 60000, 0) / completed.length
      : 0;
    const waitingNow = tokens.filter((t) => t.status === 'waiting').length;
    return {
      customers: users.filter((u) => u.role === 'customer').length,
      activeTokens: tokens.filter((t) => ['waiting','called','serving'].includes(t.status)).length,
      completedToday: today.filter((t) => t.status === 'completed').length,
      waitingNow,
      avgWaitMin,
      openCounters: Object.values(counters).reduce((a, b) => a + b, 0),
    };
  }, [tokens, users, counters]);

  const peakHours = useMemo(() => {
    const byHour = new Map<number, number>();
    for (const r of history) byHour.set(r.hour_of_day, (byHour.get(r.hour_of_day) ?? 0) + 1);
    return Array.from({ length: 24 }, (_, h) => ({
      hour: `${String(h).padStart(2, '0')}:00`,
      visits: byHour.get(h) ?? 0,
    }));
  }, [history]);

  const predVsActual = useMemo(() => {
    const scored = predLogs
      .filter((l) => l.actual_min != null)
      .slice(0, 60)
      .map((l, i) => ({
        n: i + 1,
        predicted: Number(l.predicted_min),
        actual: Number(l.actual_min),
      }));
    return scored.reverse();
  }, [predLogs]);

  const centerPerf = useMemo(() => {
    return centers.map((c) => {
      const ct = tokens.filter((t) => t.center_id === c.id && t.status === 'completed' && t.called_at);
      const avg = ct.length
        ? ct.reduce((a, t) => a + (new Date(t.called_at as string).getTime() - new Date(t.created_at).getTime()) / 60000, 0) / ct.length
        : 0;
      return { name: c.name.length > 18 ? c.name.slice(0, 18) + '…' : c.name, avgWait: Math.round(avg) };
    });
  }, [centers, tokens]);

  const metrics = useMemo(() => predictionMetricsFromLogs(predLogs), [predLogs]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Welcome, {profile?.full_name?.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-500">Live overview across {centers.length} centers.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/prediction" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
            <BrainCircuit className="h-4 w-4" /> AI predictions
          </Link>
          <Link to="/admin/agent" className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-teal-600/20 hover:bg-teal-700">
            <Bot className="h-4 w-4" /> Queue agent
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Customers" value={stats.customers} icon={<Users className="h-5 w-5" />} />
        <StatCard label="Active tokens" value={stats.activeTokens} icon={<Ticket className="h-5 w-5" />} accent="sky" />
        <StatCard label="Completed today" value={stats.completedToday} icon={<CheckCircle2 className="h-5 w-5" />} accent="emerald" />
        <StatCard label="Waiting now" value={stats.waitingNow} icon={<Timer className="h-5 w-5" />} accent="amber" />
        <StatCard label="Avg wait" value={`${stats.avgWaitMin.toFixed(0)}m`} icon={<TrendingUp className="h-5 w-5" />} accent="rose" />
        <StatCard label="Open counters" value={stats.openCounters} icon={<Monitor className="h-5 w-5" />} accent="violet" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="font-medium text-slate-900 dark:text-white">Peak hours</h2>
          <p className="text-xs text-slate-500">Arrivals per hour across all historical data</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peakHours}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={2} />
                <YAxis tick={{ fontSize: 10 }} width={28} />
                <Tooltip />
                <Bar dataKey="visits" fill="#0d9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="font-medium text-slate-900 dark:text-white">Average wait by center</h2>
          <p className="text-xs text-slate-500">From completed tokens</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={centerPerf} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={130} />
                <Tooltip />
                <Bar dataKey="avgWait" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-medium text-slate-900 dark:text-white">Predicted vs actual waiting time</h2>
            <p className="text-xs text-slate-500">Most recent {predVsActual.length} scored predictions</p>
          </div>
          <div className="flex gap-4 text-xs">
            <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              MAE {metrics.mae != null ? metrics.mae.toFixed(1) : '—'} min
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              RMSE {metrics.rmse != null ? metrics.rmse.toFixed(1) : '—'} min
            </span>
            <span className="rounded-full bg-teal-50 px-3 py-1 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
              {metrics.count} evaluated
            </span>
          </div>
        </div>
        <div className="mt-4 h-64">
          {predVsActual.length === 0 ? (
            <p className="flex h-full items-center justify-center text-sm text-slate-400">
              No scored predictions yet.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={predVsActual}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="n" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} width={32} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="predicted" stroke="#0d9488" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="actual" stroke="#f59e0b" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>
    </div>
  );
}
