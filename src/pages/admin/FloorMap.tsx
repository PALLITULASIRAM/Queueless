import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity, Users, Monitor, Gauge, Moon as MoonIcon, Zap, TrendingDown,
  AlertTriangle, Loader2, Eye,
} from 'lucide-react';
import { Card, Badge, Loading, ErrorState, Button, StatCard } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import {
  getCenters, getTodayTokens, getCounters, getServices, getAllUsers,
  setCounterOpen, getTokens,
} from '@/lib/api';
import { computeFloor, simulateOpenCounter } from '@/lib/floormap';
import type { FloorState, SimResult } from '@/lib/floormap';
import type { ServiceCenter, Counter, ServiceCategory, AppUser, QueueToken } from '@/lib/types';

const stateStyles: Record<string, { ring: string; chip: string; label: string }> = {
  overloaded: { ring: 'ring-2 ring-rose-400 dark:ring-rose-600', chip: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300', label: 'Overloaded' },
  busy: { ring: 'ring-1 ring-amber-300 dark:ring-amber-700', chip: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300', label: 'Busy' },
  normal: { ring: '', chip: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300', label: 'Normal' },
  idle: { ring: 'ring-1 ring-sky-300 dark:ring-sky-700', chip: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300', label: 'Idle' },
  closed: { ring: 'opacity-60', chip: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400', label: 'Closed' },
};

export default function FloorMap() {
  const { profile } = useAuth();
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [centerId, setCenterId] = useState<string | null>(null);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [services, setServices] = useState<ServiceCategory[]>([]);
  const [staff, setStaff] = useState<AppUser[]>([]);
  const [sim, setSim] = useState<SimResult | null>(null);
  const [pulse, setPulse] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!centerId) return;
    try {
      const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
      const [todays, ks, all] = await Promise.all([
        getTodayTokens(centerId),
        getCounters(centerId),
        getTokens({ centerId, limit: 300 }),
      ]);
      void all;
      setTokens(todays.filter((t) => new Date(t.created_at) >= midnight));
      setCounters(ks);
    } catch { /* transient */ }
  }

  useEffect(() => {
    (async () => {
      try {
        const [cs, us] = await Promise.all([getCenters(), getAllUsers()]);
        setCenters(cs);
        setStaff(us);
        if (cs[0]) setCenterId(cs[0].id);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load floor map');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!centerId) return;
    load();
    const iv = setInterval(() => {
      load();
      setPulse((p) => p + 1);
    }, 5000);
    return () => clearInterval(iv);
  }, [centerId]);

  useEffect(() => {
    if (!centerId) return;
    getServices(centerId).then(setServices).catch(() => {});
  }, [centerId]);

  const floor = useMemo(() => {
    if (!counters.length && !tokens.length) return null;
    return computeFloor({ counters, tokens, services, staff });
  }, [counters, tokens, services, staff, pulse]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <Activity className="h-6 w-6 text-teal-600" /> Live floor map
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Real-time view of every counter, its queue and predicted waits.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={centerId ?? ''}
            onChange={(e) => { setCenterId(e.target.value); setSim(null); }}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <span className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            live
          </span>
        </div>
      </div>

      {floor && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Open counters" value={floor.openCount} icon={<Monitor className="h-5 w-5" />} />
            <StatCard label="Waiting" value={floor.waiting} icon={<Users className="h-5 w-5" />} accent="amber" />
            <StatCard label="Overloaded" value={floor.overloadedCount} icon={<AlertTriangle className="h-5 w-5" />} accent="rose" />
            <StatCard label="Idle" value={floor.idleCount} icon={<MoonIcon className="h-5 w-5" />} accent="sky" />
            <StatCard label="Avg predicted wait" value={`${Math.round(floor.avgPredictedWait)}m`} icon={<Gauge className="h-5 w-5" />} accent="emerald" />
          </div>

          {/* ---------------- counter lanes ---------------- */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {floor.lanes.map((lane) => {
              const st = stateStyles[lane.state];
              return (
                <motion.div
                  key={lane.counter.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <Card className={`p-5 ${st.ring}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-lg font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                          {lane.counter.counter_number}
                        </div>
                        <div>
                          <p className="font-medium text-slate-900 dark:text-white">{lane.counter.name}</p>
                          <p className="text-xs text-slate-500">
                            {lane.staff ? lane.staff.full_name : 'Unassigned'}
                          </p>
                        </div>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${st.chip}`}>
                        {st.label}
                      </span>
                    </div>

                    {/* now serving */}
                    <div className="mt-4 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                      <div className="flex items-center justify-between">
                        <p className="text-xs uppercase tracking-widest text-slate-400">Now serving</p>
                        {lane.servingMinutes != null && (
                          <p className="text-xs text-slate-400">{lane.servingMinutes} min</p>
                        )}
                      </div>
                      <AnimatePresence mode="popLayout">
                        <motion.p
                          key={lane.serving?.id ?? 'none'}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          className="mt-1 text-2xl font-semibold tabular-nums text-teal-600 dark:text-teal-400"
                        >
                          {lane.serving ? `#${String(lane.serving.token_number).padStart(3, '0')}` : '—'}
                        </motion.p>
                      </AnimatePresence>
                    </div>

                    {/* waiting queue for this counter */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Waiting here</span>
                        <span>{lane.load} · ~{lane.predictedWaitMin} min last</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {lane.assigned.slice(0, 8).map((t, i) => (
                          <motion.span
                            key={t.id}
                            layout
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: i * 0.03 }}
                            className={`inline-flex h-7 items-center rounded-lg px-2 text-xs font-medium tabular-nums ${
                              t.priority === 'emergency'
                                ? 'bg-rose-600 text-white'
                                : t.priority !== 'regular'
                                  ? 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300'
                                  : 'bg-white text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700'
                            }`}
                          >
                            {t.token_number}
                          </motion.span>
                        ))}
                        {lane.assigned.length > 8 && (
                          <span className="inline-flex h-7 items-center text-xs text-slate-400">
                            +{lane.assigned.length - 8} more
                          </span>
                        )}
                        {lane.assigned.length === 0 && (
                          <span className="text-xs text-slate-400">Queue empty</span>
                        )}
                      </div>
                    </div>

                    {/* actions */}
                    <div className="mt-4 flex items-center gap-2">
                      {lane.counter.is_open ? (
                        <Button
                          variant="outline"
                          onClick={async () => {
                            if (!profile) return;
                            try { await setCounterOpen(lane.counter.id, false, profile.id); }
                            catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
                          }}
                        >
                          Close counter
                        </Button>
                      ) : (
                        <Button
                          onClick={async () => {
                            if (!profile) return;
                            try { await setCounterOpen(lane.counter.id, true, profile.id); }
                            catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
                          }}
                        >
                          Open counter
                        </Button>
                      )}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>

          {floor.unassigned.length > 0 && (
            <Card className="border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/40">
              <p className="flex items-center gap-2 text-sm font-medium text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4" />
                {floor.unassigned.length} customers waiting but no counters are open.
              </p>
            </Card>
          )}

          {/* ---------------- simulation ---------------- */}
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                  <Zap className="h-4 w-4 text-amber-500" /> What-if simulation
                </h2>
                <p className="text-xs text-slate-500">
                  See the queue effect of opening a closed counter — without touching the real queue.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value=""
                  onChange={(e) => {
                    const r = simulateOpenCounter({
                      counters, tokens, services, staff, counterId: e.target.value,
                    });
                    setSim(r);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">Simulate opening…</option>
                  {counters.filter((c) => !c.is_open).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                {sim && (
                  <Button variant="ghost" onClick={() => setSim(null)}>Clear</Button>
                )}
              </div>
            </div>

            {counters.filter((c) => !c.is_open).length === 0 && (
              <p className="mt-3 text-sm text-slate-400">All counters are open — nothing to simulate.</p>
            )}

            <AnimatePresence>
              {sim && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 grid gap-4 sm:grid-cols-3">
                    <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
                      <p className="text-xs uppercase tracking-widest text-slate-400">Now</p>
                      <p className="mt-1 text-3xl font-semibold text-slate-900 dark:text-white">
                        {sim.avgWaitBefore} <span className="text-base font-normal text-slate-400">min avg</span>
                      </p>
                      <p className="mt-1 text-xs text-slate-500">{sim.baseline.openCount} counters open</p>
                    </div>
                    <div className="flex items-center justify-center">
                      <motion.div
                        initial={{ x: -6, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        className="flex flex-col items-center text-teal-600 dark:text-teal-400"
                      >
                        <TrendingDown className="h-6 w-6" />
                        <p className="mt-1 text-sm font-medium">
                          {sim.improvementPct > 0 ? `−${sim.improvementPct}% wait` : 'no change'}
                        </p>
                      </motion.div>
                    </div>
                    <div className="rounded-2xl bg-teal-50 p-4 dark:bg-teal-950/40">
                      <p className="text-xs uppercase tracking-widest text-teal-600/70 dark:text-teal-400/70">
                        With {sim.openedCounter.name}
                      </p>
                      <p className="mt-1 text-3xl font-semibold text-teal-700 dark:text-teal-300">
                        {sim.avgWaitAfter} <span className="text-base font-normal text-teal-600/60">min avg</span>
                      </p>
                      <p className="mt-1 text-xs text-teal-600/80 dark:text-teal-400/80">
                        {sim.simulated.openCount} counters open · {sim.simulated.overloadedCount} overloaded
                      </p>
                    </div>
                  </div>

                  {/* per-counter before/after bars */}
                  <div className="mt-5 space-y-2">
                    {sim.simulated.lanes.filter((l) => l.counter.is_open).map((l) => {
                      const beforeLane = sim.baseline.lanes.find((x) => x.counter.id === l.counter.id);
                      const before = beforeLane?.predictedWaitMin ?? 0;
                      const max = Math.max(before, l.predictedWaitMin, 1);
                      return (
                        <div key={l.counter.id} className="flex items-center gap-3">
                          <span className="w-28 truncate text-xs text-slate-500">{l.counter.name}</span>
                          <div className="relative h-6 flex-1 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                            <motion.div
                              className="absolute inset-y-0 left-0 rounded-lg bg-slate-300 dark:bg-slate-600"
                              initial={{ width: `${(before / max) * 100}%` }}
                              animate={{ width: `${(l.predictedWaitMin / max) * 100}%` }}
                              transition={{ duration: 0.6 }}
                            />
                          </div>
                          <span className="w-24 text-right text-xs text-slate-500">
                            {before} → {l.predictedWaitMin} min
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
                    <Eye className="h-3 w-3" /> Simulation only — no tokens or counters are changed.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </>
      )}
    </div>
  );
}
